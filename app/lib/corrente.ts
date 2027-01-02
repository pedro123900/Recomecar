// Cronograma em corrente (decisões do Pedro de 17 e 18/12/2026). Única fonte
// das contas do construtor: a rota lê os momentos, chama uma função daqui,
// grava o resultado num db.batch e roda o re-tag. A tela usa as mesmas
// funções para a duração ao digitar e para as prévias dos modais.
//
// Datas e horas no formato canônico da migration 0001 ('YYYY-MM-DD HH:MM:SS',
// hora de parede, comparação lexicográfica).

import {
  doLadoEm,
  filaDe,
  horarioDividido,
  type Junto,
  presoA,
  quemVaiJunto,
  quemViraFila,
} from "./ao-mesmo-tempo";
import type { Valores } from "./campos";
import {
  type Aviso,
  adicionarDias,
  milissegundosEntre,
  minutosEntre,
  somarMilissegundos,
} from "./cronograma";
import { atribuirMomento } from "./motor";

export function formatarDuracao(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  if (resto === 0) return `${horas} h`;
  return `${horas} h ${resto} min`;
}

// A pessoa digita só a hora. Entre a data do dia lógico e o dia seguinte no
// calendário, o momento NOVO fica na que cai dentro do intervalo do dia (do
// início do primeiro momento ao maior fim); se nenhuma cai, na mais perto do
// intervalo; em dia vazio, na data do dia lógico.
export function resolverInicioNovo(
  diaLogico: string,
  momentosDoDia: { inicio: string; fim: string }[],
  hora: string,
): string {
  const noDia = `${diaLogico} ${hora}:00`;
  if (momentosDoDia.length === 0) return noDia;
  const noSeguinte = `${adicionarDias(diaLogico, 1)} ${hora}:00`;

  let abre = momentosDoDia[0].inicio;
  let fecha = momentosDoDia[0].fim;
  for (const m of momentosDoDia) {
    if (m.inicio < abre) abre = m.inicio;
    if (m.fim > fecha) fecha = m.fim;
  }
  const distancia = (candidato: string) => {
    if (candidato < abre) return minutosEntre(candidato, abre);
    if (candidato > fecha) return minutosEntre(fecha, candidato);
    return 0;
  };
  return distancia(noSeguinte) < distancia(noDia) ? noSeguinte : noDia;
}

// Momento EDITADO: entre as duas datas, vale a mais perto do início que ele
// tinha. Editar é deslocar um momento que já existe, então 23:50 que vira
// 00:10 anda vinte minutos, não volta quase um dia.
export function resolverInicioEditado(
  diaLogico: string,
  inicioAntigo: string,
  hora: string,
): string {
  const noDia = `${diaLogico} ${hora}:00`;
  const noSeguinte = `${adicionarDias(diaLogico, 1)} ${hora}:00`;
  const distancia = (candidato: string) =>
    Math.abs(minutosEntre(inicioAntigo, candidato));
  return distancia(noSeguinte) < distancia(noDia) ? noSeguinte : noDia;
}

// O fim é a primeira ocorrência da hora a partir do início: hora menor que a
// do início vira o dia seguinte. Hora igual devolve o próprio início, e
// erroDeJanela recusa.
export function resolverFim(inicio: string, hora: string): string {
  const data = inicio.slice(0, 10);
  const candidato = `${data} ${hora}:00`;
  return candidato < inicio ? `${adicionarDias(data, 1)} ${hora}:00` : candidato;
}

// 'YYYY-MM-DD HH:MM:SS' => 'HH:MM'
export function horaDe(datetime: string): string {
  return datetime.slice(11, 16);
}

// "às 10:40", mas "à 01:10": a hora 01 é singular.
export function asHoras(hora: string): string {
  return `${hora.startsWith("01") ? "à" : "às"} ${hora}`;
}

export function dasHoras(hora: string): string {
  return `${hora.startsWith("01") ? "da" : "das"} ${hora}`;
}

// Virada da meia-noite só até este tamanho (Pedro, 18/12/2026). Acima disso é
// quase sempre o fim que ficou sem corrigir: quem muda só o início de um
// momento de 20:00 a 20:10 para 20:40 salvaria um momento de 23 h 30 min, e o
// resto do dia andaria um dia inteiro.
const LIMITE_DA_VIRADA_MIN = 12 * 60;

// O fato da virada longa demais, ou null se a janela vale. Sozinho, para o
// formulário e o desfazer dizerem a mesma coisa.
// O limite é comparado sem arredondar: janela com segundos (o construtor não
// grava, mas o banco aceita) não passa por estar alguns segundos acima.
function viradaLonga(nome: string, inicio: string, fim: string): string | null {
  const virou = fim.slice(0, 10) !== inicio.slice(0, 10);
  const passou =
    milissegundosEntre(inicio, fim) > LIMITE_DA_VIRADA_MIN * 60000;
  if (!virou || !passou) return null;
  return `${nome} ficaria com ${formatarDuracao(minutosEntre(inicio, fim))}, ${dasHoras(horaDe(inicio))} ${asHoras(horaDe(fim))} do dia seguinte.`;
}

// O motivo da recusa para um início e um fim já resolvidos, ou null se valem.
// Os planos põem "Nada foi salvo." na frente.
export function erroDeJanela(
  nome: string,
  inicio: string,
  fim: string,
): string | null {
  if (inicio === fim) {
    return `${nome} está com início e fim iguais, ${horaDe(inicio)}.`;
  }
  const longa = viradaLonga(nome, inicio, fim);
  return longa === null ? null : `${longa} Corrija o fim.`;
}

export interface MomentoCorrente {
  id: number;
  nome: string;
  dia: string;
  inicio: string;
  fim: string;
  // As contas daqui recebem só a fila: lista que ainda tenha quem acontece ao lado dela
  // (MomentoGravado) não passa pelo tipo sem o filaDe.
  ao_mesmo_tempo?: 0;
}

