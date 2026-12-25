// Momento sem foto pública não existe para fora (decisão do Pedro em
// 21/12/2026, no PR #20): o ?momento= de um momento que não tem nenhuma foto
// visível na grade temporal é descartado em silêncio, com dia, sem dia e no
// momento cujo dia não é dia lógico, e o nome dele não sai em lugar nenhum da
// resposta. Senão, numa edição publicada antes de o retiro acontecer, quem
// testasse ids na URL leria o cronograma inteiro, surpresas incluídas.
//
// Uma exceção (decisão do Pedro em 24/12/2026): na página do próprio álbum
// exclusivo, a legenda e o texto alternativo das fotos trazem o nome do momento ou
// do evento delas. Ele só aparece junto da própria foto, que ali já está à vista.
//
// A prova roda o PRÓPRIO loader da grade contra um SQLite em memória montado
// pelas migrations (node:sqlite, do Node 22), e procura o nome em tudo o que o
// loader devolve, que é exatamente o que vai para o navegador.
// Dados 100% sintéticos: datas de 2099, nomes inventados.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { loader } from "../routes/retiro/fotos";

const DIA2 = "2099-09-26";

function bancoDeTeste(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (1, 'Recomeçar', 99, '99-teste', '99° de teste',
       '2099-09-25', '2099-09-26', '2099-09-27', 1)`,
  ).run();
  return db;
}

// D1 de mentira sobre o node:sqlite: só o que o loader usa
function d1(db: DatabaseSync): D1Database {
  return {
    prepare(sql: string) {
      let binds: unknown[] = [];
      const preparada = {
        bind(...valores: unknown[]) {
          binds = valores;
          return preparada;
        },
        async first() {
          return (db.prepare(sql).get(...(binds as never[])) as unknown) ?? null;
        },
        async all() {
          return { results: db.prepare(sql).all(...(binds as never[])) };
        },
      };
      return preparada;
    },
  } as unknown as D1Database;
}

function momento(db: DatabaseSync, nome: string, dia: string, inicio: string, fim: string) {
  return Number(
    db
      .prepare(
        `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim) VALUES (1, ?, ?, ?, ?)`,
      )
      .run(nome, dia, `${dia} ${inicio}`, `${dia} ${fim}`).lastInsertRowid,
  );
}

let seq = 0;
function foto(db: DatabaseSync, momentoId: number, capturada: string): number {
  seq += 1;
  return Number(
    db
      .prepare(
        `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em,
           capturada_em_arquivo, momento_id, largura, altura)
         VALUES (1, ?, 'foto', ?, ?, ?, 400, 300)`,
      )
      .run(`_teste/99-teste/originais/sintetica${seq}.jpg`, capturada, capturada, momentoId)
      .lastInsertRowid,
  );
}

async function carregar(db: DatabaseSync, consulta: string) {
  const env = { DB: d1(db), MIDIA_URL_PUBLICA: "https://midia.teste" };
  const context = { get: () => ({ env, ctx: {} }) };
  return loader({
    context,
    params: { edicao: "99-teste" },
    request: new Request(`http://localhost/retiros/99-teste/fotos${consulta}`),
  } as unknown as Parameters<typeof loader>[0]);
}

