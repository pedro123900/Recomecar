import { describe, expect, test } from "vitest";
import {
  assinaturaDaInsercao,
  type MomentoGravado,
  planejarEdicao,
  planejarExclusao,
  planejarInsercao,
  planejarOrdem,
} from "./corrente";
import { filaDe } from "./ao-mesmo-tempo";
import {
  edicaoNoDia,
  efeitoNoDia,
  exclusaoNoDia,
  insercaoNoDia,
  ordemNoDia,
  textosDaExclusao,
  textosDoChoque,
} from "./plano-do-dia";
import { DIAS, doLado, DOMINGO, pebolim, retiro, SABADO } from "./retiro-de-teste";

// Dados 100% sintéticos (o 97 inventado): Trilha curta vai das 17:50 às 18:35, Karaokê até as
// 19:15, e Fantoches até as 19:50. Chá da madrugada é o último do sábado.
const DATAS = DIAS.map((d) => d.data);
const TRILHA = 35;
const KARAOKE = 36;
const CHA = 43;
const PEBOLIM = 60;

const noSabado = (inicio: string, fim: string) => ({
  inicio: `${SABADO} ${inicio}:00`,
  fim: `${SABADO} ${fim}:00`,
});
const com = (...lado: MomentoGravado[]) => [...retiro(), ...lado];
const ANDOU = { id: PEBOLIM, nome: "Pebolim", com: "Karaokê", ...noSabado("19:00", "19:40") };

function valido<T extends { ok: boolean }>(plano: T): Extract<T, { ok: true }> {
  if (!plano.ok) throw new Error(JSON.stringify(plano));
  return plano as Extract<T, { ok: true }>;
}

// A segunda tela da janela diz quem recebe as fotos, e quem já está do lado pode ser um deles.
test("a marca do momento novo muda se outra pessoa troca quem recebe as fotos", () => {
  const novo = { nome: "Truco", dia: SABADO, horaInicio: "18:55", horaFim: "19:05" };
  const marca = (recebe_fotos: 0 | 1) =>
    assinaturaDaInsercao(valido(insercaoNoDia(com({ ...pebolim(), recebe_fotos }), DATAS, novo)));
  expect(marca(1)).not.toBe(marca(0));
});

describe("edicaoNoDia", () => {
  const atrasar = { id: TRILHA, nome: "Trilha curta", horaInicio: "17:50", horaFim: "18:45" };

  test("da fila: a conta de corrente.ts, mais quem anda junto", () => {
    const { junto, ...daFila } = valido(edicaoNoDia(com(pebolim()), atrasar));
    expect(daFila).toEqual(planejarEdicao(filaDe(retiro()), atrasar));
    expect(junto).toEqual([ANDOU]);
  });

  test("preso ao próprio momento editado: anda com esse começo, e o nome é o digitado", () => {
    const semTrilha = com(pebolim()).filter((m) => m.id !== TRILHA);
    const edicao = { id: KARAOKE, nome: "Piada", horaInicio: "18:45", horaFim: "19:15" };
    expect(valido(edicaoNoDia(semTrilha, edicao)).junto).toEqual([{ ...ANDOU, com: "Piada" }]);
  });

  test("do lado em outro dia, antes do primeiro desse dia: não anda com o fim do sábado", () => {
    const cedo = doLado(PEBOLIM, "Pebolim", DOMINGO, "07:50", "08:10");
    const atrasar = { id: CHA, nome: "Chá da madrugada", horaInicio: "00:10", horaFim: "00:45" };
    expect(valido(edicaoNoDia(com(cedo), atrasar)).junto).toEqual([]);
  });

  test("a hora de quem está do lado muda: ninguém da fila anda", () => {
    const edicao = { id: PEBOLIM, nome: "Pebolim", horaInicio: "19:00", horaFim: "19:40" };
    expect(edicaoNoDia(com(pebolim()), edicao)).toEqual({
      ok: true,
      ...noSabado("19:00", "19:40"),
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
      junto: [],
    });
  });

  test("a hora de quem está do lado passa da meia-noite: a data é a mais perto", () => {
    const tarde = { ...pebolim(), ...noSabado("23:30", "23:50") };
    const edicao = { id: PEBOLIM, nome: "Pebolim", horaInicio: "00:10", horaFim: "00:30" };
    expect(edicaoNoDia(com(tarde), edicao)).toMatchObject({
      inicio: "2099-05-10 00:10:00",
      fim: "2099-05-10 00:30:00",
    });
  });

  test("a hora de quem está do lado não vale: a recusa de sempre, com o nome que está no banco", () => {
    const edicao = { id: PEBOLIM, nome: "Truco", horaInicio: "19:00", horaFim: "19:00" };
    expect(edicaoNoDia(com(pebolim()), edicao)).toEqual({
      ok: false,
      tipo: "janela",
      erro: "Nada foi salvo. Pebolim está com início e fim iguais, 19:00.",
    });
  });

  test("Pebolim, levado junto, sairia das travas: a ação inteira é recusada, e a recusa diz Pebolim", () => {
    // 13 h 30 min cabem no dia, mas não virando a meia-noite
    const comprido = { ...pebolim(), ...noSabado("10:00", "23:30") };
    const edicao = { id: 24, nome: "Violão na varanda", horaInicio: "10:20", horaFim: "11:10" };
    const semOAnterior = com(comprido).filter((m) => m.id !== 23);
    expect(edicaoNoDia(semOAnterior, edicao)).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Pebolim ficaria com 13 h 30 min, das 10:40 às 00:10 do dia seguinte.",
    });
  });

  test("momento que não existe mais: a recusa de sempre", () => {
    expect(edicaoNoDia(retiro(), { ...atrasar, id: 999 })).toMatchObject({
      ok: false,
      tipo: "momento-sumiu",
    });
  });
});