// Horário novo de um momento que a operação mexeu sem a pessoa ter tocado nele.
export interface MudancaHorario {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

// O que mudou além do próprio momento, para o aviso depois de salvar:
// `terminam` são os momentos que passaram a terminar em outra hora, `andaram`
// é quantos seguintes se deslocaram e `minutos` é o deslocamento, com sinal
// (positivo anda para frente, negativo volta).
export interface ResumoCorrente {
  terminam: { nome: string; fim: string }[];
  andaram: number;
  minutos: number;
}

// Cada recusa sai dos planos com um tipo fixo junto do texto (Pedro,
// 19/12/2026): quem precisa do motivo lê o tipo, nunca o texto, que pode
// mudar.
//  - janela: início e fim iguais, ou virada da meia-noite longa demais
//  - ordem: início novo igual ou anterior ao início do momento anterior
//  - corrente: um momento que a corrente moveria ficaria fora das travas
//  - momento-sumiu: o momento não está mais no cronograma
//  - dia-fora: o dia não está mais nas datas do retiro
//  - repetido: o momento novo é igual a um que já está do lado da fila
//  - desfazer: o desfazer foi recusado
export type TipoRecusa =
  | "janela"
  | "ordem"
  | "corrente"
  | "momento-sumiu"
  | "dia-fora"
  | "repetido"
  | "desfazer";

export interface Recusa {
  ok: false;
  erro: string;
  tipo: TipoRecusa;
}

export function recusar(tipo: TipoRecusa, erro: string): Recusa {
  return { ok: false, erro, tipo };
}

export type PlanoEdicao =
  | Recusa
  | {
      ok: true;
      inicio: string;
      fim: string;
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
    };

// A ordem da corrente: por início, com o id desempatando para ela não depender
// de quem chama.
function porInicio(
  a: { id: number; inicio: string },
  b: { id: number; inicio: string },
): number {
  return a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id;
}

export function ordenarDoDia<M extends { id: number; dia: string; inicio: string }>(
  momentos: M[],
  dia: string,
): M[] {
  return momentos.filter((x) => x.dia === dia).sort(porInicio);
}

// Depois de qual um momento está, na lista de um dia; null no primeiro.
function depoisDeQual(
  doDia: { id: number; inicio: string }[],
  id: number,
): number | null {
  const naOrdem = [...doDia].sort(porInicio);
  return naOrdem[naOrdem.findIndex((x) => x.id === id) - 1]?.id ?? null;
}

// Desloca em milissegundos (achado do CodeRabbit no PR #14): com janela
// gravada com segundos, deslocar em minutos arredondados deixaria o seguinte
// até 30 s fora do fim do anterior. Só o resumo do aviso fica em minutos.
function deslocar(momento: MomentoCorrente, ms: number): MudancaHorario {
  return {
    id: momento.id,
    nome: momento.nome,
    inicio: somarMilissegundos(momento.inicio, ms),
    fim: somarMilissegundos(momento.fim, ms),
  };
}

// Toda recusa do salvar começa com "Nada foi salvo." (Pedro, 19/12/2026). As
// do desfazer começam com "Nada foi desfeito.".
export function naoSalvou(motivo: string): string {
  return `Nada foi salvo. ${motivo}`;
}

export const ERRO_MOMENTO_SUMIU = naoSalvou(
  "Esse momento não está mais no cronograma. A lista mostra o cronograma de agora.",
);

// O que a edição manda, com o nome do campo no formulário.
export type CampoDoMomento = "nome" | "hora_inicio" | "hora_fim" | "musica" | "recebe_fotos";

export const camposDoMomento = (m: RetratoMomento): Valores<CampoDoMomento> => ({
  nome: m.nome,
  hora_inicio: horaDe(m.inicio),
  hora_fim: horaDe(m.fim),
  musica: m.musica ?? "",
  recebe_fotos: String(m.recebe_fotos),
});

export const ERRO_DIA_SUMIU = naoSalvou(
  "Esse dia não está mais nas datas do retiro. As abas mostram os dias de agora.",
);

// A confirmação (modal de choque ou de exclusão) mostrou um plano, e o
// cronograma mudou em outra aba antes de ela ser enviada.
export const ERRO_CONFIRMACAO_VELHA = naoSalvou(
  "O cronograma não está mais como a confirmação mostrou. A lista mostra o cronograma de agora.",
);

// O mesmo no arrastar, em que não houve confirmação (Pedro, 26/12/2026).
export const ERRO_ORDEM_VELHA = naoSalvou(
  "O cronograma mudou antes de você soltar. A lista mostra o cronograma de agora.",
);

// As travas do formulário, para uma janela que não foi digitada: o início cai
// na data do dia lógico ou na seguinte, e virada da meia-noite só até 12 h.
// Devolve o fato da primeira janela que fica de fora, ou null se todas valem.
function foraDasTravas(
  dia: string,
  janelas: { nome: string; inicio: string; fim: string }[],
): string | null {
  for (const x of janelas) {
    const data = x.inicio.slice(0, 10);
    if (data !== dia && data !== adicionarDias(dia, 1)) {
      return `${x.nome} começaria em ${diaMes(x.inicio)}, fora deste dia.`;
    }
    const longa = viradaLonga(x.nome, x.inicio, x.fim);
    if (longa !== null) return longa;
  }
  return null;
}

// A corrente não grava janela que o formulário recusaria: um momento que ela
// cortou, esticou ou deslocou para fora das travas ficaria sem poder ser salvo
// de novo, e o desfazer se recusaria a trazê-lo de volta. A recusa diz qual
// momento ficaria de fora.
export function recusaDaCorrente(
  dia: string,
  mudancas: MudancaHorario[],
): Recusa | null {
  const fato = foraDasTravas(dia, mudancas);
  return fato === null ? null : recusar("corrente", naoSalvou(fato));
}

// Ninguém começa antes de quem vem antes na ordem do dia.
function recusaDaOrdem(
  momento: { nome: string; inicio: string },
  anterior: { nome: string; inicio: string },
): Recusa {
  return recusar(
    "ordem",
    naoSalvou(
      `${momento.nome} não pode começar ${asHoras(horaDe(momento.inicio))}: ${anterior.nome}, o momento anterior, começa ${asHoras(horaDe(anterior.inicio))}.`,
    ),
  );
}

// Editar o horário de um momento.
//  - Início: o anterior passa a terminar no início novo só quando os dois
//    estavam colados (fim de um igual ao início do outro) ou quando iam se
//    cruzar. O site nunca preenche sozinho um buraco que já existe.
//  - Fim: os seguintes do mesmo dia lógico andam junto (fim novo menos fim
//    antigo), cada um mantendo a duração. A tela nunca pergunta: sempre andam.
//  - Início igual ou anterior ao início do momento anterior é recusado:
//    trocar a ordem é o arrastar (planejarOrdem).
export function planejarEdicao(
  momentos: MomentoCorrente[],
  edicao: { id: number; horaInicio: string; horaFim: string },
): PlanoEdicao {
  const alvo = momentos.find((x) => x.id === edicao.id);
  if (!alvo) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const doDia = ordenarDoDia(momentos, alvo.dia);
  const posicao = doDia.findIndex((x) => x.id === alvo.id);
  const anterior = posicao > 0 ? doDia[posicao - 1] : null;
  const seguintes = doDia.slice(posicao + 1);

  const inicio = resolverInicioEditado(alvo.dia, alvo.inicio, edicao.horaInicio);
  const fim = resolverFim(inicio, edicao.horaFim);
  const erro = erroDeJanela(alvo.nome, inicio, fim);
  if (erro) return recusar("janela", naoSalvou(erro));

  const mudancas: MudancaHorario[] = [];
  const terminam: ResumoCorrente["terminam"] = [];
  if (anterior && inicio !== alvo.inicio) {
    if (inicio <= anterior.inicio) {
      return recusaDaOrdem({ nome: alvo.nome, inicio }, anterior);
    }
    const estavamColados = anterior.fim === alvo.inicio;
    const iamSeCruzar = inicio < anterior.fim;
    if (estavamColados || iamSeCruzar) {
      mudancas.push({ ...deslocar(anterior, 0), fim: inicio });
      terminam.push({ nome: anterior.nome, fim: inicio });
    }
  }

  const ms = milissegundosEntre(alvo.fim, fim);
  if (ms !== 0) {
    for (const seguinte of seguintes) mudancas.push(deslocar(seguinte, ms));
  }
  const recusa = recusaDaCorrente(alvo.dia, mudancas);
  if (recusa !== null) return recusa;

  return {
    ok: true,
    inicio,
    fim,
    mudancas,
    resumo: {
      terminam,
      andaram: ms === 0 ? 0 : seguintes.length,
      minutos: minutosEntre(alvo.fim, fim),
    },
  };
}

// O lugar de um momento na ordem do dia: logo depois de qual, ou no começo (null).
export interface Ordem {
  id: number;
  depoisDe: number | null;
}

export type PlanoOrdem =
  | Recusa
  | {
      ok: true;
      // quem foi arrastado vem primeiro; solto no mesmo lugar, ninguém muda
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
    };

// Arrastar um momento para outro lugar do mesmo dia lógico (Pedro, 26/12/2026).
//  - Quem foi arrastado mantém a duração. Subindo, começa onde começava o
//    primeiro do caminho; descendo, termina onde terminava o último.
//  - Cada um do caminho anda essa duração, para o outro lado, e um buraco entre
//    eles fica do mesmo tamanho. Fora do caminho, nada muda.
//  - Com momentos que já se cruzam, a ordem pedida pode não ficar de pé: aí nada
//    é gravado. O cruzamento que continua a lista mostra, e o desfazer devolve.
export function planejarOrdem(momentos: MomentoCorrente[], ordem: Ordem): PlanoOrdem {
  const alvo = momentos.find((x) => x.id === ordem.id);
  if (!alvo) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const doDia = ordenarDoDia(momentos, alvo.dia);
  const outros = doDia.filter((x) => x.id !== alvo.id);
  const vizinho = outros.findIndex((x) => x.id === ordem.depoisDe);
  if (ordem.depoisDe !== null && vizinho < 0) {
    return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  }
  const de = doDia.indexOf(alvo);
  const para = vizinho + 1;
  if (para === de) {
    return { ok: true, mudancas: [], resumo: { terminam: [], andaram: 0, minutos: 0 } };
  }

  const sobe = para < de;
  const caminho = sobe ? outros.slice(para, de) : outros.slice(de, para);
  const duracao = milissegundosEntre(alvo.inicio, alvo.fim);
  const vaiAndar = sobe
    ? milissegundosEntre(alvo.inicio, caminho[0].inicio)
    : milissegundosEntre(alvo.fim, caminho[caminho.length - 1].fim);
  const mudancas = [
    deslocar(alvo, vaiAndar),
    ...caminho.map((x) => deslocar(x, sobe ? duracao : -duracao)),
  ];

  const naOrdem = [...outros.slice(0, para), alvo, ...outros.slice(para)].map(
    (x) => mudancas.find((y) => y.id === x.id) ?? x,
  );
  for (let i = 1; i < naOrdem.length; i++) {
    if (porInicio(naOrdem[i], naOrdem[i - 1]) < 0) {
      return recusaDaOrdem(naOrdem[i], naOrdem[i - 1]);
    }
  }
  const recusa = recusaDaCorrente(alvo.dia, mudancas);
  if (recusa !== null) return recusa;

  const minutos = minutosEntre(alvo.inicio, alvo.fim);
  return {
    ok: true,
    mudancas,
    resumo: { terminam: [], andaram: caminho.length, minutos: sobe ? minutos : -minutos },
  };
}

// Soltar já é a confirmação: vai junto a marca do dia que a lista mostrava, e o
// servidor só grava por cima desse mesmo dia.
export function assinaturaDaOrdem(momentos: MomentoGravado[], id: number): string {
  const dia = momentos.find((x) => x.id === id)?.dia;
  return dia === undefined ? "" : JSON.stringify(retratar(momentos, dia));
}

// O que o modal de choque mostra antes da confirmação. Sai do mesmo plano que
// grava, para a tela dizer exatamente o que vai acontecer.
export interface PreviaChoque {
  novo: { nome: string; inicio: string; fim: string };
  // momentos em cujo horário o novo cai
  cruzados: { nome: string; inicio: string; fim: string }[];
  // quem passa a terminar no início do novo, com a duração que sobra
  cortados: { nome: string; fim: string; minutos: number }[];
  // seguintes que andam, com o início novo de cada um, na ordem do dia
  seguintes: { nome: string; inicio: string }[];
  minutos: number;
  // o seguinte que fica na hora dele, quando o novo termina exatamente ali
  continua: { nome: string; inicio: string } | null;
  // intervalo que fica sem momento, quando o novo termina antes do seguinte
  buraco: { de: string; ate: string } | null;
  // fim do dia passando do primeiro momento do dia lógico seguinte
  entreDias: {
    ultimo: { nome: string; fim: string; novo: boolean };
    primeiro: { nome: string; inicio: string; dia: string };
  } | null;
}

export type PlanoInsercao =
  | Recusa
  | {
      ok: true;
      inicio: string;
      fim: string;
      choque: boolean;
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
      previa: PreviaChoque | null;
    };

// Momento novo na fila: entra pela hora de início, na posição dele no dia.
//  - Sem choque (não cai no horário de nenhum momento): entra e nada mais
//    muda. Buraco antes ou depois dele fica.
//  - Com choque, a resposta "Um depois do outro": quem estava em andamento no
//    início do novo passa a terminar ali, e os que começam do início do novo
//    em diante andam o quanto o novo passa do início do primeiro deles. Se o
//    novo termina antes, ninguém anda e o intervalo fica sem momento.
// O plano de choque só é gravado depois da confirmação (decidirInsercao).
export function planejarInsercao(
  momentos: MomentoCorrente[],
  dias: string[],
  novo: { dia: string; nome: string; horaInicio: string; horaFim: string },
): PlanoInsercao {
  // As datas do retiro podem ter mudado em outra aba: momento em dia que não
  // é dia lógico ficaria fora de todas as abas.
  if (!dias.includes(novo.dia)) return recusar("dia-fora", ERRO_DIA_SUMIU);
  const doDia = ordenarDoDia(momentos, novo.dia);
  const inicio = resolverInicioNovo(novo.dia, doDia, novo.horaInicio);
  const fim = resolverFim(inicio, novo.horaFim);
  const erro = erroDeJanela(novo.nome, inicio, fim);
  if (erro) return recusar("janela", naoSalvou(erro));

  const cruzados = doDia.filter((x) => x.inicio < fim && x.fim > inicio);
  if (cruzados.length === 0) {
    return {
      ok: true,
      inicio,
      fim,
      choque: false,
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
      previa: null,
    };
  }

  const emAndamento = doDia.filter((x) => x.inicio < inicio && x.fim > inicio);
  const seguintes = doDia.filter((x) => x.inicio >= inicio);
  const passa =
    seguintes.length > 0 ? milissegundosEntre(seguintes[0].inicio, fim) : 0;
  const minutos = passa > 0 ? minutosEntre(seguintes[0].inicio, fim) : 0;

  const cortes: MudancaHorario[] = emAndamento.map((x) => ({
    id: x.id,
    nome: x.nome,
    inicio: x.inicio,
    fim: inicio,
  }));
  const deslocados = passa > 0 ? seguintes.map((x) => deslocar(x, passa)) : [];
  const mudancas = [...cortes, ...deslocados];
  const recusa = recusaDaCorrente(novo.dia, mudancas);
  if (recusa !== null) return recusa;

  return {
    ok: true,
    inicio,
    fim,
    choque: true,
    mudancas,
    resumo: {
      terminam: cortes.map((x) => ({ nome: x.nome, fim: x.fim })),
      andaram: deslocados.length,
      minutos,
    },
    previa: {
      novo: { nome: novo.nome, inicio, fim },
      cruzados: cruzados.map((x) => ({ nome: x.nome, inicio: x.inicio, fim: x.fim })),
      cortados: cortes.map((x) => ({
        nome: x.nome,
        fim: x.fim,
        minutos: minutosEntre(x.inicio, x.fim),
      })),
      seguintes: deslocados.map((x) => ({ nome: x.nome, inicio: x.inicio })),
      minutos,
      continua:
        seguintes.length > 0 && passa === 0
          ? { nome: seguintes[0].nome, inicio: seguintes[0].inicio }
          : null,
      buraco:
        seguintes.length > 0 && passa < 0
          ? { de: fim, ate: seguintes[0].inicio }
          : null,
      entreDias: fimDoDiaPassaDoSeguinte(momentos, dias, novo.dia, doDia, mudancas, {
        nome: novo.nome,
        fim,
      }),
    },
  };
}

// Depois da inserção, o maior fim do dia passa do primeiro momento do próximo
// dia lógico que tem momentos? Só conta quando quem passa é o momento novo ou
// um momento que a inserção moveu: sobreposição que já existia é assunto do
// aviso fixo da tela, não deste modal.
function fimDoDiaPassaDoSeguinte(
  momentos: MomentoCorrente[],
  dias: string[],
  dia: string,
  doDia: MomentoCorrente[],
  mudancas: MudancaHorario[],
  novo: { nome: string; fim: string },
): PreviaChoque["entreDias"] {
  const proximoDia = [...dias]
    .sort()
    .find((d) => d > dia && momentos.some((x) => x.dia === d));
  if (!proximoDia) return null;
  const primeiro = ordenarDoDia(momentos, proximoDia)[0];

  let ultimo = { nome: novo.nome, fim: novo.fim, novo: true, mexido: true };
  for (const x of doDia) {
    const mudanca = mudancas.find((y) => y.id === x.id);
    const fim = mudanca ? mudanca.fim : x.fim;
    if (fim > ultimo.fim) {
      ultimo = { nome: x.nome, fim, novo: false, mexido: fim !== x.fim };
    }
  }
  if (!ultimo.mexido || ultimo.fim <= primeiro.inicio) return null;
  return {
    ultimo: { nome: ultimo.nome, fim: ultimo.fim, novo: ultimo.novo },
    primeiro: { nome: primeiro.nome, inicio: primeiro.inicio, dia: proximoDia },
  };
}

// Quem mais entra na marca do que a confirmação mostrou, além da conta da fila: todos os
// que estão do lado no dia, com a hora de cada um (Pedro, 26/12/2026). Sem isso, quem
// tenta de novo depois de uma resposta perdida gravaria o mesmo momento duas vezes,
// porque a fila não muda quando alguém entra do lado. Vem nos planos do dia inteiro
// (plano-do-dia.ts).
export interface Conferidos {
  conferidos?: { id: number; nome: string; inicio: string; fim: string; recebe_fotos?: number }[];
  // Quem anda junto, porque a janela diz. Quem começa antes de todos está preso ao primeiro
  // da fila: se outro momento entra no começo do dia, deixa de andar, e a conta da fila é
  // a mesma.
  junto?: { id: number }[];
  // Quem passa a ser a fila quando a exclusão tira o último dela. Ninguém muda de hora, então
  // sem isso a marca seria a mesma depois de outro momento entrar na fila, ou sair dela.
  viramFila?: number[];
}

const marcaDos = ({ conferidos = [], junto = [], viramFila = [] }: Conferidos): unknown[] => [
  ...(conferidos.length === 0 ? [] : [conferidos.map((x) => [x.id, x.nome, x.inicio, x.fim])]),
  ...(junto.length === 0 ? [] : [junto.map((x) => x.id)]),
  ...(viramFila.length === 0 ? [] : [viramFila]),
];

// Marca do que o modal mostrou: os horários que seriam gravados e tudo o que
// o modal diz (nomes, horas e o aviso entre os dias, que estão na prévia, e quem
// já está do lado e recebe as fotos, que é a resposta da segunda tela). A
// confirmação devolve essa marca, e o servidor só grava se o plano de agora
// for o mesmo.
export function assinaturaDaInsercao(
  plano: Extract<PlanoInsercao, { ok: true }> & Conferidos,
): string {
  return JSON.stringify([
    plano.inicio,
    plano.fim,
    plano.mudancas.map((x) => [x.id, x.inicio, x.fim]),
    plano.previa,
    ...marcaDos(plano),
    (plano.conferidos ?? []).filter((x) => x.recebe_fotos === 1).map((x) => x.id),
  ]);
}

// Sem choque e sem modal antes, grava. Com choque, só grava a confirmação do
// plano que o modal mostrou; se o cronograma mudou no meio, o modal reabre com
// os fatos de agora. Se o choque sumiu depois de o modal aparecer, não há o que
// reabrir, e gravar seria gravar um plano que a pessoa não viu: recusa.
export function decidirInsercao(
  plano: Extract<PlanoInsercao, { ok: true }> & Conferidos,
  resposta: string | null,
  previaVista: string | null,
): "gravar" | "perguntar" | "recusar" {
  const confere = previaVista === assinaturaDaInsercao(plano);
  if (!plano.choque) {
    return previaVista === null || confere ? "gravar" : "recusar";
  }
  const respondeu = resposta === "sequencia" || resposta === "ao-mesmo-tempo";
  return respondeu && confere ? "gravar" : "perguntar";
}

export type PlanoExclusao =
  | Recusa
  | {
      ok: true;
      alvo: { nome: string; inicio: string; fim: string };
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
    };

// Excluir um momento (Pedro, 18/12/2026): os seguintes do mesmo dia lógico
// voltam a duração do excluído, e o anterior não muda. Buraco que existia
// depois dele fica do mesmo tamanho.
export function planejarExclusao(
  momentos: MomentoCorrente[],
  id: number,
): PlanoExclusao {
  const alvo = momentos.find((x) => x.id === id);
  if (!alvo) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const doDia = ordenarDoDia(momentos, alvo.dia);
  const seguintes = doDia.slice(doDia.findIndex((x) => x.id === id) + 1);
  const ms = -milissegundosEntre(alvo.inicio, alvo.fim);
  const minutos = seguintes.length > 0 ? -minutosEntre(alvo.inicio, alvo.fim) : 0;
  const mudancas = seguintes.map((x) => deslocar(x, ms));
  const recusa = recusaDaCorrente(alvo.dia, mudancas);
  if (recusa !== null) return recusa;
  return {
    ok: true,
    alvo: { nome: alvo.nome, inicio: alvo.inicio, fim: alvo.fim },
    mudancas,
    resumo: { terminam: [], andaram: seguintes.length, minutos },
  };
}

// Marca do que a confirmação de exclusão mostrou: o momento que sai e os
// horários novos dos seguintes, com os nomes. A confirmação devolve essa
// marca, e o servidor só exclui se o plano de agora for o mesmo.
// As fotos colocadas à mão no momento entram na marca: a confirmação diz
// quantas passam para o dia, e se alguém subir mais uma com o modal aberto a
// exclusão é recusada como qualquer confirmação velha.
export function assinaturaDaExclusao(
  plano: Extract<PlanoExclusao, { ok: true }> & Conferidos,
  aMao: FotosAMao | null = null,
): string {
  const { alvo, mudancas } = plano;
  const partes: unknown[] = [
    [alvo.nome, alvo.inicio, alvo.fim],
    mudancas.map((x) => [x.id, x.nome, x.inicio, x.fim]),
  ];
  if (aMao && aMao.fotos + aMao.videos > 0) {
    partes.push([aMao.fotos, aMao.videos, aMao.dias]);
  }
  return JSON.stringify([...partes, ...marcaDos(plano)]);
}

// Excluir desloca os seguintes, então só vale com a confirmação do plano de
// agora. Envio sem a marca não passou pela confirmação.
export function decidirExclusao(
  plano: Extract<PlanoExclusao, { ok: true }> & Conferidos,
  previaVista: string | null,
  aMao: FotosAMao | null = null,
): "gravar" | "recusar" {
  return previaVista === assinaturaDaExclusao(plano, aMao) ? "gravar" : "recusar";
}

// Desfazer (Pedro, 18/12/2026): a última ação salva volta ao que era, pelo
// botão do aviso. Não há histórico no banco: o aviso carrega o retrato do dia
// lógico antes e depois da ação, e o servidor só desfaz se o dia de agora for
// exatamente o que a ação deixou.

export interface RetratoMomento {
  id: number;
  nome: string;
  musica: string | null;
  inicio: string;
  fim: string;
  // 1 = acontece ao lado da fila do dia (ao-mesmo-tempo.ts)
  ao_mesmo_tempo: 0 | 1;
  // só quem está do lado pode não receber as fotos do horário
  recebe_fotos: 0 | 1;
}

export interface MomentoGravado extends RetratoMomento {
  dia: string;
}

export interface Desfazer {
  tipo: "edicao" | "insercao" | "exclusao" | "ordem";
  // o momento editado, o que entrou, o que saiu ou o que foi arrastado
  id: number;
  dia: string;
  antes: RetratoMomento[];
  depois: RetratoMomento[];
}

// Quem está na fila recebe sempre as fotos do horário.
const NA_FILA = { ao_mesmo_tempo: 0, recebe_fotos: 1 } as const;

function retratar(momentos: MomentoGravado[], dia: string): RetratoMomento[] {
  return momentos
    .filter((x) => x.dia === dia)
    .map((x) => ({
      id: x.id,
      nome: x.nome,
      musica: x.musica,
      inicio: x.inicio,
      fim: x.fim,
      ao_mesmo_tempo: x.ao_mesmo_tempo,
      recebe_fotos: x.recebe_fotos,
    }))
    .sort((a, b) => a.id - b.id);
}

function mesmoRetrato(a: RetratoMomento, b: RetratoMomento): boolean {
  return (
    a.id === b.id &&
    a.nome === b.nome &&
    a.musica === b.musica &&
    a.inicio === b.inicio &&
    a.fim === b.fim &&
    a.ao_mesmo_tempo === b.ao_mesmo_tempo &&
    a.recebe_fotos === b.recebe_fotos
  );
}

function mesmosRetratos(a: RetratoMomento[], b: RetratoMomento[]): boolean {
  return a.length === b.length && a.every((x, i) => mesmoRetrato(x, b[i]));
}

// O desfazer de uma ação que a rota acabou de gravar: `momentos` é o que havia
// antes, com quem está do lado, `acao` é o momento como a ação o deixou e
// `mudancas` são os horários que a corrente moveu. Quem anda junto do lado sai
// daqui mesmo. Devolve null quando a ação não mudou nada.
export function registrarDesfazer(
  momentos: MomentoGravado[],
  acao:
    | ({ tipo: "edicao" } & RetratoMomento)
    | ({ tipo: "insercao"; dia: string } & RetratoMomento)
    | { tipo: "exclusao" | "ordem"; id: number },
  mudancas: MudancaHorario[],
): Desfazer | null {
  const dia =
    acao.tipo === "insercao"
      ? acao.dia
      : momentos.find((x) => x.id === acao.id)?.dia;
  if (dia === undefined) return null;

  const doDia = ordenarDoDia(momentos, dia);
  // a edição pode mudar a hora do próprio momento, e aí quem está preso a ele anda
  const naFila = acao.tipo === "edicao" ? [acao, ...mudancas] : mudancas;
  const andaram = [...mudancas, ...quemVaiJunto(doDia, naFila)];
  const viramFila = acao.tipo === "exclusao" ? quemViraFila(doDia, acao.id) : [];
  const antes = retratar(momentos, dia);
  const depois = antes
    // arrastar só muda horas: quem foi arrastado está entre as mudanças
    .filter((x) => x.id !== acao.id || acao.tipo === "ordem")
    .map((x) => {
      const mudanca = andaram.find((y) => y.id === x.id);
      return mudanca ? { ...x, inicio: mudanca.inicio, fim: mudanca.fim } : x;
    })
    .map((x) => (viramFila.includes(x.id) ? { ...x, ...NA_FILA } : x));
  if (acao.tipo === "edicao" || acao.tipo === "insercao") {
    depois.push({
      id: acao.id,
      nome: acao.nome,
      musica: acao.musica,
      inicio: acao.inicio,
      fim: acao.fim,
      ao_mesmo_tempo: acao.ao_mesmo_tempo,
      recebe_fotos: acao.recebe_fotos,
    });
    depois.sort((a, b) => a.id - b.id);
  }
  if (mesmosRetratos(antes, depois)) return null;
  return { tipo: acao.tipo, id: acao.id, dia, antes, depois };
}

function ehId(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isInteger(valor) && valor > 0;
}

// 'YYYY-MM-DD HH:MM:SS' de uma data e hora que existem.
function ehDatetime(valor: unknown): valor is string {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(valor)
  ) {
    return false;
  }
  const ms = Date.parse(`${valor.replace(" ", "T")}Z`);
  return (
    !Number.isNaN(ms) &&
    new Date(ms).toISOString().slice(0, 19).replace("T", " ") === valor
  );
}

