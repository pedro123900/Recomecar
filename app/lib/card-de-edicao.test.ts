import { describe, expect, test } from "vitest";
import { cardDeEdicao, destinoDaEdicao, lerTema, type EdicaoNoAr } from "./card-de-edicao";

const ARTE = "_teste/97-recomecar/card/01ARTEDETESTE";
const COMPLETO = { cor: "#663e19", arte: ARTE, altura_do_nome: 28.4 };
const DRIVE = "https://drive.google.com/drive/folders/pasta-de-teste";

const edicao = (mudancas: Partial<EdicaoNoAr> = {}): EdicaoNoAr => ({
  serie: "Recomeçar",
  numero: 97,
  slug: "97-recomecar",
  link_drive: null,
  tema: null,
  tem_midia: 0,
  ...mudancas,
});
const card = (mudancas?: Partial<EdicaoNoAr>, base?: string) =>
  cardDeEdicao(edicao(mudancas), base);
const comTema = (tema: unknown, base?: string) => card({ tema: JSON.stringify(tema) }, base);

describe("lerTema: a cor, a arte e a altura do nome", () => {
  test("dado o tema inteiro, então saem os três", () => {
    expect(lerTema(JSON.stringify(COMPLETO))).toEqual({
      cor: "#663e19",
      arte: ARTE,
      alturaDoNome: 28.4,
    });
  });

  test.each([null, "{}", "null", "12", '"texto"', "[]", "false"])(
    "dado o tema %s, então os três são nulos, e a página não quebra",
    (json) => {
      expect(lerTema(json)).toEqual({ cor: null, arte: null, alturaDoNome: null });
    },
  );

  test.each(["marrom", "#63e", "#663e1", "#663e19; background: url(x)", "663e19", 12])(
    "dada a cor %s, então ela não vale, e os outros dois continuam",
    (cor) => {
      expect(lerTema(JSON.stringify({ ...COMPLETO, cor }))).toEqual({
        cor: null,
        arte: ARTE,
        alturaDoNome: 28.4,
      });
    },
  );

  test.each(["https://site.teste/arte.png", "/_teste/arte", "outra/arte", 12])(
    "dada a arte %s, que não é uma chave da mídia, então ela não vale",
    (arte) => {
      expect(lerTema(JSON.stringify({ ...COMPLETO, arte })).arte).toBeNull();
    },
  );

  test("dada a cor em maiúsculas, então ela vale", () => {
    expect(lerTema(JSON.stringify({ ...COMPLETO, cor: "#663E19" })).cor).toBe("#663E19");
  });

  test.each([0, 100])("dada a altura %s, que é o limite, então ela vale", (altura) => {
    expect(lerTema(JSON.stringify({ ...COMPLETO, altura_do_nome: altura })).alturaDoNome).toBe(altura);
  });

  test.each(["28", -1, 100.5, true])("dada a altura %s, então ela não vale", (altura) => {
    expect(lerTema(JSON.stringify({ ...COMPLETO, altura_do_nome: altura })).alturaDoNome).toBeNull();
  });
});

describe("destinoDaEdicao: a regra das edições antigas", () => {
  test("dada a edição com link e sem foto nem vídeo, então leva ao Drive", () => {
    expect(destinoDaEdicao(edicao({ link_drive: DRIVE }))).toEqual({ url: DRIVE, noDrive: true });
  });

  test.each(["http://site.teste/pasta", "HTTPS://SITE.TESTE/PASTA"])(
    "dado o link %s, então também leva ao Drive",
    (link_drive) => {
      expect(destinoDaEdicao(edicao({ link_drive }))).toEqual({ url: link_drive, noDrive: true });
    },
  );

  // sem o começo, o navegador abriria o link como uma página do próprio site
  test.each(["drive.google.com/pasta", "//drive.google.com/pasta", "mailto:https://site.teste", "javascript:alert(1)"])(
    "dado o link %s, que não é http nem https, então leva à página dela, na mesma aba",
    (link_drive) => {
      expect(destinoDaEdicao(edicao({ link_drive }))).toEqual({
        url: "/retiros/97-recomecar",
        noDrive: false,
      });
    },
  );

  test("dada a edição com link que já tem foto no site, então leva à página dela", () => {
    expect(destinoDaEdicao(edicao({ link_drive: DRIVE, tem_midia: 1 }))).toEqual({
      url: "/retiros/97-recomecar",
      noDrive: false,
    });
  });

  test.each([0, 1] as const)("dada a edição sem link, com tem_midia %s, então leva à página dela", (tem_midia) => {
    expect(destinoDaEdicao(edicao({ tem_midia })).url).toBe("/retiros/97-recomecar");
  });
});

describe("cardDeEdicao", () => {
  test("dada a edição, então o nome tem o número, o ordinal e a série com cedilha", () => {
    expect(card().nome).toBe("97º Recomeçar");
  });

  test("dada a arte, então o endereço é o do domínio da mídia, e o nome fica na altura dela", () => {
    expect(comTema(COMPLETO, "https://midia.teste")).toMatchObject({
      urlDaArte: `https://midia.teste/${ARTE}`,
      alturaDoNome: 28.4,
    });
  });

  test("dada a edição sem arte, então o nome vai no meio, mesmo com a altura gravada", () => {
    expect(comTema({ ...COMPLETO, arte: undefined })).toMatchObject({
      urlDaArte: null,
      alturaDoNome: 50,
    });
  });

  test("dada a arte sem a altura, então o nome também vai no meio", () => {
    expect(comTema({ ...COMPLETO, altura_do_nome: undefined }).alturaDoNome).toBe(50);
  });

  // a letra branca sobre o amarelo teria 1,3:1 de contraste
  test.each([
    ["#ffde59", "azul"],
    ["#663e19", "branca"],
    ["#5f1400", "branca"],
    ["#546f73", "branca"],
    [undefined, "branca"],
  ])("dada a cor %s, então a letra sem a arte na tela é %s", (cor, letra) => {
    expect(comTema({ cor }).letraSemArte).toBe(letra);
  });
});
