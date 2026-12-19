import { describe, expect, test } from "vitest";
import { diasDoRetiro } from "./galeria";
import {
  agruparFotosAMao,
  conferirEscolha,
  lugarDoRegistro,
  resolverLugar,
} from "./lugar";

const RETIRO = {
  data_pre: "2099-09-19",
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
};
const dias = diasDoRetiro(RETIRO);
const diasSemPre = diasDoRetiro({ ...RETIRO, data_pre: null });

// Momentos sintéticos do retiro: um na sexta, dois no sábado.
const momentos = [
  { id: 1, dia: "2099-09-25", inicio: "2099-09-25 20:00:00", fim: "2099-09-25 22:00:00" },
  { id: 2, dia: "2099-09-26", inicio: "2099-09-26 09:00:00", fim: "2099-09-26 10:00:00" },
  { id: 3, dia: "2099-09-26", inicio: "2099-09-26 10:00:00", fim: "2099-09-26 12:00:00" },
];
const eventos = [{ id: 50, data: "2099-08-23", horario: null }];

describe("conferirEscolha: o servidor confere a escolha e tira o dia do momento", () => {
  test("sem escolha, o arquivo segue o motor", () => {
    expect(conferirEscolha(null, momentos, dias)).toEqual({ ok: true, lugar: null });
    expect(conferirEscolha(undefined, momentos, dias)).toEqual({ ok: true, lugar: null });
  });

  test("escolha de um momento leva o dia daquele momento, como posição", () => {
    expect(conferirEscolha({ momentoId: 3 }, momentos, dias)).toEqual({
      ok: true,
      lugar: { momentoId: 3, dia: "dia-2" },
    });
  });

  test("escolha só de um dia fica sem momento", () => {
    expect(conferirEscolha({ dia: "pre" }, momentos, dias)).toEqual({
      ok: true,
      lugar: { momentoId: null, dia: "pre" },
    });
  });

  test("momento de outro retiro, ou que não existe, é recusado", () => {
    // a lista só traz os momentos deste retiro: o de outro não está nela
    expect(conferirEscolha({ momentoId: 99 }, momentos, dias)).toEqual({
      ok: false,
      recusa: "momento-sumiu",
    });
  });

  test("pré-retiro em edição sem pré é recusado", () => {
    expect(conferirEscolha({ dia: "pre" }, momentos, diasSemPre)).toEqual({
      ok: false,
      recusa: "sem-pre",
    });
  });

  test("dia fora das quatro posições é recusado", () => {
    for (const dia of ["dia-4", "2099-09-26", "", 2, null]) {
      expect(conferirEscolha({ dia }, momentos, dias)).toEqual({
        ok: false,
        recusa: "escolha-invalida",
      });
    }
  });

  test("momento e dia juntos são recusados: o dia sai do momento, nunca do navegador", () => {
    expect(conferirEscolha({ momentoId: 3, dia: "dia-1" }, momentos, dias)).toEqual({
      ok: false,
      recusa: "escolha-invalida",
    });
  });

  test("momento com o dia fora das datas do retiro é recusado", () => {
    const fora = [{ id: 7, dia: "2099-10-03", inicio: "2099-10-03 09:00:00", fim: "2099-10-03 10:00:00" }];
    expect(conferirEscolha({ momentoId: 7 }, fora, dias)).toEqual({
      ok: false,
      recusa: "momento-fora",
    });
  });

  test("escolha que não é objeto, ou com id que não é inteiro positivo, é recusada", () => {
    for (const bruto of ["3", 3, [], {}, { momentoId: "3" }, { momentoId: 0 }, { momentoId: 1.5 }]) {
      expect(conferirEscolha(bruto, momentos, dias)).toEqual({
        ok: false,
        recusa: "escolha-invalida",
      });
    }
  });
});