const ehZeroOuUm = (valor: unknown): valor is 0 | 1 => valor === 0 || valor === 1;

function lerRetratos(lista: unknown): RetratoMomento[] | null {
  if (!Array.isArray(lista)) return null;
  const retratos: RetratoMomento[] = [];
  for (const item of lista) {
    if (typeof item !== "object" || item === null) return null;
    const { id, nome, musica, inicio, fim, ao_mesmo_tempo, recebe_fotos } = item as Record<
      string,
      unknown
    >;
    if (
      !ehId(id) ||
      typeof nome !== "string" ||
      nome.trim() === "" ||
      (musica !== null && typeof musica !== "string") ||
      !ehDatetime(inicio) ||
      !ehDatetime(fim) ||
      inicio >= fim ||
      // desfazer de uma aba aberta antes da migration 0009 não tem as duas
      !ehZeroOuUm(ao_mesmo_tempo) ||
      !ehZeroOuUm(recebe_fotos) ||
      (ao_mesmo_tempo === 0 && recebe_fotos === 0) ||
      retratos.some((x) => x.id === id)
    ) {
      return null;
    }
    retratos.push({ id, nome, musica, inicio, fim, ao_mesmo_tempo, recebe_fotos });
  }
  return retratos.sort((a, b) => a.id - b.id);
}

