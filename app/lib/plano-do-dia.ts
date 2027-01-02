// O que cada ação do construtor muda no dia inteiro: a conta da fila, que é de corrente.ts,
// e quem anda junto do lado dela (ao-mesmo-tempo.ts). A rota grava estes planos, e a tela
// mostra o efeito deles antes de salvar.

import {
  doLadoEm,
  filaDe,
  horarioDividido,
  type Junto,
  quemVaiJunto,
  quemViraFila,
} from "./ao-mesmo-tempo";
import {
  asHoras,
  type Conferidos,
  dasHoras,
  ERRO_MOMENTO_SUMIU,
  erroDeJanela,
  escolhaDasFotos,
  frasesDeQuemVaiJunto,
  horaDe,
  listarNomes,
  type MomentoGravado,
  type MudancaHorario,
  naoSalvou,
  nomesDosOutros,
  type Ordem,
  ordenarDoDia,
  type PlanoEdicao,
  type PlanoExclusao,
  type PlanoInsercao,
  type PlanoOrdem,
  type PreviaChoque,
  planejarEdicao,
  planejarExclusao,
  planejarInsercao,
  planejarOrdem,
  type Recusa,
  recusaDaCorrente,
  recusar,
  resolverFim,
  resolverInicioEditado,
  type ResumoCorrente,
  textoDoEfeito,
  textoExclusao,
  textoModalChoque,
} from "./corrente";

type Valido<P> = Extract<P, { ok: true }> & { junto: Junto[] };
type EdicaoValida = Valido<PlanoEdicao>;
type InsercaoValida = Valido<PlanoInsercao> & Conferidos;
type OrdemValida = Valido<PlanoOrdem>;
type ExclusaoValida = Valido<PlanoExclusao> &
  Conferidos & {
    viramFila: number[];
    // quem a janela diz que continua na mesma hora, ou null quando ela conta quem anda
    continuam: Horario[] | null;
  };

interface Horario {
  nome: string;
  inicio: string;
  fim: string;
}

// O que se faz com quem está do lado não mexe na fila.
export const NINGUEM_ANDA: {
  mudancas: MudancaHorario[];
  resumo: ResumoCorrente;
  junto: Junto[];
} = {
  mudancas: [],
  resumo: { terminam: [], andaram: 0, minutos: 0 },
  junto: [],
};

// Quem anda junto passa pelas mesmas travas da fila: se um ficasse de fora, a ação inteira é
// recusada, com o nome desse momento.
function comQuemVaiJunto<P extends object>(
  plano: P,
  momentos: MomentoGravado[],
  dia: string,
  mudancas: MudancaHorario[],
): Recusa | (P & { junto: Junto[] }) {
  const junto = quemVaiJunto(ordenarDoDia(momentos, dia), mudancas);
  return recusaDaCorrente(dia, junto) ?? { ...plano, junto };
}

export function edicaoNoDia(
  momentos: MomentoGravado[],
  edicao: { id: number; nome: string; horaInicio: string; horaFim: string },
): Recusa | EdicaoValida {
  const { id, nome, horaInicio, horaFim } = edicao;
  const alvo = momentos.find((m) => m.id === id);
  if (alvo === undefined) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  if (alvo.ao_mesmo_tempo === 1) {
    const inicio = resolverInicioEditado(alvo.dia, alvo.inicio, horaInicio);
    const fim = resolverFim(inicio, horaFim);
    const erro = erroDeJanela(alvo.nome, inicio, fim);
    if (erro !== null) return recusar("janela", naoSalvou(erro));
    return { ok: true, inicio, fim, ...NINGUEM_ANDA };
  }
  const plano = planejarEdicao(filaDe(momentos), { id, horaInicio, horaFim });
  if (!plano.ok) return plano;
  const { inicio, fim, mudancas } = plano;
  // a frase diz a quem quem anda está preso, e o nome é o que está nos campos
  return comQuemVaiJunto(plano, momentos, alvo.dia, [{ id, nome, inicio, fim }, ...mudancas]);
}

// O momento novo entra na fila. Quem decide se ele fica do lado é a resposta da janela.
export function insercaoNoDia(
  momentos: MomentoGravado[],
  dias: string[],
  novo: { dia: string; nome: string; horaInicio: string; horaFim: string },
): Recusa | InsercaoValida {
  const plano = planejarInsercao(filaDe(momentos), dias, novo);
  if (!plano.ok) return plano;
  const { inicio, fim } = plano;
  // A janela não teria como dizer que ele já está lá: quem respondeu e ficou sem a resposta
  // do site gravaria o segundo (Pedro, 26/12/2026). Na fila, ela cita o próprio momento.
  const conferidos = doLadoEm(ordenarDoDia(momentos, novo.dia));
  if (conferidos.some((m) => m.nome === novo.nome && m.inicio === inicio && m.fim === fim)) {
    const horas = `${dasHoras(horaDe(inicio))} ${asHoras(horaDe(fim))}`;
    return recusar("repetido", naoSalvou(`${novo.nome} já está no cronograma, ${horas}.`));
  }
  return comQuemVaiJunto({ ...plano, conferidos }, momentos, novo.dia, plano.mudancas);
}

