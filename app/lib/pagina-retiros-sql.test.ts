import type { DatabaseSync } from "node:sqlite";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import * as rota from "../routes/retiros";
import { bancoDasMigrations, comoD1 } from "./banco-de-teste";
import { SQL_EDICOES_NO_AR } from "./retiro-publico.server";

// A página Retiros contra o SQLite montado pelas migrations: quem aparece, em que ordem, para
// onde cada card leva, e o HTML que chega ao navegador.

let db: DatabaseSync;
let d1: D1Database;

beforeEach(() => {
  db = bancoDasMigrations();
  d1 = comoD1(db);
});

const DRIVE = "https://drive.google.com/drive/folders/pasta-de-teste";

interface Edicao {
  numero: number;
  serie?: "Recomeçar" | "Renascer";
  ano: number;
  drive?: string | null;
  tema?: object | null;
  publicado?: 0 | 1;
}
function edicao({ numero, serie = "Recomeçar", ano, drive = null, tema = null, publicado = 1 }: Edicao) {
  const slug = `${numero}-${serie === "Recomeçar" ? "recomecar" : "renascer"}`;
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO retiros (serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, link_drive, tema, publicado)
       VALUES (?, ?, ?, 'Título de teste', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      serie,
      numero,
      slug,
      `${ano}-01-02`,
      `${ano}-01-03`,
      `${ano}-01-04`,
      drive,
      tema && JSON.stringify(tema),
      publicado,
    );
  return Number(lastInsertRowid);
}
function foto(retiroId: number, tipo: "foto" | "video" = "foto") {
  db.prepare(
    `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, largura, altura, manual) VALUES (?, ?, ?, 6000, 4000, 0)`,
  ).run(retiroId, `_teste/x/originais/${retiroId}.jpg`, tipo);
}

// o que a página busca quando a pessoa chega pelo menu
const ler = () =>
  rota.loader({
    context: { get: () => ({ env: { DB: d1, MIDIA_URL_PUBLICA: "https://midia.teste" } }) },
  } as never);
async function desenhar(): Promise<string> {
  const Pagina = rota.default as unknown as FunctionComponent<{ loaderData: unknown }>;
  return renderToString(
    createElement(MemoryRouter, null, createElement(Pagina, { loaderData: await ler() })),
  ).replace(/<!-- -->/g, "");
}
// cada card como o leitor de tela o ouve, e para onde ele leva
const cards = (html: string) =>
  [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/gs)].map(([, atributos, dentro]) => ({
    nome: dentro.replace(/<[^>]+>/g, ""),
    url: /href="([^"]*)"/.exec(atributos)?.[1],
    outraAba: atributos.includes('target="_blank"'),
    atributos,
  }));

describe("quem aparece na página Retiros", () => {
  test("dadas as edições no ar, então vêm da mais nova para a mais velha, seja qual for o número ou a ordem do cadastro", async () => {
    edicao({ numero: 97, ano: 2097 });
    edicao({ numero: 98, ano: 2099 });
    edicao({ numero: 99, serie: "Renascer", ano: 2098 });
    expect(cards(await desenhar()).map((c) => c.nome)).toEqual([
      "98º Recomeçar",
      "99º Renascer",
      "97º Recomeçar",
    ]);
  });

  test("dada uma edição que não está no ar, então nada dela sai do servidor", async () => {
    edicao({ numero: 97, ano: 2097 });
    edicao({ numero: 98, ano: 2099, drive: DRIVE, publicado: 0 });
    const html = await desenhar();
    expect(cards(html)).toHaveLength(1);
    expect(html).not.toContain("98");
    expect(html).not.toContain("drive.google.com");
  });

  test("dada uma edição fora do ar com link, quando a página busca os dados pelo menu, então nada dela vem neles", async () => {
    edicao({ numero: 97, ano: 2097 });
    edicao({ numero: 98, ano: 2099, drive: DRIVE, publicado: 0 });
    const dados = JSON.stringify(await ler());
    expect(dados).toContain("97-recomecar");
    expect(dados).not.toMatch(/98|drive\.google/);
  });

  test("dado nenhum retiro no ar, então a página diz isso, sem lista", async () => {
    edicao({ numero: 98, ano: 2099, publicado: 0 });
    const html = await desenhar();
    expect(html).toContain("Nenhum retiro ainda.");
    expect(html).not.toContain("<ul");
  });
});