// O desfazer volta do navegador como texto de um campo escondido, e é tratado
// como qualquer entrada de formulário: formatos válidos, início antes do fim
// e a forma de uma ação só (os mesmos momentos antes e depois, fora o que
// entrou ou saiu). Qualquer coisa fora disso devolve null, e nada é gravado.
// Que os momentos são deste retiro e deste dia, quem garante é
// planejarDesfazer, ao comparar o `depois` com o banco.
export function lerDesfazer(texto: string | null): Desfazer | null {
  if (texto === null) return null;
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof bruto !== "object" || bruto === null) return null;
  const campos = bruto as Record<string, unknown>;
  const { tipo, id, dia } = campos;
  if (
    tipo !== "edicao" &&
    tipo !== "insercao" &&
    tipo !== "exclusao" &&
    tipo !== "ordem"
  ) {
    return null;
  }
  if (!ehId(id) || typeof dia !== "string" || !ehDatetime(`${dia} 00:00:00`)) {
    return null;
  }
  const antes = lerRetratos(campos.antes);
  const depois = lerRetratos(campos.depois);
  if (antes === null || depois === null) return null;

  const outros = (lista: RetratoMomento[]) =>
    lista
      .filter((x) => x.id !== id)
      .map((x) => x.id)
      .join(",");
  if (outros(antes) !== outros(depois)) return null;
  if (antes.some((x) => x.id === id) !== (tipo !== "insercao")) return null;
  if (depois.some((x) => x.id === id) !== (tipo !== "exclusao")) return null;
  if (mesmosRetratos(antes, depois)) return null;
  return { tipo, id, dia, antes, depois };
}