describe("insercaoNoDia", () => {
  const novo = { dia: SABADO, nome: "Truco", horaInicio: "18:00", horaFim: "18:45" };

  test("no horário de alguém da fila: a conta de corrente.ts, mais quem andaria junto", () => {
    const deDomingo = doLado(62, "Dama", DATAS[3], "10:00", "10:30");
    const { junto, conferidos, ...daFila } = valido(
      insercaoNoDia(com(pebolim(), deDomingo), DATAS, novo),
    );
    expect(daFila).toEqual(planejarInsercao(filaDe(retiro()), DATAS, novo));
    // Truco passa 10 min do começo de Karaokê
    expect(junto).toEqual([ANDOU]);
    // a janela confere todos os que estão do lado neste dia
    expect(conferidos).toEqual([pebolim()]);
  });

  test("só no horário de quem está do lado: entra na fila, sem pergunta", () => {
    const sozinho = { ...pebolim(), ...noSabado("16:05", "16:30") };
    const plano = insercaoNoDia(com(sozinho), DATAS, {
      ...novo,
      horaInicio: "16:10",
      horaFim: "16:20",
    });
    expect(plano).toMatchObject({ ok: true, choque: false, mudancas: [], junto: [] });
  });

  test("igual a um que já está do lado: recusa antes de perguntar", () => {
    const igual = { dia: SABADO, nome: "Pebolim", horaInicio: "18:50", horaFim: "19:30" };
    expect(insercaoNoDia(com(pebolim()), DATAS, igual)).toEqual({
      ok: false,
      tipo: "repetido",
      erro: "Nada foi salvo. Pebolim já está no cronograma, das 18:50 às 19:30.",
    });
    // com outro nome, outro começo ou outro fim, é outro momento
    for (const muda of [{ nome: "Dama" }, { horaInicio: "18:55" }, { horaFim: "19:25" }]) {
      expect(insercaoNoDia(com(pebolim()), DATAS, { ...igual, ...muda }).ok).toBe(true);
    }
  });

  test("igual a um que está do lado em outro dia, ou a um da fila: segue como hoje", () => {
    const igual = { dia: SABADO, nome: "Pebolim", horaInicio: "18:50", horaFim: "19:30" };
    const deOutroDia = { ...pebolim(), dia: DATAS[1] };
    expect(insercaoNoDia(com(deOutroDia), DATAS, igual).ok).toBe(true);
    const karaoke = { ...igual, nome: "Karaokê", horaInicio: "18:35", horaFim: "19:15" };
    expect(insercaoNoDia(retiro(), DATAS, karaoke)).toMatchObject({ ok: true, choque: true });
  });
});

