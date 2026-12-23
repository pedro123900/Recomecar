// A contagem por tipo do topo da grade ("12 fotos e 2 vídeos"), no próprio loader
// da rota contra um SQLite em memória montado pelas migrations, como em
// momento-sem-foto-publica.test.ts. Dados 100% sintéticos: datas de 2099, nomes
// inventados.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { loader } from "../routes/retiro/fotos";

const SEXTA = "2099-09-25";
const SABADO = "2099-09-26";

function bancoDeTeste(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (1, 'Recomeçar', 99, '99-teste', '99º de teste',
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

function inserir(db: DatabaseSync, sql: string, ...valores: (string | number | null)[]) {
  return Number(db.prepare(sql).run(...valores).lastInsertRowid);
}

const momento = (db: DatabaseSync, nome: string, dia: string, inicio: string, fim: string) =>
  inserir(
    db,
    "INSERT INTO momentos (retiro_id, nome, dia, inicio, fim) VALUES (1, ?, ?, ?, ?)",
    nome,
    dia,
    `${dia} ${inicio}`,
    `${dia} ${fim}`,
  );

let seq = 0;
const midia = (
  db: DatabaseSync,
  tipo: "foto" | "video",
  lugar: { momento?: number; evento?: number } = {},
) => {
  seq += 1;
  return inserir(
    db,
    `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo,
       momento_id, evento_id, largura, altura)
     VALUES (1, ?, ?, '2099-09-26 09:30:00', '2099-09-26 09:30:00', ?, ?, 400, 300)`,
    `_teste/99-teste/originais/contagem${seq}.${tipo === "foto" ? "jpg" : "mp4"}`,
    tipo,
    lugar.momento ?? null,
    lugar.evento ?? null,
  );
};

function album(db: DatabaseSync, nome: string, exclusivo: 0 | 1, fotos: number[]): number {
  const id = inserir(
    db,
    "INSERT INTO albuns (retiro_id, nome, ordem, exclusivo) VALUES (1, ?, 1, ?)",
    nome,
    exclusivo,
  );
  fotos.forEach((foto, i) =>
    inserir(
      db,
      "INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (?, ?, ?)",
      id,
      foto,
      i + 1,
    ),
  );
  return id;
}

async function topo(db: DatabaseSync, consulta: string) {
  const env = { DB: d1(db), MIDIA_URL_PUBLICA: "https://midia.teste" };
  const context = { get: () => ({ env, ctx: {} }) };
  const dados = await loader({
    context,
    params: { edicao: "99-teste" },
    request: new Request(`http://localhost/retiros/99-teste/fotos${consulta}`),
  } as unknown as Parameters<typeof loader>[0]);
  return { dados, total: dados.total, ...dados.topo };
}

describe("contagem por tipo no topo da grade", () => {
  let db: DatabaseSync;
  let daSexta: number;
  let doSabado: number;

  beforeEach(() => {
    db = bancoDeTeste();
    daSexta = momento(db, "Momento da sexta", SEXTA, "20:00:00", "21:00:00");
    doSabado = momento(db, "Momento do sábado", SABADO, "09:00:00", "10:00:00");
  });

  test("dado um filtro com fotos e vídeos, quando a grade do tempo conta, então os dois somam o total", async () => {
    midia(db, "foto", { momento: daSexta });
    midia(db, "foto", { momento: doSabado });
    midia(db, "foto", { momento: doSabado });
    midia(db, "video", { momento: doSabado });
    midia(db, "video");
    expect(await topo(db, "")).toMatchObject({
      titulo: "Todas as fotos",
      linha: "3 fotos e 2 vídeos",
      total: 5,
    });
    expect(await topo(db, "?dia=dia-2&turno=manha")).toMatchObject({
      titulo: "Sábado de manhã",
      linha: "2 fotos e 1 vídeo",
      total: 3,
    });
  });

  test("dado um álbum com fotos e vídeos, quando a grade dele conta, então os dois somam o total", async () => {
    const id = album(db, "Álbum aberto", 0, [
      midia(db, "foto", { momento: doSabado }),
      midia(db, "video", { momento: doSabado }),
      midia(db, "video"),
    ]);
    expect(await topo(db, `?album=${id}`)).toMatchObject({
      titulo: "Álbum aberto",
      linha: "1 foto e 2 vídeos",
      total: 3,
    });
  });

  test("dado um momento ligado, quando a grade carrega, então o topo leva o nome e o turno do próprio momento", async () => {
    midia(db, "foto", { momento: daSexta });
    expect(await topo(db, `?momento=${daSexta}`)).toMatchObject({
      titulo: "Momento da sexta",
      linha: "Sexta à noite · 1 foto",
    });
  });

  test("dado um vídeo que só existe num álbum exclusivo, então ele conta no álbum e não conta na grade do tempo", async () => {
    midia(db, "foto", { momento: doSabado });
    const id = album(db, "Álbum exclusivo", 1, [midia(db, "video", { momento: doSabado })]);
    expect(await topo(db, "")).toMatchObject({ linha: "1 foto", total: 1 });
    expect(await topo(db, `?album=${id}`)).toMatchObject({ linha: "1 vídeo", total: 1 });
  });

  test("dado um evento com todas as fotos em álbum exclusivo, quando a URL o pede, então o título é Fotos e o nome do evento não sai na resposta", async () => {
    const evento = inserir(
      db,
      "INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento reservado', '2099-08-23')",
    );
    album(db, "Álbum exclusivo", 1, [midia(db, "foto", { evento })]);
    const resposta = await topo(db, `?evento=${evento}`);
    expect(resposta).toMatchObject({ titulo: "Fotos", linha: "", total: 0 });
    expect(JSON.stringify(resposta.dados)).not.toContain("Evento reservado");
  });
});