export const ERRO_DESFAZER =
  "Nada foi desfeito. O cronograma mudou depois desse aviso.";

export type PlanoDesfazer =
  | Recusa
  | {
      ok: true;
      dia: string;
      // o momento que a ação tinha inserido
      excluir: number | null;
      // o momento que a ação tinha excluído; volta com id novo
      inserir: Omit<RetratoMomento, "id"> | null;
      // só os momentos que a ação mudou, como eram antes
      atualizar: RetratoMomento[];
      aviso: string;
    };

// O `antes` vem do navegador, e conferir o `depois` com o banco não diz nada
// sobre ele. Aqui a ação é refeita a partir do `antes`, com as mesmas funções
// que gravam: só vale o desfazer cujo `antes` leva, por uma ação do
// construtor, exatamente ao `depois`. Isso prende ao banco tudo o que a ação
// não tocou: nome, música e duração dos outros momentos do dia.
//
// Limite conhecido: o desfazer confere o estado do dia e as travas do
// formulário (travaDoQueVolta), mas não é assinado. O que a própria ação
// mudou não tem como ser conferido sem guardar ou assinar o desfazer no
// servidor, e não há migration nem segredo para isso. Dentro das travas, um
// envio montado à mão, por quem já entra no admin, ainda escolhe o momento que
// "volta" de uma exclusão, o estado anterior do momento editado e o fim
// anterior do momento cortado por uma inserção.
function antesLevaAoDepois(desfazer: Desfazer, dias: string[]): boolean {
  const { tipo, id, dia, antes, depois } = desfazer;
  const alvo = (tipo === "exclusao" ? antes : depois).find((x) => x.id === id);
  const mudancas = mudancasRefeitas(desfazer, dias);
  if (alvo === undefined || mudancas === null) return false;
  const momentos = antes.map((x) => ({ ...x, dia }));
  const acao =
    tipo === "edicao"
      ? { tipo, ...alvo }
      : tipo === "insercao"
        ? { tipo, dia, ...alvo }
        : { tipo, id };
  const refeito = registrarDesfazer(momentos, acao, mudancas);
  return refeito !== null && mesmosRetratos(refeito.depois, depois);
}

// O que a ação muda na fila, refeito a partir do `antes`; null se ela não chega ao
// `depois`. O que se faz com quem está do lado não mexe na fila.
function mudancasRefeitas(
  { tipo, id, dia, antes, depois }: Desfazer,
  dias: string[],
): MudancaHorario[] | null {
  const fila = filaDe(antes.map((x) => ({ ...x, dia })));
  if (tipo === "ordem") {
    const depoisDe = depoisDeQual(filaDe(depois), id);
    const plano = planejarOrdem(fila, { id, depoisDe });
    return plano.ok ? plano.mudancas : null;
  }
  const alvo = (tipo === "exclusao" ? antes : depois).find((x) => x.id === id);
  if (alvo === undefined) return null;
  // ninguém passa do lado para a fila, nem o contrário, por uma edição
  const era = antes.find((x) => x.id === id) ?? alvo;
  if (era.ao_mesmo_tempo !== alvo.ao_mesmo_tempo) return null;
  if (alvo.ao_mesmo_tempo === 1) return [];
  if (tipo === "exclusao") {
    const plano = planejarExclusao(fila, id);
    return plano.ok ? plano.mudancas : null;
  }
  const horas = { horaInicio: horaDe(alvo.inicio), horaFim: horaDe(alvo.fim) };
  const plano =
    tipo === "edicao"
      ? planejarEdicao(fila, { id, ...horas })
      : planejarInsercao(fila, dias, { dia, nome: alvo.nome, ...horas });
  const chegou = plano.ok && plano.inicio === alvo.inicio && plano.fim === alvo.fim;
  return chegou ? plano.mudancas : null;
}

// As travas do formulário, para cada momento que o desfazer grava (Pedro,
// 19/12/2026). Sem elas, um envio montado à mão gravaria um momento em outro
// ano ou com meses de duração, e o motor daria a ele as fotos de "Geral" e da
// Preparação. A frase é própria: aqui o cronograma não mudou.
function travaDoQueVolta(
  dia: string,
  volta: { nome: string; inicio: string; fim: string }[],
): string | null {
  const fato = foraDasTravas(dia, volta);
  return fato === null ? null : `Nada foi desfeito. ${fato}`;
}

// Desfazer a criação de um momento que já recebeu foto à mão tirava o momento
// sem a confirmação que o "Excluir" mostra (Pedro, 19/12/2026). A frase diz
// quantas são e manda para o "Excluir", que conta o que acontece com elas.
// Devolve null quando não há foto à mão, e a concordância segue a de
// linhaFotosAMao.
export function recusaDesfazerComFotosAMao(
  nomeDoMomento: string,
  aMao: FotosAMao | null,
): string | null {
  if (!aMao) return null;
  const { fotos, videos } = aMao;
  if (fotos + videos === 0) return null;
  const asFotos = `${fotos} ${fotos === 1 ? "foto" : "fotos"}`;
  const osVideos = `${videos} ${videos === 1 ? "vídeo" : "vídeos"}`;
  let quem: string;
  let colocados: string;
  let comElas: string;
  if (videos === 0) {
    quem = asFotos;
    colocados = fotos === 1 ? "colocada" : "colocadas";
    comElas = fotos === 1 ? "ela" : "elas";
  } else if (fotos === 0) {
    quem = osVideos;
    colocados = videos === 1 ? "colocado" : "colocados";
    comElas = videos === 1 ? "ele" : "eles";
  } else {
    quem = `${asFotos} e ${osVideos}`;
    colocados = "colocados";
    comElas = "eles";
  }
  return (
    `Nada foi desfeito. ${nomeDoMomento} já tem ${quem} ${colocados} à mão. ` +
    `Para tirar ${nomeDoMomento}, use Excluir, que mostra o que acontece com ${comElas}.`
  );
}