describe("exclusaoNoDia", () => {
  test("da fila: a conta de corrente.ts, mais quem anda junto", () => {
    const plano = valido(exclusaoNoDia(com(pebolim()), TRILHA));
    const { junto, viramFila, continuam, conferidos, ...daFila } = plano;
    expect(daFila).toEqual(planejarExclusao(filaDe(retiro()), TRILHA));
    expect(junto).toEqual([{ ...ANDOU, ...noSabado("18:05", "18:45") }]);
    expect(viramFila).toEqual([]);
    expect(continuam).toBeNull();
    expect(conferidos).toEqual([pebolim()]);
  });

  test("Karaokê sai: Pebolim fica na hora em que está", () => {
    expect(valido(exclusaoNoDia(com(pebolim()), KARAOKE)).junto).toEqual([]);
  });

  test("de quem está do lado: ninguém anda, e a janela confere também com quem ele acontece", () => {
    const plano = valido(exclusaoNoDia(com(pebolim()), PEBOLIM));
    const { continuam, conferidos, ...resto } = plano;
    expect(resto).toEqual({
      ok: true,
      alvo: { nome: "Pebolim", ...noSabado("18:50", "19:30") },
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
      junto: [],
      viramFila: [],
    });
    expect(continuam?.map((m) => m.nome)).toEqual(["Karaokê", "Fantoches"]);
    expect(conferidos?.map((m) => m.nome)).toEqual(["Pebolim", "Karaokê", "Fantoches"]);
  });

  test("o último da fila sai, e sobra gente do lado: diz quem vira fila", () => {
    const so = retiro().filter((m) => m.dia !== SABADO || m.id === KARAOKE);
    const truco = doLado(61, "Truco", SABADO, "19:00", "19:20");
    expect(valido(exclusaoNoDia([...so, pebolim(), truco], KARAOKE))).toMatchObject({
      junto: [],
      viramFila: [PEBOLIM],
      continuam: [{ nome: "Pebolim" }, { nome: "Truco" }],
    });
  });

  test("momento que não existe mais: a recusa de sempre", () => {
    expect(exclusaoNoDia(retiro(), 999)).toMatchObject({ ok: false, tipo: "momento-sumiu" });
  });
});

describe("ordemNoDia", () => {
  test("a conta de corrente.ts, mais quem anda junto", () => {
    const ordem = { id: KARAOKE, depoisDe: 34 };
    const { junto, ...daFila } = valido(ordemNoDia(com(pebolim()), ordem));
    expect(daFila).toEqual(planejarOrdem(filaDe(retiro()), ordem));
    expect(junto).toEqual([{ ...ANDOU, ...noSabado("18:05", "18:45") }]);
  });

  test("quem está do lado não troca de lugar", () => {
    expect(ordemNoDia(com(pebolim()), { id: PEBOLIM, depoisDe: CHA })).toMatchObject({
      ok: false,
      tipo: "momento-sumiu",
    });
  });
});

describe("textosDaExclusao: o que a janela de excluir diz (caso 8, decisão 23)", () => {
  const janela = (momentos: MomentoGravado[], id: number) =>
    textosDaExclusao(valido(exclusaoNoDia(momentos, id)));
  const das = (inicio: string, fim: string) => ({ ...pebolim(), ...noSabado(inicio, fim) });

  test("alguém da fila, sem ninguém do lado: a janela de hoje", () => {
    expect(janela(retiro(), TRILHA)).toEqual({
      titulo: "Excluir Trilha curta (17:50 a 18:35)?",
      linhas: ["Os 8 momentos seguintes voltam 45 min. Karaokê passa a começar 17:50."],
    });
  });

  test("alguém da fila, com Pebolim preso ao seguinte: depois da frase de hoje, quem anda junto", () => {
    expect(janela(com(pebolim()), TRILHA).linhas).toEqual([
      "Os 8 momentos seguintes voltam 45 min. Karaokê passa a começar 17:50.",
      "Pebolim vai para 18:05, junto com Karaokê.",
    ]);
  });

  test("quem está do lado de dois: os dois continuam", () => {
    expect(janela(com(pebolim()), PEBOLIM)).toEqual({
      titulo: "Excluir Pebolim (18:50 a 19:30)?",
      linhas: ["Karaokê e Fantoches continuam nos horários deles."],
    });
  });

  test("quem está do lado de um: a hora de quem continua", () => {
    expect(janela(com(das("18:50", "19:15")), PEBOLIM).linhas).toEqual([
      "Karaokê continua de 18:35 a 19:15.",
    ]);
  });

  test("quem não cruza com ninguém", () => {
    expect(janela(com(das("16:05", "16:30")), PEBOLIM).linhas).toEqual([
      "Nenhum outro momento muda de horário.",
    ]);
  });

  test("o último da fila, com gente do lado: diz só quem continua", () => {
    const so = retiro().filter((m) => m.dia !== SABADO || m.id === KARAOKE);
    const truco = doLado(61, "Truco", SABADO, "19:00", "19:20");
    expect(janela([...so, truco], KARAOKE)).toEqual({
      titulo: "Excluir Karaokê (18:35 a 19:15)?",
      linhas: ["Truco continua de 19:00 a 19:20."],
    });
    expect(janela([...so, truco, pebolim()], KARAOKE).linhas).toEqual([
      "Pebolim e Truco continuam nos horários deles.",
    ]);
    expect(janela(so, KARAOKE).linhas).toEqual([
      "É o último momento do dia: nenhum outro muda de horário.",
    ]);
  });
});

