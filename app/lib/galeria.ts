// Montagem dos itens da grade pública: URLs via urlMidia e alt automático
// derivado das tags (piso de acessibilidade do DESIGN.md — nenhuma mídia
// sem texto alternativo).

import { chavesDerivadas } from "./chaves-r2";
import type { FaixaDia } from "./faixas";
import { urlMidia } from "./midia";
import {
  ehTurno,
  recorteDoTurno,
  turnoDoMomento,
  turnosDoDia,
  type Turno,
} from "./turnos";

const DIAS_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

// 'YYYY-MM-DD' -> "25 de setembro de 2026". Tabelas fixas em vez de Intl:
// determinístico em node (vitest) e no worker.
export function dataSemSemanaPtBr(data: string): string {
  const d = new Date(`${data}T00:00:00Z`);
  const mes = MESES[d.getUTCMonth()];
  return `${d.getUTCDate()} de ${mes} de ${d.getUTCFullYear()}`;
}

// 'YYYY-MM-DD' -> "sexta-feira, 25 de setembro de 2026"
export function dataPorExtensoPtBr(data: string): string {
  return `${diaDaSemana(data)}, ${dataSemSemanaPtBr(data)}`;
}

function diaDaSemana(data: string): string {
  return DIAS_SEMANA[new Date(`${data}T00:00:00Z`).getUTCDay()];
}

export function textoAlternativo(foto: {
  tipo: "foto" | "video";
  momentoNome: string | null;
  momentoDia: string | null;
  // evento de Preparação (sistema temporal único: nunca coexiste com momento;
  // se ambos chegarem, momento vence — mesmo desempate do motor)
  eventoNome?: string | null;
  eventoData?: string | null;
  retiroTitulo: string;
}): string {
  const prefixo = foto.tipo === "video" ? "Vídeo" : "Foto";
  const partes: string[] = [];
  if (foto.momentoNome) {
    partes.push(foto.momentoNome);
    if (foto.momentoDia) partes.push(dataPorExtensoPtBr(foto.momentoDia));
  } else if (foto.eventoNome) {
    partes.push(foto.eventoNome);
    if (foto.eventoData) partes.push(dataPorExtensoPtBr(foto.eventoData));
  } else {
    partes.push("Geral");
  }
  partes.push(foto.retiroTitulo);
  return `${prefixo}: ${partes.join(", ")}`;
}

// Linha do SELECT da grade (fotos LEFT JOIN momentos LEFT JOIN eventos).
export interface LinhaFotoGaleria {
  id: number;
  arquivo_r2: string;
  tipo: "foto" | "video";
  largura: number;
  altura: number;
  duracao: number | null;
  momento_nome: string | null;
  momento_dia: string | null;
  evento_nome: string | null;
  evento_data: string | null;
}

export interface ItemGaleria {
  id: number;
  tipo: "foto" | "video";
  // a miniatura, de foto e de vídeo: é o que toda grade mostra
  urlExibicao: string;
  // lightbox: média 1600 para foto; vídeo toca o original (não há média)
  urlAmpliada: string;
  // só em vídeo, só na foto aberta: o quadro parado de 1600px, antes do play
  urlPoster: string | null;
  // em segundos; nula em foto e em vídeo sem duração conhecida
  duracao: number | null;
  urlDownload: string;
  largura: number;
  altura: number;
  legenda: string;
  alt: string;
}

// Proporção da foto na fileira da grade. A foto entra inteira, menos nos dois
// extremos: o vertical de story (mais estreito que 2:3) e a panorâmica (mais
// larga que 16:9) são aparados, senão um sumiria e a outra tomaria a fileira.
const RAZAO_MINIMA = 2 / 3;
const RAZAO_MAXIMA = 16 / 9;

export function razaoNaGrade(largura: number, altura: number): number {
  return Math.min(RAZAO_MAXIMA, Math.max(RAZAO_MINIMA, largura / altura));
}

