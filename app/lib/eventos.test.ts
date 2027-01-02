import { describe, expect, test } from "vitest";
import {
  camposDoEvento,
  eventosEmDiasLogicos,
  lerCamposDoEvento,
  marcaDoEvento,
  normalizarHorario,
  oQueMudouNoEvento,
  perguntaDoEvento,
  validarHorarioNaData,
} from "./eventos";

// Dados 100% sintéticos (datas 2098/2099) — regra de privacidade do CLAUDE.md.

describe("normalizarHorario — input time HH:MM para o canônico HH:MM:SS", () => {
  test("HH:MM ganha os segundos", () => {
    expect(normalizarHorario("14:30")).toBe("14:30:00");
  });

  test("vazio vira null (horário é opcional)", () => {
    expect(normalizarHorario("")).toBeNull();
  });
});

describe("validarHorarioNaData — bloqueio: 2+ eventos na data exigem horários preenchidos e distintos", () => {
  test("sozinho na data, sem horário: válido", () => {
    expect(validarHorarioNaData(null, [])).toBeNull();
  });

  test("segundo evento sem horário na data: erro", () => {
    expect(validarHorarioNaData(null, [{ horario: "10:00:00" }])).toBe(
      "Com mais de um evento na mesma data, todos precisam de horário.",
    );
  });

  test("evento existente sem horário na data: erro (caso misto)", () => {
    expect(validarHorarioNaData("10:00:00", [{ horario: null }])).toBe(
      "Com mais de um evento na mesma data, todos precisam de horário.",
    );
  });

  test("horário duplicado na data: erro", () => {
    expect(validarHorarioNaData("10:00:00", [{ horario: "10:00:00" }])).toBe(
      "Já existe evento nesta data com este horário.",
    );
  });

  test("horários distintos na data: válido", () => {
    expect(
      validarHorarioNaData("11:00:00", [{ horario: "10:00:00" }]),
    ).toBeNull();
  });
});

describe("eventosEmDiasLogicos — aviso (não bloqueio) de colisão com o retiro", () => {
  const dias = ["2099-09-19", "2099-09-25", "2099-09-26", "2099-09-27"];

  test("evento em data de dia lógico aparece na lista de avisos", () => {
    const eventos = [
      { id: 1, data: "2099-08-23" },
      { id: 2, data: "2099-09-25" },
    ];
    expect(eventosEmDiasLogicos(eventos, dias)).toEqual([
      { id: 2, data: "2099-09-25" },
    ]);
  });

  test("evento fora dos dias lógicos não gera aviso", () => {
    expect(eventosEmDiasLogicos([{ id: 1, data: "2099-08-23" }], dias)).toEqual(
      [],
    );
  });
});

describe("o formulário do evento, com duas pessoas na página", () => {
  const EVENTO = { nome: "Evento Alfa", data: "2098-12-20", horario: "10:00:00" };

  test("dado o que a tela mostra, então ele volta do formulário igual", () => {
    const campos = camposDoEvento(EVENTO);
    expect(campos).toEqual({ nome: "Evento Alfa", data: "2098-12-20", horario: "10:00" });
    const form = new FormData();
    for (const [campo, valor] of Object.entries(campos)) form.append(`era_${campo}`, valor);
    expect(lerCamposDoEvento(form, "era_")).toEqual(campos);
    expect(camposDoEvento({ ...EVENTO, horario: null }).horario).toBe("");
  });

  test("dado o que a outra pessoa mudou, então diz o que ficou", () => {
    const agora = { nome: "Evento Beta", data: "2098-12-21", horario: "" };
    expect(oQueMudouNoEvento(["nome", "data", "horario"], agora)).toEqual([
      "mudou o nome para Evento Beta",
      "mudou a data para 21/12/2098",
      "tirou o horário",
    ]);
  });

  test("a pergunta de excluir diz quantas fotos ele tem", () => {
    expect(perguntaDoEvento({ ...EVENTO, total: 12 })).toEqual({
      titulo: "Excluir Evento Alfa, de 20/12/2098?",
      linha: "O evento tem 12 fotos, que continuam no site. Não dá para desfazer.",
      pode: true,
    });
    const linha = (total: number) => perguntaDoEvento({ ...EVENTO, total }).linha;
    expect(linha(1)).toBe("O evento tem 1 foto, que continua no site. Não dá para desfazer.");
    expect(linha(0)).toBe("O evento está vazio. Não dá para desfazer.");
  });

  // foto nova não conta: num envio para esta data, a confirmação nunca passaria
  test("a marca muda com o nome e a data, e não com o horário nem com foto nova", () => {
    const marca = marcaDoEvento(EVENTO);
    const comFoto = { ...EVENTO, horario: null, total: 13 };
    expect(marcaDoEvento(comFoto)).toBe(marca);
    expect(marcaDoEvento({ ...EVENTO, nome: "x" })).not.toBe(marca);
    expect(marcaDoEvento({ ...EVENTO, data: "2098-12-21" })).not.toBe(marca);
  });
});