// O que gravar para desfazer. Recusa se o dia lógico de agora não for
// exatamente o que a ação deixou (desfazer por cima de outra mudança
// espalharia horários velhos pelo dia), se o `antes` não for o de uma ação de
// verdade, se o que volta não passar pelas travas do formulário ou se a ação a
// desfazer for a criação de um momento que já recebeu foto à mão.
//
// `aMao` é só do momento que a ação criou: na edição não há momento a tirar, e
// na exclusão as fotos à mão já saíram para o dia.
export function planejarDesfazer(
  momentos: MomentoGravado[],
  dias: string[],
  desfazer: Desfazer | null,
  aMao: FotosAMao | null = null,
): PlanoDesfazer {
  const recusa = recusar("desfazer", ERRO_DESFAZER);
  if (desfazer === null || !dias.includes(desfazer.dia)) return recusa;
  const { tipo, id, dia, antes, depois } = desfazer;
  if (!mesmosRetratos(retratar(momentos, dia), depois)) return recusa;
  if (!antesLevaAoDepois(desfazer, dias)) return recusa;

  // Só a criação tira um momento ao ser desfeita; conferido depois do estado do
  // dia, para a frase nunca nomear um momento que já não está mais lá.
  if (tipo === "insercao") {
    const criado = depois.find((x) => x.id === id);
    const comFotos = recusaDesfazerComFotosAMao(criado?.nome ?? "", aMao);
    if (comFotos !== null) return recusar("desfazer", comFotos);
  }

  const volta = antes.find((x) => x.id === id);
  const inserir =
    tipo === "exclusao" && volta
      ? {
          nome: volta.nome,
          musica: volta.musica,
          inicio: volta.inicio,
          fim: volta.fim,
          ao_mesmo_tempo: volta.ao_mesmo_tempo,
          recebe_fotos: volta.recebe_fotos,
        }
      : null;
  const atualizar = antes.filter((x) => {
    const agora = depois.find((y) => y.id === x.id);
    return agora !== undefined && !mesmoRetrato(x, agora);
  });
  const trava = travaDoQueVolta(dia, [
    ...(inserir === null ? [] : [inserir]),
    ...atualizar,
  ]);
  if (trava !== null) return recusar("desfazer", trava);
  return {
    ok: true,
    dia,
    excluir: tipo === "insercao" ? id : null,
    inserir,
    atualizar,
    aviso: textoAvisoDesfeito(desfazer),
  };
}