export function itemGaleria(
  linha: LinhaFotoGaleria,
  retiroTitulo: string,
  basePublica: string | undefined,
): ItemGaleria {
  const derivadas = chavesDerivadas(linha.arquivo_r2);
  const video = linha.tipo === "video";
  const ampliada = video ? linha.arquivo_r2 : derivadas.media;
  return {
    id: linha.id,
    tipo: linha.tipo,
    urlExibicao: urlMidia(derivadas.thumb, basePublica),
    urlAmpliada: urlMidia(ampliada, basePublica),
    urlPoster: video ? urlMidia(derivadas.poster, basePublica) : null,
    duracao: linha.duracao,
    urlDownload: urlMidia(linha.arquivo_r2, basePublica),
    largura: linha.largura,
    altura: linha.altura,
    legenda: linha.momento_nome ?? linha.evento_nome ?? "Geral",
    alt: textoAlternativo({
      tipo: linha.tipo,
      momentoNome: linha.momento_nome,
      momentoDia: linha.momento_dia,
      eventoNome: linha.evento_nome,
      eventoData: linha.evento_data,
      retiroTitulo,
    }),
  };
}

// ---------------------------------------------------------------------------
// Bloco A: amostra estável, dias ordinais, filtros da grade, paginação e
// blocos da linha do tempo — tudo função pura, testada em galeria.test.ts.