describe("textosDoChoque: a janela do momento novo no horário de outro (decisão 20)", () => {
  const pergunta = (
    lado: MomentoGravado[],
    [horaInicio, horaFim]: [string, string],
    nome = "Pebolim",
  ) => {
    const momentos = com(...lado);
    const novo = { dia: SABADO, nome, horaInicio, horaFim };
    const { previa, junto } = valido(insercaoNoDia(momentos, DATAS, novo));
    return textosDoChoque(previa!, junto, momentos, SABADO);
  };

  test("no horário de dois: as duas respostas, e a tela de quem recebe as fotos", () => {
    expect(pergunta([], ["18:50", "19:30"])).toEqual({
      titulo: "Pebolim (18:50 a 19:30) cai no horário de Karaokê e Fantoches.",
      aoMesmoTempo:
        "Karaokê e Fantoches continuam nos horários deles. Na próxima tela você escolhe quem recebe as fotos tiradas entre 18:50 e 19:30.",
      umDepoisDoOutro: [
        "Karaokê passa a terminar 18:50 e fica com 15 min.",
        "Fantoches vai para 19:30, e os 6 momentos seguintes andam 15 min.",
      ],
      fotos: {
        titulo: "Pebolim ao mesmo tempo que Karaokê e Fantoches",
        pergunta: "Quem recebe as fotos tiradas entre 18:50 e 19:30?",
        fila: [
          { nome: "Karaokê", horas: "18:35 a 19:15" },
          { nome: "Fantoches", horas: "19:15 a 19:50" },
        ],
        novo: { nome: "Pebolim", horas: "18:50 a 19:30" },
        seFila: "Pebolim só recebe foto pelo Organizar manualmente.",
        seNovo: "Nesse horário, Karaokê e Fantoches só recebem foto pelo Organizar manualmente.",
      },
    });
  });

  test("no horário de um: a hora de quem continua, e qual dos dois", () => {
    const { aoMesmoTempo, fotos } = pergunta([], ["18:50", "19:15"]);
    expect(aoMesmoTempo).toBe(
      "Karaokê continua de 18:35 a 19:15. Na próxima tela você escolhe qual dos dois recebe as fotos tiradas entre 18:50 e 19:15.",
    );
    expect(fotos.titulo).toBe("Pebolim ao mesmo tempo que Karaokê");
    expect(fotos.seNovo).toBe(
      "Nesse horário, Karaokê só recebe foto pelo Organizar manualmente.",
    );
  });

  test("passa do fim do último que cruza: a hora das fotos para ali", () => {
    const { aoMesmoTempo, fotos } = pergunta([], ["15:50", "16:20"]);
    expect(aoMesmoTempo).toMatch(/as fotos tiradas entre 15:50 e 16:05\.$/);
    expect(fotos.pergunta).toBe("Quem recebe as fotos tiradas entre 15:50 e 16:05?");
    expect(fotos.novo.horas).toBe("15:50 a 16:20");
  });

  test("com Pebolim já recebendo ali: o cartão da esquerda é o dele, e não o de Karaokê", () => {
    const { aoMesmoTempo, fotos } = pergunta([pebolim(1)], ["18:55", "19:05"], "Truco");
    expect(aoMesmoTempo).toBe(
      "Karaokê continua de 18:35 a 19:15. Na próxima tela você escolhe quem recebe as fotos tiradas entre 18:55 e 19:05.",
    );
    expect(fotos).toMatchObject({
      titulo: "Truco ao mesmo tempo que Karaokê",
      fila: [{ nome: "Pebolim", horas: "18:50 a 19:30" }],
      seNovo: "Nesse horário, Pebolim só recebe foto pelo Organizar manualmente.",
    });
    // Pebolim não recebe: volta a ser a fila
    expect(pergunta([pebolim(0)], ["18:55", "19:05"], "Truco").fotos.fila).toEqual([
      { nome: "Karaokê", horas: "18:35 a 19:15" },
    ]);
  });

  test("o pedaço que outro leva de qualquer jeito: as duas respostas dizem", () => {
    const truco = doLado(61, "Truco", SABADO, "18:55", "19:05", 1);
    const frase = "As fotos tiradas entre 18:55 e 19:05 vão para Truco.";
    const { fotos } = pergunta([truco], ["18:50", "19:30"]);
    expect(fotos.fila.map((m) => m.nome)).toEqual(["Karaokê", "Fantoches"]);
    expect(fotos.seFila).toBe(`Pebolim só recebe foto pelo Organizar manualmente. ${frase}`);
    expect(fotos.seNovo).toBe(
      `Nesse horário, Karaokê e Fantoches só recebem foto pelo Organizar manualmente. ${frase}`,
    );
  });

  test("se outro leva o horário inteiro, o novo não recebe nem escolhido", () => {
    const { fotos } = pergunta([pebolim(1)], ["18:50", "19:30"], "Truco");
    expect(fotos.fila.map((m) => m.nome)).toEqual(["Pebolim"]);
    expect(fotos.seNovo).toBe("As fotos tiradas entre 18:50 e 19:30 vão para Pebolim.");
  });

  // Cabo de guerra vai até 16:05, e o novo, até 16:20. O pedaço que sobra não entra nesta conta: o
  // cartão da esquerda ficaria sem ninguém
  test("se outro leva tudo o que o novo divide com a fila, a janela fala só desse horário", () => {
    const truco = doLado(61, "Truco", SABADO, "15:45", "16:05", 1);
    const { fotos } = pergunta([truco], ["15:45", "16:20"]);
    expect(fotos).toMatchObject({
      pergunta: "Quem recebe as fotos tiradas entre 15:45 e 16:05?",
      fila: [{ nome: "Truco", horas: "15:45 a 16:05" }],
      novo: { nome: "Pebolim", horas: "15:45 a 16:20" },
      seNovo: "As fotos tiradas entre 15:45 e 16:05 vão para Truco.",
    });
  });

  test("um depois do outro, com Pebolim do lado: quem anda junto, depois das frases de hoje", () => {
    expect(pergunta([pebolim()], ["18:00", "18:45"], "Truco").umDepoisDoOutro).toEqual([
      "Trilha curta passa a terminar 18:00 e fica com 10 min.",
      "Karaokê vai para 18:45, e os 7 momentos seguintes andam 10 min.",
      "Pebolim vai para 19:00, junto com Karaokê.",
    ]);
  });
});