describe("resolverLugar: escolha à mão ou motor", () => {
  test("sem escolha, o lugar vem do motor e não é à mão", () => {
    expect(resolverLugar(null, "2099-09-26 09:30:00", momentos, eventos)).toEqual({
      momentoId: 2,
      eventoId: null,
      manual: 0,
      diaManual: null,
      momentoSumiu: false,
    });
  });

  test("sem escolha e com data de evento de Preparação, vai para o evento", () => {
    expect(resolverLugar(null, "2099-08-23 15:00:00", momentos, eventos)).toEqual({
      momentoId: null,
      eventoId: 50,
      manual: 0,
      diaManual: null,
      momentoSumiu: false,
    });
  });

  test("vídeo sem escolha (sem data) fica em Geral", () => {
    expect(resolverLugar(null, null, momentos, eventos)).toEqual({
      momentoId: null,
      eventoId: null,
      manual: 0,
      diaManual: null,
      momentoSumiu: false,
    });
  });

  test("momento escolhido vale mesmo com a data caindo em outro momento", () => {
    expect(
      resolverLugar({ momentoId: 3, dia: "dia-2" }, "2099-09-25 21:00:00", momentos, eventos),
    ).toEqual({
      momentoId: 3,
      eventoId: null,
      manual: 1,
      diaManual: "dia-2",
      momentoSumiu: false,
    });
  });

  test("foto sem data colocada à mão num momento fica nele", () => {
    expect(resolverLugar({ momentoId: 1, dia: "dia-1" }, null, momentos, eventos)).toEqual({
      momentoId: 1,
      eventoId: null,
      manual: 1,
      diaManual: "dia-1",
      momentoSumiu: false,
    });
  });

  test("só o dia: sem momento e sem evento, mesmo com a data caindo num momento ou num evento", () => {
    const soDia = { momentoId: null, dia: "dia-3" as const };
    for (const data of ["2099-09-26 09:30:00", "2099-08-23 15:00:00"]) {
      expect(resolverLugar(soDia, data, momentos, eventos)).toEqual({
        momentoId: null,
        eventoId: null,
        manual: 1,
        diaManual: "dia-3",
        momentoSumiu: false,
      });
    }
  });

  test("momento que sumiu entre a assinatura e o gravar: a foto fica no dia dele, à mão", () => {
    const semOTres = momentos.filter((m) => m.id !== 3);
    expect(
      resolverLugar({ momentoId: 3, dia: "dia-2" }, "2099-09-26 11:00:00", semOTres, eventos),
    ).toEqual({
      momentoId: null,
      eventoId: null,
      manual: 1,
      diaManual: "dia-2",
      momentoSumiu: true,
    });
  });
});

describe("lugarDoRegistro: o lugar que ficou gravado, lido de volta do banco", () => {
  test("foto do motor num momento", () => {
    expect(
      lugarDoRegistro({ momento_id: 2, evento_id: null, manual: 0, dia_manual: null }, null),
    ).toEqual({ momentoId: 2, eventoId: null, manual: 0, diaManual: null, momentoSumiu: false });
  });

  test("foto do motor num evento de Preparação", () => {
    expect(
      lugarDoRegistro({ momento_id: null, evento_id: 50, manual: 0, dia_manual: null }, null),
    ).toEqual({ momentoId: null, eventoId: 50, manual: 0, diaManual: null, momentoSumiu: false });
  });

  test("foto à mão num momento", () => {
    expect(
      lugarDoRegistro(
        { momento_id: 3, evento_id: null, manual: 1, dia_manual: "dia-2" },
        { momentoId: 3, dia: "dia-2" },
      ),
    ).toEqual({ momentoId: 3, eventoId: null, manual: 1, diaManual: "dia-2", momentoSumiu: false });
  });

  test("foto à mão só no dia: nenhum momento saiu do cronograma", () => {
    expect(
      lugarDoRegistro(
        { momento_id: null, evento_id: null, manual: 1, dia_manual: "pre" },
        { momentoId: null, dia: "pre" },
      ),
    ).toEqual({ momentoId: null, eventoId: null, manual: 1, diaManual: "pre", momentoSumiu: false });
  });

  test("o momento escolhido saiu do cronograma: a foto ficou no dia, e o registro diz isso", () => {
    expect(
      lugarDoRegistro(
        { momento_id: null, evento_id: null, manual: 1, dia_manual: "dia-2" },
        { momentoId: 3, dia: "dia-2" },
      ),
    ).toEqual({ momentoId: null, eventoId: null, manual: 1, diaManual: "dia-2", momentoSumiu: true });
  });
});

describe("agruparFotosAMao: o que a confirmação de exclusão do construtor conta", () => {
  test("fotos e vídeos à mão por momento, com o rótulo do dia para onde vão", () => {
    const linhas = [
      { momento_id: 3, tipo: "foto" as const, dia_manual: "dia-2", n: 5 },
      { momento_id: 3, tipo: "video" as const, dia_manual: "dia-2", n: 2 },
      { momento_id: 8, tipo: "video" as const, dia_manual: "pre", n: 1 },
    ];
    expect(agruparFotosAMao(linhas)).toEqual({
      3: { fotos: 5, videos: 2, dias: ["Dia 2"] },
      8: { fotos: 0, videos: 1, dias: ["Pré-retiro"] },
    });
  });

  test("fotos à mão no mesmo momento com dias diferentes: todos os dias, na ordem do retiro", () => {
    // datas do retiro mudaram entre um envio e outro: o mesmo momento ficou
    // com foto guardada no Dia 2 e foto guardada no Dia 3
    const linhas = [
      { momento_id: 3, tipo: "foto" as const, dia_manual: "dia-3", n: 1 },
      { momento_id: 3, tipo: "foto" as const, dia_manual: "dia-2", n: 4 },
      { momento_id: 3, tipo: "video" as const, dia_manual: "dia-2", n: 1 },
    ];
    expect(agruparFotosAMao(linhas)).toEqual({
      3: { fotos: 5, videos: 1, dias: ["Dia 2", "Dia 3"] },
    });
  });

  test("sem foto à mão, nenhum momento aparece", () => {
    expect(agruparFotosAMao([])).toEqual({});
  });
});