// Hash FNV-1a de 32 bits — semente textual -> inteiro para o PRNG.
function hash32(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// mulberry32: PRNG determinístico pequeno; suficiente para amostra visual.
function prng(semente: number): () => number {
  let a = semente;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Amostra de n itens com semente estável: mesma semente => mesma amostra em
// toda visita (regra da linha do tempo — nunca aleatório por carregamento).
// A saída preserva a ordem original (cronológica) dos itens.
export function amostraEstavel<T>(itens: T[], n: number, semente: string): T[] {
  if (itens.length <= n) return [...itens];
  const sorteio = prng(hash32(semente));
  const indices = itens.map((_, i) => i);
  // Fisher-Yates parcial: só as n primeiras posições precisam sortear
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(sorteio() * (indices.length - i));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices
    .slice(0, n)
    .sort((a, b) => a - b)
    .map((i) => itens[i]);
}

export type OrdinalDia = "pre" | "dia-1" | "dia-2" | "dia-3";

export interface DiaDoRetiro {
  ordinal: OrdinalDia;
  data: string;
  rotulo: string;
}

export function diasDoRetiro(retiro: {
  data_pre: string | null;
  data_dia1: string;
  data_dia2: string;
  data_dia3: string;
}): DiaDoRetiro[] {
  const dias: DiaDoRetiro[] = [];
  if (retiro.data_pre) {
    dias.push({ ordinal: "pre", data: retiro.data_pre, rotulo: "Pré-retiro" });
  }
  dias.push(
    { ordinal: "dia-1", data: retiro.data_dia1, rotulo: "Dia 1" },
    { ordinal: "dia-2", data: retiro.data_dia2, rotulo: "Dia 2" },
    { ordinal: "dia-3", data: retiro.data_dia3, rotulo: "Dia 3" },
  );
  return dias;
}

// O nome do dia nas telas públicas (decisão do Pedro, dezembro de 2026): o dia
// da semana da data cadastrada, sem "-feira" e com inicial maiúscula. O pré-retiro
// continua "Pré-retiro". O admin lê o rotulo ("Dia 1"), e o endereço, o ordinal.
export function nomePublicoDoDia(dia: DiaDoRetiro): string {
  if (dia.ordinal === "pre") return dia.rotulo;
  const curto = diaDaSemana(dia.data).replace("-feira", "");
  return curto[0].toUpperCase() + curto.slice(1);
}

// A data embaixo do nome público do dia: "Sexta" já diz o dia da semana, e
// "Pré-retiro" não.
export function dataDoDia(dia: DiaDoRetiro): string {
  return dia.ordinal === "pre"
    ? dataPorExtensoPtBr(dia.data)
    : dataSemSemanaPtBr(dia.data);
}

// Filtros da grade única (/retiros/:edicao/fotos). "geral" = fora dos dois
// sistemas temporais. "evento" (Preparação) é excludente com os demais: foto
// de evento tem momento null por construção — combinar não significa nada.
// "album" (Bloco C) idem, e ainda mais forte: é sobreposição curada, fora do
// tempo, com ordem manual — excludente com tudo, inclusive com o evento.
export interface FiltrosGrade {
  dia?: OrdinalDia;
  turno?: Turno;
  momento?: number | "geral";
  musica?: string;
  evento?: number;
  album?: number;
}

// Momento como os filtros precisam dele: o dia a que pertence (data do dia
// lógico) e o início, de onde sai o turno. Vem do cronograma inteiro da
// edição, com foto ou sem: a conferência é estrutural.
export interface MomentoDoFiltro {
  id: number;
  nome: string;
  dia: string;
  inicio: string;
}

// Data do dia lógico -> ordinal; indefinido quando a data não é dia lógico
// nenhum (momento solto, de um cronograma anterior à troca das datas).
export function ordinalDoDia(
  dias: DiaDoRetiro[],
  data: string,
): OrdinalDia | undefined {
  return dias.find((d) => d.data === data)?.ordinal;
}

// Query string crua -> filtros normalizados; valor inválido é descartado em
// silêncio (chips geram URLs válidas; URL editada à mão não derruba a página).
export function analisarFiltros(
  brutos: {
    dia?: string;
    turno?: string;
    momento?: string;
    musica?: string;
    evento?: string;
    album?: string;
  },
  dias: DiaDoRetiro[],
  // ausente = sem vínculo entre dia e momento: é o que a grade do apagar, no
  // admin, precisa (ela filtra o acervo inteiro da edição).
  momentos?: MomentoDoFiltro[],
): FiltrosGrade {
  if (brutos.album && /^[1-9]\d*$/.test(brutos.album)) {
    return { album: Number(brutos.album) };
  }
  if (brutos.evento && /^[1-9]\d*$/.test(brutos.evento)) {
    return { evento: Number(brutos.evento) };
  }
  const filtros: FiltrosGrade = {};
  if (brutos.dia && dias.some((d) => d.ordinal === brutos.dia)) {
    filtros.dia = brutos.dia as OrdinalDia;
    // turno só vale junto do dia, e só um turno que o dia tem (o dia 1 é todo
    // Noite: manhã e tarde nele são descartadas como valor inválido)
    if (
      brutos.turno &&
      ehTurno(brutos.turno) &&
      turnosDoDia(filtros.dia).includes(brutos.turno)
    ) {
      filtros.turno = brutos.turno;
    }
  }
  if (brutos.momento === "geral") {
    // foto sem momento não tem turno: com um turno ligado, geral não alcança
    // foto nenhuma, então cai junto com os momentos de outro turno
    if (!filtros.turno) filtros.momento = "geral";
  } else if (brutos.momento && /^[1-9]\d*$/.test(brutos.momento)) {
    const id = Number(brutos.momento);
    if (!momentos) {
      filtros.momento = id;
    } else {
      // cada momento é de um dia só: momento de outro dia não tem foto
      // nenhuma com o dia ligado, então cai em silêncio, como o turno
      const momento = momentos.find((m) => m.id === id);
      if (momento) {
        const ordinal = ordinalDoDia(dias, momento.dia);
        if (filtros.dia === undefined) {
          // link antigo ou compartilhado, de quando o momento valia sozinho:
          // o dia sai do próprio momento. Momento solto, cujo dia não é dia
          // lógico nenhum, continua valendo sem dia.
          filtros.momento = id;
          if (ordinal) filtros.dia = ordinal;
        } else if (ordinal === filtros.dia) {
          // com um turno ligado, só o momento daquele turno: o turno é do
          // momento inteiro e vem da hora em que ele começa (turnos.ts)
          const doTurno =
            !filtros.turno ||
            turnoDoMomento(ordinal, momento.dia, momento.inicio) === filtros.turno;
          if (doTurno) filtros.momento = id;
        }
      }
    }
  }
  if (brutos.musica) filtros.musica = brutos.musica;
  return filtros;
}

// Fragmento WHERE + binds para a consulta da grade (f = fotos, m = momentos).
// Filtro de dia: momentos do dia, OU foto do motor sem momento cuja captura
// cai na faixa do dia (herança), OU foto colocada à mão só naquele dia.
export function condicoesGrade(
  filtros: FiltrosGrade,
  faixas: FaixaDia[],
  dias: DiaDoRetiro[],
): { sql: string; binds: (string | number)[] } {
  const partes: string[] = [];
  const binds: (string | number)[] = [];

  if (filtros.dia) {
    const data = dias.find((d) => d.ordinal === filtros.dia)!.data;
    const faixa = faixas.find((f) => f.data === data);
    // Foto colocada à mão só no dia (migration 0007) entra pelo dia_manual,
    // qualquer que seja a data dela; a herança por faixa vale só para a foto
    // que o motor deixou sem momento (manual = 0).
    if (faixa) {
      // herança de faixa só alcança foto Geral: foto de evento fica fora
      // (sistema temporal único)
      partes.push(
        "(m.dia = ? OR (f.momento_id IS NULL AND f.evento_id IS NULL AND ((f.manual = 0 AND f.capturada_em >= ? AND f.capturada_em < ?) OR f.dia_manual = ?)))",
      );
      binds.push(data, faixa.inicio, faixa.fim, filtros.dia);
    } else {
      partes.push("(m.dia = ? OR (f.momento_id IS NULL AND f.dia_manual = ?))");
      binds.push(data, filtros.dia);
    }
  }
  if (filtros.dia && filtros.turno) {
    // Turno é do momento (foto sem momento não tem turno): m.dia = ? já exige
    // momento, e o recorte de m.inicio sai de turnos.ts, a mesma fonte do
    // agrupamento da pasta do dia.
    const data = dias.find((d) => d.ordinal === filtros.dia)!.data;
    const recorte = recorteDoTurno(filtros.dia, data, filtros.turno);
    if (recorte) {
      partes.push("m.dia = ?");
      binds.push(data);
      if (recorte.de) {
        partes.push("m.inicio >= ?");
        binds.push(recorte.de);
      }
      if (recorte.ate) {
        partes.push("m.inicio < ?");
        binds.push(recorte.ate);
      }
    }
  }
  if (filtros.momento === "geral") {
    partes.push("f.momento_id IS NULL AND f.evento_id IS NULL");
  } else if (typeof filtros.momento === "number") {
    partes.push("f.momento_id = ?");
    binds.push(filtros.momento);
  }
  if (filtros.musica) {
    partes.push("m.musica = ?");
    binds.push(filtros.musica);
  }
  if (filtros.evento) {
    partes.push("f.evento_id = ?");
    binds.push(filtros.evento);
  }
  return { sql: partes.join(" AND "), binds };
}

// Mudanças na query ao clicar num chip da grade: toda troca volta à página 1
// e fecha o lightbox. Evento (Preparação) e álbum (curadoria) são excludentes
// com tudo, inclusive entre si: ligar um desliga todos os outros. A corrente
// é dia -> turno -> momento: mexer no dia tira os dois que vêm depois, e
// ligar um turno tira o momento que não é dele. Trocar o momento não mexe em
// nada (turno e momento se combinam).
export function mudancasDoFiltro(
  chave: string,
  valor: string | null,
  // o momento ligado agora, para saber se ele sobrevive ao turno novo:
  // turno null = "Geral", que não tem turno; ausente = nenhum momento ligado
  momentoAtivo?: { turno: Turno | null },
): Record<string, string | null> {
  if (chave === "evento" || chave === "album") {
    return {
      evento: null,
      album: null,
      [chave]: valor,
      dia: null,
      turno: null,
      momento: null,
      musica: null,
      pagina: null,
      foto: null,
    };
  }
  // momento que não sobrevive à troca: ligar ou tirar o dia leva todos, e
  // ligar um turno leva o que não é daquele turno
  const perdeMomento =
    chave === "dia" ||
    (chave === "turno" &&
      valor !== null &&
      momentoAtivo !== undefined &&
      momentoAtivo.turno !== valor);
  return {
    [chave]: valor,
    ...(chave === "dia" ? { turno: null } : {}),
    ...(perdeMomento ? { momento: null } : {}),
    evento: null,
    album: null,
    pagina: null,
    foto: null,
  };
}

// Chips do grupo Momento (decisão do Pedro em 21/12/2026): o momento depende
// do dia e do turno, porque cada momento é de um dia e de um turno só. Sem
// dia, nenhum momento é clicável (o caminho das fotos sem data é o Geral);
// com dia, os daquele dia que têm foto, em ordem de início; com um turno
// ligado, só os daquele turno. O momento ligado aparece para poder ser
// desligado, como já vale para o turno ativo. A lista que chega aqui é só a dos
// momentos com foto pública (o loader descarta o resto antes, PR #20): o nome
// de momento sem foto pública nunca vira chip.
export function momentosDosChips(
  momentos: MomentoDoFiltro[],
  dia: DiaDoRetiro | undefined,
  turno: Turno | undefined,
  comFoto: number[],
  ativo: number | "geral" | undefined,
): { id: number; nome: string }[] {
  if (!dia) {
    // sem dia só há um momento possível: o solto, cujo dia não é dia lógico
    // nenhum e que por isso vale sem dia. O chip dele aparece para poder ser
    // desligado, como o do turno ativo.
    if (typeof ativo !== "number") return [];
    const solto = momentos.find((m) => m.id === ativo);
    return solto ? [{ id: solto.id, nome: solto.nome }] : [];
  }
  return momentos
    .filter((m) => m.dia === dia.data)
    .filter(
      (m) => !turno || turnoDoMomento(dia.ordinal, m.dia, m.inicio) === turno,
    )
    .filter((m) => comFoto.includes(m.id) || m.id === ativo)
    .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0))
    .map((m) => ({ id: m.id, nome: m.nome }));
}

