import { describe, expect, test } from "vitest";
import {
  agruparPorTurno,
  noRecorte,
  recorteDoTurno,
  turnoDoMomento,
  turnosDoDia,
  type Turno,
} from "./turnos";

// Datas sintéticas (2099). Dia 2 lógico = 2099-09-26; o dia de calendário
// seguinte é 2099-09-27.
const DIA2 = "2099-09-26";
const DIA1 = "2099-09-25";
const PRE = "2099-09-19";
const DIA3 = "2099-09-27";

describe("turnoDoMomento: cortes 12:00 e 18:00 pela hora de início", () => {
  const casos: [string, Turno][] = [
    [`${DIA2} 00:00:00`, "manha"],
    [`${DIA2} 11:59:00`, "manha"],
    [`${DIA2} 12:00:00`, "tarde"],
    [`${DIA2} 17:59:00`, "tarde"],
    [`${DIA2} 18:00:00`, "noite"],
  ];
  for (const [inicio, turno] of casos) {
    test(`dia 2 começando ${inicio.slice(11, 16)} é ${turno}`, () => {
      expect(turnoDoMomento("dia-2", DIA2, inicio)).toBe(turno);
    });
  }

  test("dado um momento do dia 2 que começa 00:30 do dia seguinte, então é Noite do dia 2", () => {
    expect(turnoDoMomento("dia-2", DIA2, "2099-09-27 00:30:00")).toBe("noite");
  });

  test("dado um momento do dia 2 que começa 14:00 do dia seguinte, então é Noite", () => {
    expect(turnoDoMomento("dia-2", DIA2, "2099-09-27 14:00:00")).toBe("noite");
  });

  test("dado um momento com início anterior à data do dia lógico, então é Manhã", () => {
    expect(turnoDoMomento("dia-2", DIA2, "2099-09-25 20:00:00")).toBe("manha");
  });
});

describe("dia 1 é todo Noite; pré-retiro e dia 3 seguem os três turnos", () => {
  for (const inicio of [
    `${DIA1} 10:00:00`,
    `${DIA1} 17:00:00`,
    `${DIA1} 18:00:00`,
    "2099-09-26 00:30:00",
  ]) {
    test(`dia 1 começando ${inicio} é Noite`, () => {
      expect(turnoDoMomento("dia-1", DIA1, inicio)).toBe("noite");
    });
  }

  test("dado um momento do pré-retiro que começa 09:00, então é Manhã; 14:00, Tarde; 19:00, Noite", () => {
    expect(turnoDoMomento("pre", PRE, `${PRE} 09:00:00`)).toBe("manha");
    expect(turnoDoMomento("pre", PRE, `${PRE} 14:00:00`)).toBe("tarde");
    expect(turnoDoMomento("pre", PRE, `${PRE} 19:00:00`)).toBe("noite");
  });

  test("dado um momento do dia 3 que começa 09:00, então é Manhã", () => {
    expect(turnoDoMomento("dia-3", DIA3, `${DIA3} 09:00:00`)).toBe("manha");
  });
});

describe("turnosDoDia", () => {
  test("dado o dia 1, então o único turno possível é Noite", () => {
    expect(turnosDoDia("dia-1")).toEqual(["noite"]);
  });

  test("nos outros dias, os três, na ordem Manhã, Tarde, Noite", () => {
    for (const ordinal of ["pre", "dia-2", "dia-3"] as const) {
      expect(turnosDoDia(ordinal)).toEqual(["manha", "tarde", "noite"]);
    }
  });
});

describe("recorteDoTurno e turnoDoMomento saem da mesma fonte", () => {
  const bordas = (data: string, seguinte: string) => [
    "2000-01-01 00:00:00",
    `${data} 00:00:00`,
    `${data} 11:59:59`,
    `${data} 12:00:00`,
    `${data} 17:59:59`,
    `${data} 18:00:00`,
    `${data} 23:59:59`,
    `${seguinte} 00:00:00`,
    `${seguinte} 13:00:00`,
  ];
  const dias = [
    { ordinal: "dia-2" as const, data: DIA2, seguinte: "2099-09-27" },
    { ordinal: "pre" as const, data: PRE, seguinte: "2099-09-20" },
    { ordinal: "dia-1" as const, data: DIA1, seguinte: "2099-09-26" },
  ];
  for (const { ordinal, data, seguinte } of dias) {
    test(`${ordinal}: cada início cabe em exatamente um recorte, o do turnoDoMomento`, () => {
      for (const inicio of bordas(data, seguinte)) {
        const contem = turnosDoDia(ordinal).filter((t) =>
          noRecorte(inicio, recorteDoTurno(ordinal, data, t)!),
        );
        expect(contem, inicio).toEqual([turnoDoMomento(ordinal, data, inicio)]);
      }
    });
  }

  test("dado o dia 1, então manhã e tarde não têm recorte", () => {
    expect(recorteDoTurno("dia-1", DIA1, "manha")).toBeNull();
    expect(recorteDoTurno("dia-1", DIA1, "tarde")).toBeNull();
  });
});

describe("agruparPorTurno", () => {
  const m = (id: number, inicio: string, total: number) => ({
    id,
    nome: `Momento ${id}`,
    inicio,
    total,
  });

  test("dados momentos fora de ordem, então grupos Manhã, Tarde, Noite, momentos por início e total somado", () => {
    const grupos = agruparPorTurno("dia-2", DIA2, [
      m(3, `${DIA2} 20:00:00`, 4),
      m(1, `${DIA2} 10:00:00`, 2),
      m(4, "2099-09-27 00:30:00", 1),
      m(2, `${DIA2} 08:00:00`, 5),
      m(5, `${DIA2} 13:00:00`, 7),
    ]);
    expect(grupos.map((g) => g.turno)).toEqual(["manha", "tarde", "noite"]);
    expect(grupos.map((g) => g.rotulo)).toEqual(["Manhã", "Tarde", "Noite"]);
    expect(grupos[0].momentos.map((x) => x.id)).toEqual([2, 1]);
    expect(grupos[2].momentos.map((x) => x.id)).toEqual([3, 4]);
    expect(grupos.map((g) => g.total)).toEqual([7, 7, 5]);
  });

  test("dado um turno sem momento com foto, então ele não gera grupo", () => {
    const grupos = agruparPorTurno("dia-2", DIA2, [
      m(1, `${DIA2} 09:00:00`, 1),
      m(2, `${DIA2} 21:00:00`, 1),
    ]);
    expect(grupos.map((g) => g.turno)).toEqual(["manha", "noite"]);
  });

  test("dado um turno com 2 momentos num dia com 2 turnos, então tem link; com 1 momento, não", () => {
    const grupos = agruparPorTurno("dia-2", DIA2, [
      m(1, `${DIA2} 09:00:00`, 1),
      m(2, `${DIA2} 10:00:00`, 1),
      m(3, `${DIA2} 21:00:00`, 1),
    ]);
    expect(grupos.map((g) => g.comLink)).toEqual([true, false]);
  });

  test("dado um dia com um turno só (o dia 1 com 3 momentos), então o turno fica sem link", () => {
    const grupos = agruparPorTurno("dia-1", DIA1, [
      m(1, `${DIA1} 10:00:00`, 1),
      m(2, `${DIA1} 19:00:00`, 1),
      m(3, "2099-09-26 00:30:00", 1),
    ]);
    expect(grupos.map((g) => g.turno)).toEqual(["noite"]);
    expect(grupos[0].comLink).toBe(false);
  });
});
