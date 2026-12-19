import { describe, expect, test } from "vitest";
import {
  calcularAvisos,
  listarDiasLogicos,
  minutosEntre,
  momentosForaDosDias,
  somarMilissegundos,
  somarMinutos,
} from "./cronograma";

// Dados 100% sintéticos (datas 2099) — regra de privacidade do CLAUDE.md.

describe("listarDiasLogicos — datas explícitas, nenhuma inferência de intervalo", () => {
  test("com data_pre: pré + os três dias, na ordem dos campos", () => {
    const retiro = {
      data_pre: "2099-09-19",
      data_dia1: "2099-09-25",
      data_dia2: "2099-09-26",
      data_dia3: "2099-09-27",
    };
    expect(listarDiasLogicos(retiro)).toEqual([
      "2099-09-19",
      "2099-09-25",
      "2099-09-26",
      "2099-09-27",
    ]);
  });

  test("sem data_pre: só os três dias", () => {
    const retiro = {
      data_pre: null,
      data_dia1: "2099-09-25",
      data_dia2: "2099-09-26",
      data_dia3: "2099-09-27",
    };
    expect(listarDiasLogicos(retiro)).toEqual([
      "2099-09-25",
      "2099-09-26",
      "2099-09-27",
    ]);
  });

  test("datas não consecutivas são listadas como estão — nada é expandido nem preenchido", () => {
    const retiro = {
      data_pre: null,
      data_dia1: "2099-09-25",
      data_dia2: "2099-09-27",
      data_dia3: "2099-09-30",
    };
    expect(listarDiasLogicos(retiro)).toEqual([
      "2099-09-25",
      "2099-09-27",
      "2099-09-30",
    ]);
  });
});

describe("momentosForaDosDias — datas do retiro editadas com cronograma existente", () => {
  test("momento cujo dia lógico saiu do conjunto de dias é apontado (avisar, não bloquear)", () => {
    const momentos = [
      { id: 1, nome: "Momento A", dia: "2099-09-19" },
      { id: 2, nome: "Momento B", dia: "2099-09-25" },
    ];
    // retiro editado: pré removido => 2099-09-19 não é mais dia lógico
    const dias = ["2099-09-25", "2099-09-26", "2099-09-27"];
    expect(momentosForaDosDias(momentos, dias)).toEqual([
      { id: 1, nome: "Momento A", dia: "2099-09-19" },
    ]);
  });

  test("todos dentro => lista vazia", () => {
    const momentos = [{ id: 2, nome: "Momento B", dia: "2099-09-25" }];
    const dias = ["2099-09-25", "2099-09-26"];
    expect(momentosForaDosDias(momentos, dias)).toEqual([]);
  });
});

describe("contas com datetime: hora de parede, sem fuso", () => {
  test("minutosEntre: 10:40 a 11:30 do mesmo dia são 50 minutos", () => {
    expect(minutosEntre("2099-01-01 10:40:00", "2099-01-01 11:30:00")).toBe(50);
  });

  test("minutosEntre: 23:30 a 00:30 do dia seguinte são 60 minutos", () => {
    expect(minutosEntre("2099-01-01 23:30:00", "2099-01-02 00:30:00")).toBe(60);
  });

  test("minutosEntre: do fim para o início dá negativo", () => {
    expect(minutosEntre("2099-01-01 11:30:00", "2099-01-01 10:40:00")).toBe(-50);
  });

  test("somarMinutos: 23:50 mais 20 minutos vira 00:10 do dia seguinte", () => {
    expect(somarMinutos("2099-01-01 23:50:00", 20)).toBe("2099-01-02 00:10:00");
  });

  test("somarMinutos: 00:10 menos 20 minutos volta para 23:50 do dia anterior", () => {
    expect(somarMinutos("2099-01-02 00:10:00", -20)).toBe("2099-01-01 23:50:00");
  });

  test("somarMilissegundos: 11:00:30 mais 9 min 30 s vira 11:10:00, sem perder segundo", () => {
    expect(somarMilissegundos("2099-01-01 11:00:30", 570000)).toBe("2099-01-01 11:10:00");
  });

  test("somarMilissegundos: 1 s a menos volta exatamente 1 s", () => {
    expect(somarMilissegundos("2099-01-01 00:00:00", -1000)).toBe("2098-12-31 23:59:59");
  });
});

describe("calcularAvisos: buraco e sobreposição entre vizinhos, com as horas", () => {
  const j = (id: number, nome: string, inicio: string, fim: string) => ({
    id,
    nome,
    inicio: `2099-01-01 ${inicio}:00`,
    fim: `2099-01-01 ${fim}:00`,
  });

  test("momentos colados não geram aviso", () => {
    expect(
      calcularAvisos([j(1, "Momento A", "09:00", "10:00"), j(2, "Momento B", "10:00", "11:00")]),
    ).toEqual([]);
  });

  test("buraco: devolve os dois nomes e o intervalo sem momento", () => {
    expect(
      calcularAvisos([j(1, "Momento B", "10:00", "10:30"), j(2, "Momento C", "10:40", "11:00")]),
    ).toEqual([
      {
        tipo: "buraco",
        entre: ["Momento B", "Momento C"],
        de: "2099-01-01 10:30:00",
        ate: "2099-01-01 10:40:00",
      },
    ]);
  });

  test("sobreposição: devolve os dois nomes e o trecho em que se cruzam", () => {
    expect(
      calcularAvisos([j(1, "Momento B", "10:00", "10:40"), j(2, "Momento C", "10:30", "11:00")]),
    ).toEqual([
      {
        tipo: "sobreposicao",
        entre: ["Momento B", "Momento C"],
        de: "2099-01-01 10:30:00",
        ate: "2099-01-01 10:40:00",
      },
    ]);
  });

  test("sobreposição com o segundo inteiro dentro do primeiro: o trecho termina no fim do segundo", () => {
    expect(
      calcularAvisos([j(1, "Momento A", "09:00", "12:00"), j(2, "Momento B", "10:00", "11:00")]),
    ).toMatchObject([{ tipo: "sobreposicao", de: "2099-01-01 10:00:00", ate: "2099-01-01 11:00:00" }]);
  });

  test("intervalo entre dois vizinhos coberto por um momento anterior, mais longo: não é buraco", () => {
    const avisos = calcularAvisos([
      j(1, "Momento A", "09:00", "12:00"),
      j(2, "Momento B", "10:00", "11:00"),
      j(3, "Momento C", "11:30", "13:00"),
    ]);
    expect(avisos.filter((x) => x.tipo === "buraco")).toEqual([]);
  });

  test("buraco depois de um momento longo que contém outro: vai do maior fim até o próximo", () => {
    const avisos = calcularAvisos([
      j(1, "Momento A", "09:00", "12:00"),
      j(2, "Momento B", "10:00", "11:00"),
      j(3, "Momento C", "12:30", "13:00"),
    ]);
    expect(avisos.filter((x) => x.tipo === "buraco")).toEqual([
      {
        tipo: "buraco",
        entre: ["Momento A", "Momento C"],
        de: "2099-01-01 12:00:00",
        ate: "2099-01-01 12:30:00",
      },
    ]);
  });

  test("a ordem de entrada não muda os avisos", () => {
    const b = j(1, "Momento B", "10:00", "10:30");
    const c = j(2, "Momento C", "10:40", "11:00");
    expect(calcularAvisos([c, b])).toEqual(calcularAvisos([b, c]));
  });
});