describe("para onde o card leva", () => {
  test("dada a edição que só está no Drive, então abre em outra aba, sem contar ao Google de onde veio, e o leitor de tela avisa", async () => {
    edicao({ numero: 97, ano: 2097, drive: DRIVE });
    const [card] = cards(await desenhar());
    expect(card).toMatchObject({
      nome: "97º Recomeçar, no Google Drive, abre em outra aba",
      url: DRIVE,
      outraAba: true,
    });
    expect(card.atributos).toContain('rel="noreferrer"');
  });

  test.each(["foto", "video"] as const)(
    "dada a mesma edição com um arquivo (%s) no site, então abre a página dela, na mesma aba",
    async (tipo) => {
      foto(edicao({ numero: 97, ano: 2097, drive: DRIVE }), tipo);
      expect(cards(await desenhar())).toMatchObject([
        { nome: "97º Recomeçar", url: "/retiros/97-recomecar", outraAba: false },
      ]);
    },
  );

  test("dada uma edição com link e com foto, então o link do Drive não vai no HTML nem nos dados", async () => {
    foto(edicao({ numero: 97, ano: 2097, drive: DRIVE }));
    expect(await desenhar()).not.toContain("drive.google.com");
    expect(JSON.stringify(await ler())).not.toContain("drive.google.com");
  });

  test("dada a foto de uma edição, então ela não conta para a outra", async () => {
    foto(edicao({ numero: 98, ano: 2099 }));
    edicao({ numero: 97, ano: 2097, drive: DRIVE });
    expect(cards(await desenhar()).map((c) => c.url)).toEqual(["/retiros/98-recomecar", DRIVE]);
  });
});

describe("a aparência de cada card, no HTML do servidor", () => {
  const ARTE = "_teste/97-recomecar/card/01ARTEDETESTE";

  test("dados a cor, a arte e a altura no banco, então os três estão no card, e a arte não é lida em voz alta", async () => {
    edicao({ numero: 97, ano: 2097, tema: { cor: "#663e19", arte: ARTE, altura_do_nome: 28.4 } });
    const html = await desenhar();
    expect(html).toContain('style="--cor:#663e19;--altura:28.4%"');
    expect(html).toContain(`<img src="https://midia.teste/${ARTE}" alt=""/>`);
    expect(html).not.toContain("card-sem-cor");
  });

  test("dada a edição sem tema, então o card tem contorno, nenhuma imagem, e o nome no meio", async () => {
    edicao({ numero: 97, ano: 2097 });
    const html = await desenhar();
    expect(html).toContain('class="card card-sem-cor" style="--altura:50%"');
    expect(html).not.toContain("<img");
  });

  test("dada uma cor clara, então o nome já nasce em azul; dada uma escura, em branco", async () => {
    edicao({ numero: 97, ano: 2099, tema: { cor: "#ffde59", arte: ARTE } });
    edicao({ numero: 98, ano: 2098, tema: { cor: "#663e19", arte: ARTE } });
    const [clara, escura] = cards(await desenhar());
    expect(clara.atributos).toContain('data-letra="azul"');
    expect(escura.atributos).not.toContain("data-letra");
  });
});

test("dada a página Retiros, então ela fica fora da busca, e a busca não segue os links dela", () => {
  expect(rota.meta()).toContainEqual({ name: "robots", content: "noindex, nofollow" });
});

// O que a página lê não cresce com o número de fotos. O plano diz por onde o banco começa; quantas
// linhas ele lê se mede no D1: no máximo 3 por edição, com 7.000 fotos.
test("dada uma edição, então o banco procura foto dela direto no índice, sem passar pelas das outras", () => {
  const plano = db
    .prepare(`EXPLAIN QUERY PLAN ${SQL_EDICOES_NO_AR}`)
    .all()
    .map((passo) => String(passo.detail))
    .join("\n");
  expect(plano).toMatch(/SEARCH fotos USING COVERING INDEX \S+ \(retiro_id=\?\)/);
});
