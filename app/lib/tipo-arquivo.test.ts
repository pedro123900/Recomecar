import { describe, expect, test } from "vitest";
import {
  ehHeic,
  extensaoDoTipo,
  mensagemTipoNaoSuportado,
  tipoDoArquivo,
} from "./tipo-arquivo";

describe("tipoDoArquivo", () => {
  // O Chrome no Windows manda o tipo vazio para .HEIC.
  test.for(["IMG_0001.HEIC", "IMG_0001.heic", "IMG_0001.heif", "IMG_0001.HEIF"])(
    "tipo vazio + %s vira image/heic",
    (nome) => {
      expect(tipoDoArquivo(nome, "")).toBe("image/heic");
    },
  );

  test.for([
    ["IMG_0001.jpg", "image/jpeg"],
    ["IMG_0001.HEIC", "image/heif"],
    ["IMG_0001.heic", "image/heic"],
    ["VID_0001.mp4", "video/mp4"],
  ])("tipo preenchido fica como veio (%s, %s)", ([nome, tipo]) => {
    expect(tipoDoArquivo(nome, tipo)).toBe(tipo);
  });

  test("extensão desconhecida com tipo vazio continua vazia", () => {
    expect(tipoDoArquivo("IMG_0001.CR2", "")).toBe("");
  });

  // Consulta em objeto comum herda de Object.prototype.
  test.for(["x.constructor", "x.__proto__"])(
    "extensão com nome de propriedade herdada (%s) com tipo vazio continua vazia",
    (nome) => {
      expect(tipoDoArquivo(nome, "")).toBe("");
    },
  );
});

describe("mensagemTipoNaoSuportado", () => {
  test("tipo vazio mostra a extensão como veio no nome", () => {
    expect(mensagemTipoNaoSuportado("IMG_0001.CR2", "")).toBe(
      "Tipo não suportado: .CR2 (IMG_0001.CR2)",
    );
  });

  test("tipo vazio e nome sem extensão", () => {
    expect(mensagemTipoNaoSuportado("arquivo", "")).toBe(
      "Tipo não suportado: sem extensão (arquivo)",
    );
  });

  test("tipo preenchido mostra o tipo", () => {
    expect(mensagemTipoNaoSuportado("doc.pdf", "application/pdf")).toBe(
      "Tipo não suportado: application/pdf (doc.pdf)",
    );
  });
});

describe("extensaoDoTipo", () => {
  test.for([
    ["image/jpeg", "jpg"],
    ["image/heic", "heic"],
    ["image/heif", "heif"],
    ["video/mp4", "mp4"],
    ["video/quicktime", "mov"],
  ])("%s vira .%s na chave do original", ([tipo, ext]) => {
    expect(extensaoDoTipo(tipo)).toBe(ext);
  });

  test("tipo fora do mapa e tipo vazio viram null", () => {
    expect(extensaoDoTipo("image/x-canon-cr2")).toBeNull();
    expect(extensaoDoTipo("")).toBeNull();
  });

  // O corpo do POST vem do cliente: o tipo pode ser qualquer texto.
  test.for(["constructor", "__proto__", "toString", "hasOwnProperty"])(
    "nome de propriedade herdada (%s) vira null",
    (tipo) => {
      expect(extensaoDoTipo(tipo)).toBeNull();
    },
  );
});

describe("ehHeic", () => {
  test("image/heic e image/heif precisam de conversão", () => {
    expect(ehHeic("image/heic")).toBe(true);
    expect(ehHeic("image/heif")).toBe(true);
  });

  test("os outros tipos não", () => {
    expect(ehHeic("image/jpeg")).toBe(false);
    expect(ehHeic("")).toBe(false);
  });
});