describe("momento sem foto pública não sai na resposta da grade", () => {
  let db: DatabaseSync;
  let comFoto: number;
  let semFoto: number;
  let soNoExclusivo: number;
  let orfao: number;
  let albumExclusivo: number;

  beforeEach(() => {
    db = bancoDeTeste();
    comFoto = momento(db, "Momento Visivel", DIA2, "09:00:00", "10:00:00");
    semFoto = momento(db, "Segredo Sem Foto", DIA2, "14:00:00", "15:00:00");
    soNoExclusivo = momento(db, "Segredo Do Album", DIA2, "16:00:00", "17:00:00");
    // dia fora dos dias lógicos da edição
    orfao = momento(db, "Segredo Orfao", "2099-10-10", "09:00:00", "10:00:00");

    foto(db, comFoto, `${DIA2} 09:30:00`);
    const daPartilha = foto(db, soNoExclusivo, `${DIA2} 16:30:00`);
    albumExclusivo = Number(
      db
        .prepare(
          `INSERT INTO albuns (retiro_id, nome, ordem, exclusivo)
           VALUES (1, 'Álbum exclusivo de teste', 1, 1)`,
        )
        .run().lastInsertRowid,
    );
    db.prepare(`INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (?, ?, 1)`).run(
      albumExclusivo,
      daPartilha,
    );
  });

  test("dado um momento sem foto, quando a URL o pede com o dia dele, então o momento cai, o dia fica e o nome não sai", async () => {
    const dados = await carregar(db, `?dia=dia-2&momento=${semFoto}`);
    expect(dados.filtros.momento).toBeUndefined();
    expect(dados.filtros.dia).toBe("dia-2");
    expect(JSON.stringify(dados)).not.toContain("Segredo");
  });

  test("dado um momento sem foto, quando a URL o pede sem dia, então o momento cai, o dia não é completado e o nome não sai", async () => {
    const dados = await carregar(db, `?momento=${semFoto}`);
    expect(dados.filtros.momento).toBeUndefined();
    expect(dados.filtros.dia).toBeUndefined();
    expect(JSON.stringify(dados)).not.toContain("Segredo");
  });

  test("dado um momento só com foto em álbum exclusivo, quando a URL o pede com e sem dia, então ele cai e o nome não sai", async () => {
    for (const consulta of [`?dia=dia-2&momento=${soNoExclusivo}`, `?momento=${soNoExclusivo}`]) {
      const dados = await carregar(db, consulta);
      expect(dados.filtros.momento).toBeUndefined();
      expect(JSON.stringify(dados)).not.toContain("Segredo");
    }
  });

  test("dada a página do próprio álbum exclusivo, então a legenda e o texto alternativo da foto trazem o nome do momento, e a lista de momentos não", async () => {
    const dados = await carregar(db, `?album=${albumExclusivo}`);
    expect(dados.itens).toHaveLength(1);
    expect(dados.itens[0].legenda).toBe("Segredo Do Album");
    expect(dados.itens[0].alt).toContain("Segredo Do Album");
    expect(dados.momentos.map((m) => m.nome)).toEqual(["Momento Visivel"]);
    // e em mais lugar nenhum da resposta
    const { itens, ...resto } = dados;
    expect(JSON.stringify(resto)).not.toContain("Segredo");
  });

  test("dado um momento cujo dia não é dia lógico e que não tem foto, quando a URL o pede, então ele cai e o nome não sai", async () => {
    const dados = await carregar(db, `?momento=${orfao}`);
    expect(dados.filtros.momento).toBeUndefined();
    expect(JSON.stringify(dados)).not.toContain("Segredo");
  });

  test("dada a lista de momentos da resposta, que é a do retiro inteiro, então ela traz só o momento com foto pública, com dia e sem dia", async () => {
    for (const consulta of ["", "?dia=dia-1", "?dia=dia-2"]) {
      const dados = await carregar(db, consulta);
      expect(dados.momentos.map((m) => m.nome)).toEqual(["Momento Visivel"]);
      expect(JSON.stringify(dados)).not.toContain("Segredo");
    }
  });

  test("dado um momento com foto pública, quando a URL o pede sem dia, então ele vale, completa o dia e a lista traz o nome", async () => {
    const dados = await carregar(db, `?momento=${comFoto}`);
    expect(dados.filtros.momento).toBe(comFoto);
    expect(dados.filtros.dia).toBe("dia-2");
    expect(dados.momentos.map((m) => m.nome)).toContain("Momento Visivel");
    expect(dados.total).toBe(1);
  });
});
