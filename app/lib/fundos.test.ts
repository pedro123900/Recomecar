import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import * as home from "../routes/home";
import * as retiros from "../routes/retiros";
import { COR_DO_FUNDO, fundoDaPagina, type Fundo } from "./fundos";

// O que useMatches() devolve, no que interessa aqui: a raiz e a rota aberta.
const RAIZ = { handle: undefined, loaderData: undefined };
const aberta = (modulo: object, loaderData?: unknown) => [
  RAIZ,
  { handle: (modulo as { handle?: unknown }).handle, loaderData },
];

describe("fundoDaPagina", () => {
  test("dada a home ou a página Retiros, então o fundo é azul", () => {
    expect(fundoDaPagina(aberta(home))).toBe("azul");
    expect(fundoDaPagina(aberta(retiros))).toBe("azul");
  });

  test("dada uma página que não diz o fundo, ou um endereço que não existe, então o fundo é claro", () => {
    expect(fundoDaPagina(aberta({}, { retiro: "qualquer" }))).toBe("claro");
    // endereço que não existe: só a raiz casa
    expect(fundoDaPagina([RAIZ])).toBe("claro");
    expect(fundoDaPagina([])).toBe("claro");
  });

  test("dado um erro na home ou com a foto aberta, então a página de erro é clara", () => {
    expect(fundoDaPagina(aberta(home), true)).toBe("claro");
    const comFoto = { handle: { fundo: () => "preto" } };
    expect(fundoDaPagina(aberta(comFoto))).toBe("preto");
    expect(fundoDaPagina(aberta(comFoto), true)).toBe("claro");
  });
});

// A faixa do navegador precisa do valor, e o resto da página lê o token: as duas
// cores são escritas em lugares diferentes e têm que ser a mesma.
describe("COR_DO_FUNDO", () => {
  const css = readFileSync(join(process.cwd(), "app/app.css"), "utf8");

  // o --fundo que o app.css dá ao fundo, já com o valor do token da base
  function noCss(fundo: Fundo): string | undefined {
    const bloco = css.match(new RegExp(`\\[data-fundo="${fundo}"\\][^{]*\\{([^}]*)\\}`))?.[1];
    const base = bloco?.match(/--fundo:\s*var\((--[a-z]+)\)/)?.[1];
    return css.match(new RegExp(`${base}:\\s*(#[0-9a-f]{6})`))?.[1];
  }

  test.each(["claro", "azul", "preto"] as const)(
    "dado o fundo %s, então a cor da faixa do navegador é a do app.css",
    (fundo) => {
      expect(noCss(fundo)).toBe(COR_DO_FUNDO[fundo].toLowerCase());
    },
  );
});