describe("efeitoNoDia: a frase do pé enquanto a pessoa digita", () => {
  const efeito = (
    momentos: MomentoGravado[],
    id: number,
    [horaInicio, horaFim]: [string, string],
  ) => {
    const { nome } = momentos.find((m) => m.id === id)!;
    const plano = valido(edicaoNoDia(momentos, { id, nome, horaInicio, horaFim }));
    return efeitoNoDia(momentos, plano);
  };

  test("a fila anda: a frase de hoje e quem vai junto", () => {
    expect(efeito(com(pebolim()), TRILHA, ["17:50", "18:45"])).toBe(
      "Karaokê vai para 18:45, e os 7 momentos seguintes andam 10 min. Pebolim vai para 19:00, junto com Karaokê.",
    );
  });

  test("de um a cinco do lado que andam", () => {
    const lado = [
      pebolim(),
      doLado(61, "Truco", SABADO, "19:20", "19:40"),
      doLado(62, "Dama", SABADO, "20:00", "20:20"),
      doLado(63, "Ciranda", SABADO, "21:00", "21:20"),
      doLado(64, "Seresta", SABADO, "22:00", "22:20"),
    ];
    const fim = (quantos: number) =>
      efeito(com(...lado.slice(0, quantos)), TRILHA, ["17:50", "18:45"])?.split("10 min. ")[1];
    expect([1, 2, 3, 4, 5].map(fim)).toEqual([
      "Pebolim vai para 19:00, junto com Karaokê.",
      "Pebolim vai para 19:00, junto com Karaokê. Truco vai para 19:30, junto com Fantoches.",
      "Pebolim, Truco e Dama andam junto.",
      "Pebolim, Truco e mais 2 andam junto.",
      "Pebolim, Truco e mais 3 andam junto.",
    ]);
  });

  test("só quem está do lado anda: só essa frase", () => {
    const semTrilha = com(pebolim()).filter((m) => m.id !== TRILHA);
    expect(efeito(semTrilha, KARAOKE, ["18:40", "19:15"])).toBe(
      "Pebolim vai para 18:55, junto com Karaokê.",
    );
  });

  test("muda a hora de quem está do lado: ninguém mais anda, e não há frase", () => {
    expect(efeito(com(pebolim()), PEBOLIM, ["19:00", "19:40"])).toBeNull();
  });
});
