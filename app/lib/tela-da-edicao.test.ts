import { describe, expect, test } from "vitest";
import {
  SEM_RESPOSTA,
  barraDaEdicao,
  fraseDaFaixa,
  resultadoDoApagar,
  telaDaEdicao,
  type ResultadoDoApagar,
} from "./tela-da-edicao";

const FRASE: ResultadoDoApagar = {
  tipo: "frase",
  texto: "40 fotos e 3 vídeos apagados.",
  sobraram: [],
};
const SOBROU: ResultadoDoApagar = {
  tipo: "problema",
  texto: "2 fotos saíram do site, mas 1 arquivo continua no armazenamento.",
  sobraram: ["_teste/99-teste/originais/sintetica1.jpg"],
};

describe("resultadoDoApagar: quando a frase entra, quando sai e quando vira problema", () => {
  const apagou = (resposta: Record<string, unknown> | null) =>
    resultadoDoApagar(null, { tipo: "apagou", resposta });

  test("dado o apagar inteiro, então o resultado é a frase no lugar da contagem", () => {
    expect(apagou({ apagadas: 43, texto: FRASE.texto, sobraram: [] })).toEqual(FRASE);
  });

  test("dado um erro do servidor, então é problema, sem lista", () => {
    expect(apagou({ erro: "Nada foi apagado: o banco recusou o pedido." })).toEqual({
      tipo: "problema",
      texto: "Nada foi apagado: o banco recusou o pedido.",
      sobraram: [],
    });
  });

  test("dado que nenhuma das fotos estava mais na edição, então é problema: nada foi apagado", () => {
    const texto = "Nada foi apagado: as fotos escolhidas já não estavam na edição.";
    expect(apagou({ apagadas: 0, texto, sobraram: [] })).toEqual({
      tipo: "problema",
      texto,
      sobraram: [],
    });
  });

  test("dado um arquivo que ficou no armazenamento, então é problema, com a lista", () => {
    expect(apagou({ apagadas: 2, texto: SOBROU.texto, sobraram: SOBROU.sobraram })).toEqual(SOBROU);
  });

  test("dado o site sem resposta, ou com uma resposta que não diz nada, então é problema: não dá para saber", () => {
    const naoSei = { tipo: "problema", texto: SEM_RESPOSTA, sobraram: [] };
    expect(apagou(null)).toEqual(naoSei);
    expect(apagou({})).toEqual(naoSei);
  });

  test("dado um resultado na tela, quando a pessoa marca, filtra, troca de página ou envia, então ele sai", () => {
    for (const tipo of ["marcou", "filtrou", "trocou-de-pagina", "enviou"] as const) {
      expect(resultadoDoApagar(FRASE, { tipo }), tipo).toBeNull();
      expect(resultadoDoApagar(SOBROU, { tipo }), tipo).toBeNull();
    }
  });

  test("dada a resposta do apagar que chegou no meio do envio, quando ele termina, então a frase sai e o problema fica, porque ninguém leu a lista", () => {
    expect(resultadoDoApagar(FRASE, { tipo: "terminou-o-envio" })).toBeNull();
    expect(resultadoDoApagar(null, { tipo: "terminou-o-envio" })).toBeNull();
    expect(resultadoDoApagar(SOBROU, { tipo: "terminou-o-envio" })).toEqual(SOBROU);
  });
});

describe("fraseDaFaixa: o lugar da contagem", () => {
  test("com algo marcado, a contagem do que está na seleção", () => {
    expect(fraseDaFaixa(2, 1, null)).toBe("2 fotos e 1 vídeo na seleção");
    expect(fraseDaFaixa(0, 2, null)).toBe("2 vídeos na seleção");
  });

  test("sem nada marcado, a frase do apagar; sem ela, ou com problema, nada", () => {
    expect(fraseDaFaixa(0, 0, FRASE)).toBe("40 fotos e 3 vídeos apagados.");
    expect(fraseDaFaixa(0, 0, null)).toBe("");
    expect(fraseDaFaixa(0, 0, SOBROU)).toBe("");
  });
});

describe("barraDaEdicao: o pé no celular", () => {
  test("só existe com algo marcado, que traz os botões, ou com o resultado do apagar", () => {
    expect(barraDaEdicao(true, 0, null)).toBeNull();
    expect(barraDaEdicao(true, 3, null)).toBe("botoes");
    expect(barraDaEdicao(true, 0, FRASE)).toBe("resultado");
    expect(barraDaEdicao(true, 0, SOBROU)).toBe("resultado");
  });

  test("dada a grade vazia, então não há barra, também com o resultado do apagar, que vai para cima da frase de vazio", () => {
    expect(barraDaEdicao(false, 0, FRASE)).toBeNull();
    expect(barraDaEdicao(false, 0, SOBROU)).toBeNull();
    expect(barraDaEdicao(false, 0, null)).toBeNull();
  });
});

describe("telaDaEdicao: o que aparece com e sem foto", () => {
  test("dada a edição vazia, então só há a frase, mesmo com um filtro no endereço", () => {
    const vazia = {
      filtros: false,
      noFiltro: null,
      vazio: "Esta edição ainda não tem foto nem vídeo.",
    };
    expect(telaDaEdicao(0, 0, false)).toEqual(vazia);
    expect(telaDaEdicao(0, 0, true)).toEqual(vazia);
  });

  test("dado um filtro sem foto, então os filtros ficam, com a frase e sem a contagem ao lado do botão", () => {
    expect(telaDaEdicao(191, 0, true)).toEqual({
      filtros: true,
      noFiltro: null,
      vazio: "Nenhuma foto neste filtro.",
    });
  });

  test("dado um filtro com fotos, então a contagem dele aparece; sem filtro, não", () => {
    expect(telaDaEdicao(1234, 1023, true)).toEqual({
      filtros: true,
      noFiltro: "1.023 neste filtro",
      vazio: null,
    });
    expect(telaDaEdicao(191, 191, false)).toEqual({ filtros: true, noFiltro: null, vazio: null });
  });
});
