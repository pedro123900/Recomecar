// O número na segunda aba da tela de upload é sempre o da edição inteira: com um
// filtro ligado, a contagem do filtro é outra e vai ao lado do botão. A prova roda o
// próprio loader da tela contra um SQLite em memória montado pelas migrations.
// Dados 100% sintéticos: datas de 2099, nomes inventados.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { loader } from "../routes/admin/upload";

function bancoDeTeste(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  db.exec(`
    INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, publicado)
    VALUES (1, 'Recomeçar', 99, '99-teste', '99° de teste', '2099-09-25', '2099-09-26', '2099-09-27', 1),
           (2, 'Recomeçar', 98, '98-teste', '98° de teste', '2098-09-25', '2098-09-26', '2098-09-27', 1);
    INSERT INTO momentos (id, retiro_id, nome, dia, inicio, fim)
    VALUES (7, 1, 'Momento A', '2099-09-26', '2099-09-26 09:00:00', '2099-09-26 11:00:00');
    INSERT INTO fotos (retiro_id, arquivo_r2, tipo, momento_id, largura, altura)
    VALUES (1, '_teste/99-teste/originais/sintetica1.jpg', 'foto', NULL, 400, 300),
           (1, '_teste/99-teste/originais/sintetica2.mp4', 'video', NULL, 400, 300),
           (2, '_teste/98-teste/originais/sintetica3.jpg', 'foto', NULL, 400, 300);
    INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo, momento_id, largura, altura)
    VALUES (1, '_teste/99-teste/originais/sintetica4.jpg', 'foto', '2099-09-26 09:30:00', '2099-09-26 09:30:00', 7, 400, 300);
  `);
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

async function carregar(consulta: string) {
  const env = { DB: d1(bancoDeTeste()), MIDIA_URL_PUBLICA: "https://midia.teste" };
  return loader({
    request: new Request(`https://site.teste/admin/retiros/99-teste/upload${consulta}`),
    params: { edicao: "99-teste" },
    context: { get: () => ({ env, ctx: {} }) },
  } as unknown as Parameters<typeof loader>[0]);
}

test("dada a edição sem filtro, então o número da aba e a contagem são os três arquivos dela, sem os da outra edição", async () => {
  const { naEdicao, total } = await carregar("");
  expect([naEdicao, total]).toEqual([3, 3]);
});

test("dado um filtro ligado, então a contagem muda e o número da aba continua o da edição", async () => {
  const { naEdicao, total } = await carregar("?aba=edicao&dia=dia-2&momento=");
  expect([naEdicao, total]).toEqual([3, 1]);
});

test("dado um filtro sem foto nenhuma, então o número da aba continua o da edição", async () => {
  const { naEdicao, total } = await carregar("?aba=edicao&dia=dia-3&momento=");
  expect([naEdicao, total]).toEqual([3, 0]);
});