// Chip "Geral" do grupo Momento: sem dia, vale a edição inteira (é o único
// caminho das fotos sem data, que não têm dia); com dia, só se aquele dia
// tiver foto em Geral; com um turno ligado, nunca, porque foto sem momento
// não tem turno. Ligado, aparece sempre, para poder ser desligado.
export function mostrarGeral(
  dia: OrdinalDia | undefined,
  turno: Turno | undefined,
  temGeralNoRetiro: boolean,
  temGeralNoDia: boolean,
  ativo: number | "geral" | undefined,
): boolean {
  if (!precisaContarGeral(turno, ativo)) return ativo === "geral";
  return dia ? temGeralNoDia : temGeralNoRetiro;
}

// Se a resposta de mostrarGeral depende de contar foto no banco: com um turno
// ligado ela é sempre não, e com geral ligado é sempre sim. Mesma fonte da
// decisão, para a rota poder pular a contagem sem repetir a regra.
export function precisaContarGeral(
  turno: Turno | undefined,
  ativo: number | "geral" | undefined,
): boolean {
  return !turno && ativo !== "geral";
}

// URL da grade depois de uma mudança. A base são os filtros JÁ NORMALIZADOS,
// nunca a query crua: o que a leitura descartou (momento de outro dia ou de
// outro turno, turno sem dia) não pode continuar na query, senão volta no
// clique seguinte, e o dia completado a partir do momento precisa aparecer.
// Só página e foto vêm de fora, porque não são filtro. A ordem das chaves é
// fixa, para a URL compartilhada não depender de por onde a pessoa passou.
export function urlDaGrade(
  caminho: string,
  filtros: FiltrosGrade,
  preservados: { pagina?: string | null; foto?: string | null },
  mudancas: Record<string, string | null>,
): string {
  const valores: Record<string, string> = {};
  if (filtros.dia) valores.dia = filtros.dia;
  if (filtros.turno) valores.turno = filtros.turno;
  if (filtros.momento !== undefined) valores.momento = String(filtros.momento);
  if (filtros.musica) valores.musica = filtros.musica;
  if (filtros.evento) valores.evento = String(filtros.evento);
  if (filtros.album) valores.album = String(filtros.album);
  if (preservados.pagina) valores.pagina = preservados.pagina;
  if (preservados.foto) valores.foto = preservados.foto;
  for (const [chave, valor] of Object.entries(mudancas)) {
    if (valor === null) delete valores[chave];
    else valores[chave] = valor;
  }
  const ordem = ["dia", "turno", "momento", "musica", "evento", "album", "pagina", "foto"];
  const q = new URLSearchParams();
  for (const chave of ordem) {
    if (valores[chave] !== undefined) q.set(chave, valores[chave]);
  }
  for (const [chave, valor] of Object.entries(valores)) {
    if (!ordem.includes(chave)) q.set(chave, valor);
  }
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}