// Se o último da fila sai, vira fila quem estava do lado.
export function exclusaoNoDia(momentos: MomentoGravado[], id: number): Recusa | ExclusaoValida {
  const alvo = momentos.find((m) => m.id === id);
  if (alvo === undefined) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const doDia = ordenarDoDia(momentos, alvo.dia);
  const lado = doLadoEm(doDia);
  if (alvo.ao_mesmo_tempo === 1) {
    const { nome, inicio, fim } = alvo;
    const { com } = horarioDividido(alvo, filaDe(doDia));
    return {
      ok: true,
      alvo: { nome, inicio, fim },
      ...NINGUEM_ANDA,
      viramFila: [],
      continuam: com,
      conferidos: [...lado, ...com],
    };
  }
  const plano = planejarExclusao(filaDe(momentos), id);
  if (!plano.ok) return plano;
  const viramFila = quemViraFila(doDia, id);
  const continuam = viramFila.length > 0 ? lado : null;
  const mais = { viramFila, continuam, conferidos: lado };
  return comQuemVaiJunto({ ...plano, ...mais }, momentos, alvo.dia, plano.mudancas);
}

export function ordemNoDia(momentos: MomentoGravado[], ordem: Ordem): Recusa | OrdemValida {
  const alvo = momentos.find((m) => m.id === ordem.id);
  if (alvo === undefined) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const plano = planejarOrdem(filaDe(momentos), ordem);
  if (!plano.ok) return plano;
  return comQuemVaiJunto(plano, momentos, alvo.dia, plano.mudancas);
}

// O efeito de uma edição, enquanto a pessoa digita: a frase da fila e quem anda junto.
export function efeitoNoDia(momentos: MomentoGravado[], plano: EdicaoValida): string | null {
  const daFila = textoDoEfeito(filaDe(momentos), plano);
  const frases = [...(daFila === null ? [] : [daFila]), ...frasesDeQuemVaiJunto(plano.junto, "vai")];
  return frases.length > 0 ? frases.join(" ") : null;
}

const deAte = ({ inicio, fim }: Horario) => `${horaDe(inicio)} a ${horaDe(fim)}`;

function fraseDeQuemContinua(momentos: Horario[]): string {
  if (momentos.length === 1) return `${momentos[0].nome} continua de ${deAte(momentos[0])}.`;
  return `${listarNomes(momentos.map((m) => m.nome))} continuam nos horários deles.`;
}

// A janela de excluir. Alguém da fila: a frase de sempre e quem anda junto. Quem está do
// lado, ou o último da fila com gente do lado: só quem continua.
export function textosDaExclusao(plano: ExclusaoValida): { titulo: string; linhas: string[] } {
  const { titulo, linha } = textoExclusao(plano);
  const { continuam, junto } = plano;
  if (continuam === null) {
    return { titulo, linhas: [linha, ...frasesDeQuemVaiJunto(junto, "vai")] };
  }
  if (continuam.length === 0) {
    return { titulo, linhas: ["Nenhum outro momento muda de horário."] };
  }
  return { titulo, linhas: [fraseDeQuemContinua(continuam)] };
}

// A janela do momento novo no horário de outro: o que cada resposta faz e, depois de "Ao
// mesmo tempo", a pergunta de quem recebe as fotos.
export interface TextosDoChoque {
  titulo: string;
  aoMesmoTempo: string;
  umDepoisDoOutro: string[];
  fotos: {
    titulo: string;
    pergunta: string;
    fila: { nome: string; horas: string }[];
    novo: { nome: string; horas: string };
    // o que muda para quem não recebe
    seFila: string;
    seNovo: string;
  };
}

// O número de quem ainda não foi gravado: maior que todos, como o que o banco vai dar. O motor o usa
// para desempatar.
const AINDA_SEM_ID = Number.MAX_SAFE_INTEGER;

export function textosDoChoque(
  previa: PreviaChoque,
  junto: Junto[],
  momentos: MomentoGravado[],
  dia: string,
): TextosDoChoque {
  const { novo, cruzados } = previa;
  const { titulo, linhas } = textoModalChoque(previa);
  const { de, ate } = horarioDividido(novo, cruzados);
  const asFotos = `as fotos tiradas entre ${horaDe(de)} e ${horaDe(ate)}`;
  const nomes = listarNomes(cruzados.map((m) => m.nome));
  const lado = (m: Horario) => ({ nome: m.nome, horas: deAte(m) });
  // quem recebe de verdade se não for o novo: pode ser outro que já está do lado
  const comEle: MomentoGravado = {
    ...novo,
    id: AINDA_SEM_ID,
    dia,
    musica: null,
    ao_mesmo_tempo: 1,
    recebe_fotos: 1,
  };
  const escolha = escolhaDasFotos(comEle, ordenarDoDia([...momentos, comEle], dia));
  const { decide, outros, frases } = escolha;
  const so = outros.length === 1;
  const osDois = cruzados.length === 1 && so && outros[0].ao_mesmo_tempo === 0;
  const comAsFrases = (frase: string) => [frase, ...frases].join(" ");
  return {
    titulo,
    aoMesmoTempo: `${fraseDeQuemContinua(cruzados)} Na próxima tela você escolhe ${osDois ? "qual dos dois" : "quem"} recebe ${asFotos}.`,
    umDepoisDoOutro: [...linhas, ...frasesDeQuemVaiJunto(junto, "vai")],
    fotos: {
      titulo: `${novo.nome} ao mesmo tempo que ${nomes}`,
      pergunta: `Quem recebe ${asFotos}?`,
      fila: outros.map(lado),
      novo: lado(novo),
      seFila: comAsFrases(`${novo.nome} só recebe foto pelo Organizar manualmente.`),
      seNovo: decide
        ? comAsFrases(
            `Nesse horário, ${nomesDosOutros(escolha)} só ${so ? "recebe" : "recebem"} foto pelo Organizar manualmente.`,
          )
        : frases.join(" "),
    },
  };
}
