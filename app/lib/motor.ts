// Motor de tags por cronograma. Convenções da migration 0001: datetimes
// TEXT 'YYYY-MM-DD HH:MM:SS', comparação lexicográfica.

import { milissegundosEntre } from "./cronograma";

export interface JanelaMomento {
  id: number;
  inicio: string;
  fim: string;
  // Dois ao mesmo tempo (migration 0009): 1 em ao_mesmo_tempo é quem está do lado da
  // fila, e recebe_fotos diz se quem está do lado leva as fotos do horário.
  // Opcionais só para quem monta a janela sem as colunas: do banco elas vêm sempre,
  // por COLUNAS_DA_JANELA.
  ao_mesmo_tempo?: 0 | 1;
  recebe_fotos?: 0 | 1;
}

// As colunas de momentos que o motor lê, para as quatro consultas que o alimentam: o
// re-tag, a prévia do relógio, o gravar do upload e a tela do upload. O tipo do D1 é só
// uma promessa: consulta sem uma delas passaria no typecheck e mandaria a foto para o
// lugar errado só naquele caminho.
export const COLUNAS_DA_JANELA = "id, inicio, fim, ao_mesmo_tempo, recebe_fotos";

export interface FotoParaRetag {
  id: number;
  capturada_em: string | null;
  momento_id: number | null;
  evento_id: number | null;
  // 1 = lugar escolhido à mão no upload (migration 0007): o re-tag pula.
  // Opcional só para quem monta a foto sem a coluna; aplicarRetag sempre lê.
  manual?: number;
}

// A mudança carrega SEMPRE as duas colunas: o CHECK de exclusividade do
// schema exige que a troca de sistema (evento→momento e vice-versa) chegue
// ao banco num único UPDATE.
export interface MudancaRetag {
  fotoId: number;
  momentoId: number | null;
  eventoId: number | null;
}

// Devolve somente as fotos cuja atribuição mudou — o chamador aplica os
// UPDATEs em batch mínimo. É a única fonte do re-tag: construtor de
// cronograma e CRUD de eventos chamam esta função ao salvar, nunca SQL próprio.
// Foto colocada à mão (manual = 1) fica de fora: editar o cronograma não pode
// desfazer o trabalho de quem organizou o lote no upload.
export function calcularRetag(
  fotos: FotoParaRetag[],
  momentos: JanelaMomento[],
  eventos: EventoDia[],
): MudancaRetag[] {
  const mudancas: MudancaRetag[] = [];
  for (const foto of fotos) {
    if (foto.manual === 1) continue;
    const { momentoId, eventoId } = atribuirTemporal(
      foto.capturada_em,
      momentos,
      eventos,
    );
    if (momentoId !== foto.momento_id || eventoId !== foto.evento_id) {
      mudancas.push({ fotoId: foto.id, momentoId, eventoId });
    }
  }
  return mudancas;
}

export interface EventoDia {
  id: number;
  data: string; // 'YYYY-MM-DD'
  horario: string | null; // 'HH:MM:SS'
}

// Modo dia inteiro (Preparação): casa por date(capturada_em) = data. Com 2+
// eventos na data, desempate encadeado: o último evento com horario <= hora
// da captura leva; antes do primeiro horário => primeiro evento do dia. As
// camadas de schema/admin garantem horários preenchidos e distintos nesse
// caso; horario null entra como início do dia só por determinismo.
export function atribuirEvento(
  capturadaEm: string | null,
  eventos: EventoDia[],
): number | null {
  if (capturadaEm === null) return null;
  const data = capturadaEm.slice(0, 10);
  const hora = capturadaEm.slice(11);
  const doDia = eventos
    .filter((e) => e.data === data)
    .sort((a, b) => {
      const ha = a.horario ?? "00:00:00";
      const hb = b.horario ?? "00:00:00";
      return ha < hb ? -1 : ha > hb ? 1 : a.id - b.id;
    });
  if (doDia.length === 0) return null;
  let escolhido = doDia[0];
  for (const e of doDia) {
    if ((e.horario ?? "00:00:00") <= hora) escolhido = e;
  }
  return escolhido.id;
}

export interface AtribuicaoTemporal {
  momentoId: number | null;
  eventoId: number | null;
}

// Sistema temporal único (CLAUDE.md, decisão de 21/08/2026): cada foto vive
// em exatamente um sistema — momento → evento → Geral. Momento vence (janela
// de hora é mais específica que dia); evento só recebe foto com momento null.
export function atribuirTemporal(
  capturadaEm: string | null,
  momentos: JanelaMomento[],
  eventos: EventoDia[],
): AtribuicaoTemporal {
  const momentoId = atribuirMomento(capturadaEm, momentos);
  if (momentoId !== null) return { momentoId, eventoId: null };
  return { momentoId: null, eventoId: atribuirEvento(capturadaEm, eventos) };
}

// "Geral" = fora dos dois sistemas; só ela participa da herança de dia por
// faixa (faixas.ts) — foto de evento fica fora das pastas e da linha do tempo.
export function ehGeral(atribuicao: AtribuicaoTemporal): boolean {
  return atribuicao.momentoId === null && atribuicao.eventoId === null;
}

// Os momentos que acontecem na hora da foto, com a janela semiaberta: o começo é de quem
// começa, e o fim já é do seguinte. De dois em diante, o horário está dividido.
export function momentosNaHora(
  capturadaEm: string | null,
  momentos: JanelaMomento[],
): JanelaMomento[] {
  if (capturadaEm === null) return [];
  return momentos.filter((m) => m.inicio <= capturadaEm && capturadaEm < m.fim);
}

// Entre janelas que se cruzam (decisão do Pedro em 17/12/2026): ganha o
// momento mais curto; com a mesma duração, o que começou por último; se ainda
// empatar, o de menor id, para o resultado não depender da ordem de entrada.
// A duração é comparada sem arredondar: janela gravada com segundos não empata
// com outra que dura alguns segundos a mais.
// Com a corrente do construtor (corrente.ts) é rede de segurança: a corrente
// não cria sobreposição dentro do dia.
//
// Com dois ao mesmo tempo (decisão do Pedro em 26/12/2026) não é o desempate que
// decide, é a escolha gravada: quem está do lado e recebe leva as fotos de todo o
// horário, e quem não recebe nunca é escolhido, nem no pedaço em que só ele acontece.
// O desempate vale entre dois do lado que recebem, e entre os da fila.
export function atribuirMomento(
  capturadaEm: string | null,
  momentos: JanelaMomento[],
): number | null {
  const naHora = momentosNaHora(capturadaEm, momentos);
  const recebem = naHora.filter((m) => m.ao_mesmo_tempo === 1 && m.recebe_fotos !== 0);
  const concorrem =
    recebem.length > 0 ? recebem : naHora.filter((m) => m.ao_mesmo_tempo !== 1);
  let escolhido: JanelaMomento | null = null;
  let duracaoEscolhido = 0;
  for (const m of concorrem) {
    const duracao = milissegundosEntre(m.inicio, m.fim);
    const ganha =
      escolhido === null ||
      duracao < duracaoEscolhido ||
      (duracao === duracaoEscolhido &&
        (m.inicio > escolhido.inicio ||
          (m.inicio === escolhido.inicio && m.id < escolhido.id)));
    if (ganha) {
      escolhido = m;
      duracaoEscolhido = duracao;
    }
  }
  return escolhido === null ? null : escolhido.id;
}