// Chips do grupo Turno: só com um dia ligado; os turnos do dia que têm foto e,
// sempre, o turno ativo (para poder ser tirado), na ordem Manhã, Tarde, Noite.
// Só turnos que o dia tem: no dia 1, só Noite.
export function turnosDosChips(
  dia: OrdinalDia | undefined,
  comFoto: Turno[],
  ativo: Turno | undefined,
): Turno[] {
  if (!dia) return [];
  return turnosDoDia(dia).filter((t) => comFoto.includes(t) || t === ativo);
}

// ---------------------------------------------------------------------------
// O voltar do navegador (decisão do Pedro em 21/12/2026): abrir uma foto pela
// grade é o único passo novo no histórico, e fechar desfaz esse passo. Chip,
// página, Anterior, Próxima, setas e swipe trocam a URL no lugar. Assim, sem
// foto aberta, voltar leva à tela de onde a pessoa veio, por mais cliques que
// ela tenha dado na grade.
//
// Desfazer o passo só vale quando a foto foi aberta pela grade NESTA carga da
// página: a marca é sorteada no carregamento do módulo e guardada no estado do
// histórico ao abrir. Depois de um recarregamento, ou numa aba duplicada, a
// marca não confere e fechar troca no lugar, mostrando a grade sem passo novo.
// Foto aberta pela capa, pela linha do tempo ou por endereço direto nunca tem
// marca, então fechar nunca manda a pessoa para fora do site.