// '2099-01-02' => '02/01'
function diaMes(data: string): string {
  return `${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

// Texto dos avisos fixos do dia (calcularAvisos, em cronograma.ts).
export function textoAvisoDoDia(aviso: Aviso): string {
  const [primeiro, segundo] = aviso.entre;
  const intervalo = `${dasHoras(horaDe(aviso.de))} ${asHoras(horaDe(aviso.ate))}`;
  return aviso.tipo === "buraco"
    ? `Sem momento ${intervalo}, entre ${primeiro} e ${segundo}.`
    : `${primeiro} e ${segundo} se cruzam ${intervalo}.`;
}

export interface AvisoEntreDias {
  ultimo: { nome: string; fim: string };
  primeiro: { nome: string; inicio: string; dia: string };
}

// A cascata não atravessa o dia lógico: quando o maior fim de um dia passa do
// primeiro momento do próximo dia lógico que tem momentos, o construtor salva
// e avisa. O aviso aparece nas abas dos dois dias.
export function avisosEntreDias(
  momentos: MomentoCorrente[],
  dias: string[],
  diaAtivo: string,
): AvisoEntreDias[] {
  const comMomentos = [...dias]
    .sort()
    .filter((d) => momentos.some((x) => x.dia === d));
  const avisos: AvisoEntreDias[] = [];
  for (let i = 0; i < comMomentos.length - 1; i++) {
    const dia = comMomentos[i];
    const proximoDia = comMomentos[i + 1];
    if (dia !== diaAtivo && proximoDia !== diaAtivo) continue;
    let ultimo = ordenarDoDia(momentos, dia)[0];
    for (const x of ordenarDoDia(momentos, dia)) {
      if (x.fim > ultimo.fim) ultimo = x;
    }
    const primeiro = ordenarDoDia(momentos, proximoDia)[0];
    if (ultimo.fim > primeiro.inicio) {
      avisos.push({
        ultimo: { nome: ultimo.nome, fim: ultimo.fim },
        primeiro: { nome: primeiro.nome, inicio: primeiro.inicio, dia: proximoDia },
      });
    }
  }
  return avisos;
}

export function textoAvisoEntreDias(aviso: AvisoEntreDias): string {
  const { ultimo, primeiro } = aviso;
  return `${ultimo.nome} termina ${asHoras(horaDe(ultimo.fim))} de ${diaMes(ultimo.fim)}, e ${primeiro.nome}, o primeiro de ${diaMes(primeiro.dia)}, começa ${asHoras(horaDe(primeiro.inicio))}.`;
}

// Frases de tela. Regra do Pedro (DESIGN.md, "Copy e microtexto"): toda frase
// traz um fato, com nome e hora, e nenhuma repete o rótulo do botão. Nome de
// momento vem sem artigo antes, e nenhum "dele" ou "dela" se refere a um
// momento (Pedro, 19/12/2026): o gênero do nome real não é conhecido.

// Aviso depois de salvar: só o que mudou além do próprio momento. Sem nada
// para contar, não há aviso.
export function textoAvisoSalvar(resumo: ResumoCorrente): string | null {
  const frases = resumo.terminam.map(
    (x) => `${x.nome} passou a terminar ${horaDe(x.fim)}.`,
  );
  if (resumo.andaram > 0) {
    const paraFrente = resumo.minutos > 0;
    const verbo =
      resumo.andaram === 1
        ? `momento ${paraFrente ? "andou" : "voltou"}`
        : `momentos ${paraFrente ? "andaram" : "voltaram"}`;
    frases.push(
      `${resumo.andaram} ${verbo} ${formatarDuracao(Math.abs(resumo.minutos))}.`,
    );
  }
  return frases.length > 0 ? frases.join(" ") : null;
}

function ficou(x: { nome: string; inicio: string; fim: string }): string {
  return `${x.nome} ficou ${dasHoras(horaDe(x.inicio))} ${asHoras(horaDe(x.fim))}.`;
}

// Um pedaço do horário, e quem recebe as fotos dele: alguém do lado ou, no nulo, a fila.
export interface Trecho<M> {
  de: string;
  ate: string;
  doLado: M | null;
}

// O horário partido onde muda quem recebe. Quem decide é o motor, com a hora em que cada pedaço
// começa: com dois do lado que se cruzam, o desempate dele não se repete aqui.
export function trechosDasFotos<M extends RetratoMomento>(
  { de, ate }: { de: string; ate: string },
  doDia: M[],
): Trecho<M>[] {
  const lado = doLadoEm(doDia);
  const pontas = lado.flatMap((m) => [m.inicio, m.fim]).filter((h) => h > de && h < ate);
  const inicios = [...new Set([de, ...pontas.sort()])];
  const trechos: Trecho<M>[] = [];
  inicios.forEach((inicio, i) => {
    const fim = inicios[i + 1] ?? ate;
    const quem = atribuirMomento(inicio, doDia);
    const doLado = lado.find((m) => m.id === quem) ?? null;
    const antes = trechos.at(-1);
    if (antes && antes.doLado === doLado) antes.ate = fim;
    else trechos.push({ de: inicio, ate: fim, doLado });
  });
  return trechos;
}

// Quem está do lado ou, se o pedaço é da fila, os dela com quem ele cruza.
const quemRecebe = <M extends RetratoMomento>({ de, ate, doLado }: Trecho<M>, fila: M[]): M[] =>
  doLado === null ? horarioDividido({ inicio: de, fim: ate }, fila).com : [doLado];

const nomesOuGeral = (momentos: RetratoMomento[]): string =>
  momentos.length === 0 ? "Geral" : listarNomes(momentos.map((m) => m.nome));

export const fraseDoTrecho = (trecho: Trecho<RetratoMomento>, fila: RetratoMomento[]): string =>
  `As fotos tiradas entre ${horaDe(trecho.de)} e ${horaDe(trecho.ate)} vão para ${nomesOuGeral(quemRecebe(trecho, fila))}.`;

// O horário partido entre o que é de quem está do lado, se ele receber, e o que outro leva mesmo assim.
// `semEle` é o pedaço dele com ele sem receber.
function partirAsFotos<M extends RetratoMomento>(
  momento: M,
  doDia: M[],
  horario: { de: string; ate: string },
) {
  const se = (recebe_fotos: 0 | 1) =>
    doDia.map((m) => (m.id === momento.id ? { ...m, recebe_fotos } : m));
  const recebendo = trechosDasFotos(horario, se(1));
  const dele = recebendo.filter((t) => t.doLado?.id === momento.id);
  return {
    dele,
    deOutro: recebendo.filter((t) => t.doLado?.id !== momento.id),
    semEle: dele.flatMap((t) => trechosDasFotos(t, se(0))),
  };
}

// O que a escolha de quem está do lado decide no horário que ele divide com a fila. `outros` é quem
// recebe se não for ele, na ordem do horário. O pedaço que outro leva mesmo que ele receba vira
// frase, e a escolha não o alcança. É a conta da janela de adicionar, que pergunta só por esse
// horário.
export interface EscolhaDasFotos<M> {
  decide: boolean;
  outros: M[];
  frases: string[];
}

export function escolhaDasFotos<M extends RetratoMomento>(
  momento: M,
  doDia: M[],
): EscolhaDasFotos<M> {
  const fila = filaDe(doDia) as M[];
  const { dele, deOutro, semEle } = partirAsFotos(momento, doDia, horarioDividido(momento, fila));
  const decide = dele.length > 0;
  const outros = (decide ? semEle : deOutro).flatMap((t) => quemRecebe(t, fila));
  return {
    decide,
    outros: outros.filter((m, i) => outros.findIndex((x) => x.id === m.id) === i),
    frases: deOutro.map((t) => fraseDoTrecho(t, fila)),
  };
}

export const nomesDosOutros = ({ outros }: EscolhaDasFotos<RetratoMomento>): string =>
  nomesOuGeral(outros);

// O horário de que a tela e o aviso falam, num momento que já existe: o que ele divide com a fila. Se
// outro leva esse horário todo, a escolha ainda pode decidir o que sobra antes e depois (Pedro,
// 02/01/2027), e aí é o do momento inteiro.
function horarioDaEscolha(
  momento: RetratoMomento,
  doDia: RetratoMomento[],
): { de: string; ate: string } {
  const dividido = horarioDividido(momento, filaDe(doDia));
  const decide = partirAsFotos(momento, doDia, dividido).dele.length > 0;
  return decide ? dividido : { de: momento.inicio, ate: momento.fim };
}

// O que a escolha decide num momento que já existe. Nenhum horário: não há o que escolher.
export interface EscolhaDoMomento {
  horarios: { de: string; ate: string }[];
  outros: string;
  frases: string[];
}

export function escolhaDoMomento(
  momento: RetratoMomento,
  doDia: RetratoMomento[],
): EscolhaDoMomento {
  const noDividido = escolhaDasFotos(momento, doDia);
  const horario = horarioDaEscolha(momento, doDia);
  if (noDividido.decide) {
    return {
      horarios: [horario],
      outros: nomesDosOutros(noDividido),
      frases: noDividido.frases,
    };
  }
  const fila = filaDe(doDia);
  const { dele, deOutro, semEle } = partirAsFotos(momento, doDia, horario);
  return {
    horarios: dele,
    // o pedaço sem ninguém é de Geral, também quando outro recebe o resto
    outros: listarNomes([...new Set(semEle.map((t) => nomesOuGeral(quemRecebe(t, fila))))]),
    frases: deOutro.map((t) => fraseDoTrecho(t, fila)),
  };
}

// Para quem vão as fotos do horário que a escolha alcança, uma frase por pedaço.
function frasesDasFotos(momento: RetratoMomento, doDia: RetratoMomento[]): string {
  const fila = filaDe(doDia);
  return trechosDasFotos(horarioDaEscolha(momento, doDia), doDia)
    .map((t) => fraseDoTrecho(t, fila))
    .join(" ");
}

// Como ficou o momento editado. Se a hora é a mesma e a escolha das fotos não, conta a escolha.
function comoFicou(
  agora: RetratoMomento,
  era: RetratoMomento | undefined,
  retratos: RetratoMomento[],
): string {
  const soAsFotos =
    era !== undefined &&
    era.recebe_fotos !== agora.recebe_fotos &&
    era.inicio === agora.inicio &&
    era.fim === agora.fim;
  return soAsFotos ? frasesDasFotos(agora, [...retratos].sort(porInicio)) : ficou(agora);
}

// Quem está do lado e anda com a fila, antes de salvar, depois e no desfazer. Com um ou dois,
// a hora de cada um; com três, só os nomes; de quatro em diante, dois nomes e quantos mais.
const JUNTO = {
  vai: ["vai para", "andam"],
  foi: ["foi para", "andaram"],
  voltou: ["voltou para", "voltaram"],
} as const;

export function frasesDeQuemVaiJunto(junto: Junto[], verbo: keyof typeof JUNTO): string[] {
  const [um, varios] = JUNTO[verbo];
  if (junto.length <= 2) {
    return junto.map((x) => `${x.nome} ${um} ${horaDe(x.inicio)}, junto com ${x.com}.`);
  }
  const nomes = junto.map((x) => x.nome);
  const quem =
    nomes.length === 3
      ? listarNomes(nomes)
      : `${nomes[0]}, ${nomes[1]} e mais ${nomes.length - 2}`;
  return [`${quem} ${varios} junto.`];
}

// Aviso de uma ação gravada que mudou algo. O botão "Desfazer" mora nele,
// então a frase existe sempre. Momento novo começa com "X entrou no
// cronograma." e exclusão com "X saiu do cronograma.", e depois vem o que a
// corrente mudou (Pedro, 19/12/2026). A edição conta o que a corrente mudou
// e, quando ela não moveu ninguém, como o próprio momento ficou. A ordem conta
// os dois: como ficou quem foi arrastado e quanto andaram os que estavam no
// caminho. No fim, quem andou junto do lado (Pedro, 26/12/2026).
export function textoAvisoDaAcao(
  desfazer: Desfazer,
  resumo: ResumoCorrente,
): string {
  const corrente = textoAvisoSalvar(resumo);
  const { tipo, id, antes, depois } = desfazer;
  const alvo = (tipo === "exclusao" ? antes : depois).find((x) => x.id === id);
  if (alvo === undefined) return corrente ?? "";
  const frases = corrente === null ? [] : [corrente];
  if (tipo === "ordem") frases.unshift(ficou(alvo));
  else if (tipo === "insercao") frases.unshift(`${alvo.nome} entrou no cronograma.`);
  else if (tipo === "exclusao") frases.unshift(`${alvo.nome} saiu do cronograma.`);
  else if (corrente === null) {
    frases.push(comoFicou(alvo, antes.find((x) => x.id === id), depois));
  }
  return [...frases, ...frasesDeQuemVaiJunto(quemAndouJunto(desfazer), "foi")].join(" ");
}

const quemAndouJunto = ({ antes, depois }: Desfazer): Junto[] =>
  quemVaiJunto([...antes].sort(porInicio), depois);

// Os mesmos, com a hora e o nome para onde voltam.
function quemVoltaJunto(desfazer: Desfazer): Junto[] {
  const antes = [...desfazer.antes].sort(porInicio);
  return quemAndouJunto(desfazer).map((x) => {
    const { inicio, fim } = antes.find((y) => y.id === x.id) ?? x;
    return { ...x, inicio, fim, com: presoA({ inicio }, filaDe(antes))?.nome ?? x.com };
  });
}

// O que o desfazer muda nos outros momentos, na forma do aviso de salvar: quem
// volta a terminar na hora antiga e quantos andam de volta.
function resumoDaVolta({ id, antes, depois }: Desfazer): ResumoCorrente {
  const terminam: ResumoCorrente["terminam"] = [];
  let andaram = 0;
  let minutos = 0;
  for (const era of [...antes].sort(porInicio)) {
    const agora = depois.find((x) => x.id === era.id);
    if (era.id === id || agora === undefined || era.ao_mesmo_tempo === 1) continue;
    if (era.inicio === agora.inicio) {
      if (era.fim !== agora.fim) terminam.push({ nome: era.nome, fim: era.fim });
    } else {
      if (andaram === 0) minutos = minutosEntre(agora.inicio, era.inicio);
      andaram++;
    }
  }
  return { terminam, andaram, minutos };
}

// Aviso depois de desfazer: as frases do aviso de salvar, no sentido
// contrário, com o momento que saiu, que voltou ou que foi arrastado na frente
// e, no fim, quem volta junto do lado.
function textoAvisoDesfeito(desfazer: Desfazer): string {
  const { tipo, id, antes, depois } = desfazer;
  const frases: string[] = [];
  const saiu = tipo === "insercao" ? depois.find((x) => x.id === id) : undefined;
  if (saiu) frases.push(`${saiu.nome} saiu do cronograma.`);
  const era = antes.find((x) => x.id === id);
  if (tipo === "exclusao" && era) {
    frases.push(`${era.nome} voltou para o cronograma.`);
  }
  if (tipo === "ordem" && era) frases.push(ficou(era));
  const corrente = textoAvisoSalvar(resumoDaVolta(desfazer));
  if (corrente !== null) frases.push(corrente);
  if (frases.length === 0 && era) {
    frases.push(comoFicou(era, depois.find((x) => x.id === id), antes));
  }
  return [...frases, ...frasesDeQuemVaiJunto(quemVoltaJunto(desfazer), "voltou")].join(" ");
}

// "A", "A e B", "A, B e C"
export function listarNomes(nomes: string[]): string {
  if (nomes.length <= 1) return nomes.join("");
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

function maiuscula(frase: string): string {
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

function fraseDeQuemTermina(x: { nome: string; fim: string; minutos: number }): string {
  return `${x.nome} passa a terminar ${horaDe(x.fim)} e fica com ${formatarDuracao(x.minutos)}.`;
}

// Quem anda, antes de salvar: com um ou dois, a hora nova de cada um; de três em
// diante, o primeiro e quantos vão atrás.
function fraseDeQuemAnda(
  andam: { nome: string; inicio: string }[],
  minutos: number,
): string | null {
  if (andam.length === 0) return null;
  const [um, dois] = andam;
  const volta = minutos < 0;
  const primeiro = `${um.nome} ${volta ? "volta" : "vai"} para ${horaDe(um.inicio)}`;
  if (andam.length === 1) return `${primeiro}.`;
  if (andam.length === 2) {
    return `${primeiro} e ${dois.nome} para ${horaDe(dois.inicio)}.`;
  }
  const quanto = formatarDuracao(Math.abs(minutos));
  return `${primeiro}, e os ${andam.length - 1} momentos seguintes ${volta ? "voltam" : "andam"} ${quanto}.`;
}

// Modal de choque do momento novo: o fato no título e, em cada linha, o que
// "Colocar um depois do outro" muda.
export function textoModalChoque(previa: PreviaChoque): {
  titulo: string;
  linhas: string[];
} {
  const { novo, cruzados, cortados, seguintes, continua, buraco, entreDias } =
    previa;
  const onde =
    cruzados.length === 1
      ? `${cruzados[0].nome} (${horaDe(cruzados[0].inicio)} a ${horaDe(cruzados[0].fim)})`
      : listarNomes(cruzados.map((x) => x.nome));
  const titulo = `${novo.nome} (${horaDe(novo.inicio)} a ${horaDe(novo.fim)}) cai no horário de ${onde}.`;

  const linhas = cortados.map(fraseDeQuemTermina);
  const andam = fraseDeQuemAnda(seguintes, previa.minutos);
  if (andam !== null) linhas.push(andam);
  if (continua) {
    linhas.push(`${continua.nome} continua ${asHoras(horaDe(continua.inicio))}.`);
  }
  if (buraco) {
    linhas.push(
      `${maiuscula(dasHoras(horaDe(buraco.de)))} ${asHoras(horaDe(buraco.ate))} fica sem momento.`,
    );
  }
  if (entreDias) {
    const { ultimo, primeiro } = entreDias;
    linhas.push(
      `${ultimo.nome}, o último do dia, ${ultimo.novo ? "termina" : "passa a terminar"} ${horaDe(ultimo.fim)}. ${primeiro.nome}, o primeiro de ${diaMes(primeiro.dia)}, começa ${asHoras(horaDe(primeiro.inicio))}.`,
    );
  }
  return { titulo, linhas };
}

// O efeito de uma edição, enquanto a pessoa digita: quem passa a terminar em outra
// hora e quem anda. null quando ninguém mais muda.
export function textoDoEfeito(
  momentos: MomentoCorrente[],
  plano: Extract<PlanoEdicao, { ok: true }>,
): string | null {
  const { mudancas, resumo } = plano;
  const comecaIgual = (x: MudancaHorario) =>
    momentos.some((m) => m.id === x.id && m.inicio === x.inicio);
  const frases = mudancas
    .filter(comecaIgual)
    .map((x) => fraseDeQuemTermina({ ...x, minutos: minutosEntre(x.inicio, x.fim) }));
  const andam = mudancas.filter((x) => !comecaIgual(x));
  const anda = fraseDeQuemAnda(andam, resumo.minutos);
  if (anda !== null) frases.push(anda);
  return frases.length > 0 ? frases.join(" ") : null;
}

// Confirmação de exclusão: o que muda antes de a pessoa confirmar.
export function textoExclusao(plano: Extract<PlanoExclusao, { ok: true }>): {
  titulo: string;
  linha: string;
} {
  const { alvo, mudancas, resumo } = plano;
  const titulo = `Excluir ${alvo.nome} (${horaDe(alvo.inicio)} a ${horaDe(alvo.fim)})?`;
  if (mudancas.length === 0) {
    return {
      titulo,
      linha: "É o último momento do dia: nenhum outro muda de horário.",
    };
  }
  const quanto = formatarDuracao(Math.abs(resumo.minutos));
  const primeiro = mudancas[0];
  const linha =
    mudancas.length === 1
      ? `${primeiro.nome} volta ${quanto} e passa a começar ${horaDe(primeiro.inicio)}.`
      : `Os ${mudancas.length} momentos seguintes voltam ${quanto}. ${primeiro.nome} passa a começar ${horaDe(primeiro.inicio)}.`;
  return { titulo, linha };
}

// Fotos e vídeos colocados à mão ("Organizar manualmente") no momento que vai
// ser excluído, e os rótulos dos dias para onde vão ("Dia 2", "Pré-retiro"),
// na ordem do retiro. Quase sempre um só (agruparFotosAMao, em lugar.ts).
export interface FotosAMao {
  fotos: number;
  videos: number;
  dias: string[];
}

// ["Dia 2", "Dia 3"] com "o" => "o Dia 2 e o Dia 3"
function listaDeDias(dias: string[], antes: string): string {
  const partes = dias.map((dia) => `${antes} ${dia}`);
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

// Linha a mais na confirmação de exclusão, só quando o momento tem foto à
// mão: ela fica no dia, sem momento, e o Desfazer não a devolve (ele recria o
// momento com outro id).
export function linhaFotosAMao(
  nomeDoMomento: string,
  aMao: FotosAMao | null,
): string | null {
  if (!aMao) return null;
  const { fotos, videos, dias } = aMao;
  const total = fotos + videos;
  if (total === 0) return null;
  const asFotos = fotos === 1 ? "a foto" : `as ${fotos} fotos`;
  const osVideos = videos === 1 ? "o vídeo" : `os ${videos} vídeos`;
  let quem: string;
  let colocados: string;
  let essas: string;
  let elas: string;
  if (videos === 0) {
    quem = asFotos;
    colocados = fotos === 1 ? "colocada" : "colocadas";
    essas = fotos === 1 ? "essa foto" : "essas fotos";
    elas = fotos === 1 ? "ela continua" : "elas continuam";
  } else if (fotos === 0) {
    quem = osVideos;
    colocados = videos === 1 ? "colocado" : "colocados";
    essas = videos === 1 ? "esse vídeo" : "esses vídeos";
    elas = videos === 1 ? "ele continua" : "eles continuam";
  } else {
    quem = `${asFotos} e ${osVideos}`;
    colocados = "colocados";
    essas = "esses arquivos";
    elas = "eles continuam";
  }
  const passam = total === 1 ? "passa" : "passam";
  return `${maiuscula(quem)} ${colocados} à mão em ${nomeDoMomento} ${passam} para ${listaDeDias(dias, "o")}, sem momento. Desfazer a exclusão traz ${nomeDoMomento} de volta, mas não ${essas}: ${elas} ${listaDeDias(dias, "no")}.`;
}

// Enquanto a pessoa digita, antes de salvar. As mesmas contas dos planos: a
// duração que aparece é a que seria gravada.

// 'HH:MM' de uma hora que existe. A rota usa a mesma conferência: hora como
// 25:99 passaria por um formato frouxo e viraria conta com NaN.
export function ehHora(texto: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto);
}

export function duracaoDaEdicao(
  momento: { dia: string; inicio: string },
  horaInicio: string,
  horaFim: string,
): string | null {
  if (!ehHora(horaInicio) || !ehHora(horaFim)) return null;
  const inicio = resolverInicioEditado(momento.dia, momento.inicio, horaInicio);
  const fim = resolverFim(inicio, horaFim);
  return fim > inicio ? formatarDuracao(minutosEntre(inicio, fim)) : null;
}

// Quem começa no dia seguinte do calendário: a tela só mostra a hora, e a data
// diz que o momento continua no dia lógico da aba.
function depoisDaMeiaNoite(dia: string, inicio: string): string | null {
  return inicio.slice(0, 10) === dia
    ? null
    : `Começa em ${diaMes(inicio)}, depois da meia-noite.`;
}

export function previaDoNovo(
  dia: string,
  momentosDoDia: { inicio: string; fim: string }[],
  horaInicio: string,
  horaFim: string,
): { duracao: string | null; madrugada: string | null } {
  if (!ehHora(horaInicio)) return { duracao: null, madrugada: null };
  const inicio = resolverInicioNovo(dia, momentosDoDia, horaInicio);
  const fim = ehHora(horaFim) ? resolverFim(inicio, horaFim) : inicio;
  return {
    duracao: fim > inicio ? formatarDuracao(minutosEntre(inicio, fim)) : null,
    madrugada: depoisDaMeiaNoite(dia, inicio),
  };
}

export function previaDaEdicao(
  momento: { dia: string; inicio: string },
  horaInicio: string,
  horaFim: string,
): { duracao: string | null; madrugada: string | null } {
  return {
    duracao: duracaoDaEdicao(momento, horaInicio, horaFim),
    madrugada: ehHora(horaInicio)
      ? depoisDaMeiaNoite(
          momento.dia,
          resolverInicioEditado(momento.dia, momento.inicio, horaInicio),
        )
      : null,
  };
}
