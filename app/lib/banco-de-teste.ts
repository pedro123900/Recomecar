// O banco dos testes: um SQLite em memória montado pelas PRÓPRIAS migrations, com as chaves
// estrangeiras ligadas, como o D1 aplica. Só os testes importam.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { MomentoGravado } from "./corrente";
import { abrirLista, type Acervo } from "./lista-do-acervo";
import { SQL_FAZER_LISTA, VALE_POR } from "./lista-do-acervo.server";
import { DOMINGO, PRE, SABADO, SEXTA } from "./retiro-de-teste";

export function bancoDasMigrations(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  return db;
}

// Com o retiro inventado de retiro-de-teste.ts, no id 1, e os momentos que vierem.
export function bancoDoRetiro(momentos: MomentoGravado[]): DatabaseSync {
  const db = bancoDasMigrations();
  db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_pre, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (1, 'Recomeçar', 97, '97-teste', '97 de teste', ?, ?, ?, ?, 0)`,
  ).run(PRE, SEXTA, SABADO, DOMINGO);
  const inserir = db.prepare(
    `INSERT INTO momentos (id, retiro_id, nome, dia, inicio, fim, musica, ao_mesmo_tempo,
       recebe_fotos)
     VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const m of momentos) {
    const { id, nome, dia, inicio, fim, musica, ao_mesmo_tempo, recebe_fotos } = m;
    inserir.run(id, nome, dia, inicio, fim, musica, ao_mesmo_tempo, recebe_fotos);
  }
  return db;
}

// Como se os 5 minutos da lista pronta tivessem passado: a próxima página que abrir faz outra.
export function venceALista(db: DatabaseSync): void {
  db.exec(`UPDATE listas_do_acervo SET feita_em = feita_em - ${VALE_POR}`);
}

// O acervo público do retiro 1 como ele está agora, pela lista de verdade.
export function acervoDeAgora(
  db: DatabaseSync,
  retiro: Parameters<typeof abrirLista>[1],
): Acervo {
  venceALista(db);
  const { conteudo } = db.prepare(SQL_FAZER_LISTA).get(1) as { conteudo: string };
  return abrirLista(conteudo, retiro);
}

// D1 de mentira sobre o node:sqlite, com o que as rotas usam. O batch grava tudo ou nada.
// `antesDeLer` deixa o teste derrubar uma leitura.
export function comoD1(db: DatabaseSync, antesDeLer?: (sql: string) => void): D1Database {
  const prepare = (sql: string) => {
    let binds: never[] = [];
    const preparada = {
      bind(...valores: unknown[]) {
        // como o D1, que recusa a consulta com mais de 100 valores; o SQLite do Node aceita
        if (valores.length > 100) throw new Error("too many SQL variables");
        binds = valores as never[];
        return preparada;
      },
      async first() {
        return db.prepare(sql).get(...binds) ?? null;
      },
      async all() {
        antesDeLer?.(sql);
        return { results: db.prepare(sql).all(...binds) };
      },
      rodar() {
        const { lastInsertRowid } = db.prepare(sql).run(...binds);
        return { meta: { last_row_id: Number(lastInsertRowid) } };
      },
      async run() {
        return preparada.rodar();
      },
    };
    return preparada;
  };
  return {
    prepare,
    async batch(lista: ReturnType<typeof prepare>[]) {
      // como o D1 local: lista vazia é erro
      if (lista.length === 0) throw new Error("No SQL statements detected.");
      db.exec("BEGIN");
      try {
        const feitas = lista.map((p) => p.rodar());
        db.exec("COMMIT");
        return feitas;
      } catch (erro) {
        db.exec("ROLLBACK");
        throw erro;
      }
    },
  } as unknown as D1Database;
}