const CHAVE_DA_MARCA = "fotoAbertaNaGrade";

export function novaMarcaDeAba(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function estadoAoAbrirFoto(marca: string): Record<string, string> {
  return { [CHAVE_DA_MARCA]: marca };
}

export type AcaoDeFechar = "voltar" | "substituir";

export function acaoDeFechar(estado: unknown, marca: string): AcaoDeFechar {
  // o servidor não tem marca (o Worker proíbe sortear valor no escopo global),
  // e marca vazia não pode casar com marca vazia e virar um voltar
  if (!marca) return "substituir";
  const guardada =
    typeof estado === "object" && estado !== null
      ? (estado as Record<string, unknown>)[CHAVE_DA_MARCA]
      : undefined;
  return guardada === marca ? "voltar" : "substituir";
}

// Com uma foto aberta, o teclado ainda alcança as miniaturas da grade atrás do
// lightbox. Abrir outra por ali é trocar de foto, como Anterior e Próxima: troca
// no lugar e leva adiante o estado do passo atual. Assim fechar continua
// desfazendo um passo só quando a primeira foto veio da grade, e foto aberta por
// endereço direto não ganha marca no caminho.
export function aberturaPelaGrade(
  fotoAberta: boolean,
  estadoAtual: unknown,
  marca: string,
): { substituir: boolean; estado: unknown } {
  if (fotoAberta) return { substituir: true, estado: estadoAtual };
  return { substituir: false, estado: estadoAoAbrirFoto(marca) };
}

// Esc e Fechar disparados duas vezes antes de a rota mudar (duplo clique, tecla
// repetida) pediriam dois voltares, e o segundo tiraria a pessoa da grade. A
// trava deixa passar um voltar só, e é solta quando a rota muda. Com o voltar
// pendente, o navegador já está na entrada da grade enquanto o lightbox ainda
// aparece: uma troca de foto (seta, Anterior, Próxima, swipe) nesse intervalo
// substituiria a entrada da grade, e o Fechar seguinte sairia dela. Por isso a
// trava presa também barra as trocas.
export function criarTravaDoVoltar(): {
  voltar: (acao: () => void) => void;
  trocar: (acao: () => void) => void;
  presa: () => boolean;
  soltar: () => void;
} {
  let presa = false;
  return {
    voltar(acao) {
      if (presa) return;
      presa = true;
      acao();
    },
    trocar(acao) {
      if (presa) return;
      acao();
    },
    presa: () => presa,
    soltar() {
      presa = false;
    },
  };
}

// Ao fechar a foto, o foco volta para a miniatura dela, se ela estiver na
// página; senão, para o começo da grade (decisão do Pedro em 22/12/2026, no
// PR #20). Grade vazia: não há para onde levar.
export function alvoDoFocoAoFechar(idFechada: number, idsNaPagina: number[]): number | null {
  if (idsNaPagina.includes(idFechada)) return idFechada;
  return idsNaPagina[0] ?? null;
}

export const FOTOS_POR_PAGINA = 120;

export function paginar(
  total: number,
  paginaBruta: string | undefined,
  porPagina = FOTOS_POR_PAGINA,
): { pagina: number; paginas: number; offset: number } {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pedida = Number(paginaBruta);
  const pagina = Number.isInteger(pedida)
    ? Math.min(Math.max(pedida, 1), paginas)
    : 1;
  return { pagina, paginas, offset: (pagina - 1) * porPagina };
}

// Linha do tempo: um bloco por momento COM fotos, em ordem cronológica.
// Fotos sem momento não aparecem aqui (a linha do tempo é a narrativa do
// cronograma) — só nas pastas do dia e na grade.
export interface BlocoLinhaDoTempo {
  momentoId: number;
  nome: string;
  dia: string;
  musica: string | null;
  total: number;
}

export function blocosLinhaDoTempo(
  momentos: {
    id: number;
    nome: string;
    dia: string;
    inicio: string;
    musica: string | null;
  }[],
  contagens: Record<number, number>,
): BlocoLinhaDoTempo[] {
  return [...momentos]
    .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0))
    .filter((m) => (contagens[m.id] ?? 0) > 0)
    .map((m) => ({
      momentoId: m.id,
      nome: m.nome,
      dia: m.dia,
      musica: m.musica,
      total: contagens[m.id],
    }));
}
