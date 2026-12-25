// O Geral de um dia, no nível do SQL: a grade com ?dia= e ?momento=geral juntos,
// que a tela de apagar foto do admin usa para achar a foto que só tem o dia (na
// página pública, desde dezembro de 2026, o Geral vale só sem dia). Aqui se prova,
// com linhas de verdade e com a própria consulta dela, que a grade traz o que se conta
// na mão: entram a Geral herdada pela faixa do dia, a foto colocada à mão só no dia e a
// de álbum exclusivo, porque quem apaga vê tudo; ficam fora a foto de evento, a Geral
// de outro dia e a que não tem data nenhuma.
//
// O banco é um SQLite em memória construído pelas PRÓPRIAS migrations, como em
// turnos-sql.test.ts (node:sqlite é do Node 22, não é dependência nova).
// Dados 100% sintéticos: datas de 2099, nomes de momento inventados.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { consultaAcervoAdmin } from "./acervo-admin.server";
import { faixasDosDias } from "./faixas";
import { diasDoRetiro, type MomentoDoFiltro } from "./galeria";
import { SQL_MOMENTOS_DO_RETIRO } from "./retiro-publico.server";

const RETIRO = {
  data_pre: null,
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
};
const DIAS = diasDoRetiro(RETIRO);
const DIA2 = "2099-09-26";
const DIA3 = "2099-09-27";

function bancoDeTeste(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (1, 'Recomeçar', 99, '99-teste', '99° de teste', ?, ?, ?, 1)`,
  ).run(RETIRO.data_dia1, RETIRO.data_dia2, RETIRO.data_dia3);
  return db;
}

function plantarMomento(db: DatabaseSync, nome: string, dia: string, hora: string) {
  db.prepare(
    `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim)
     VALUES (1, ?, ?, ?, ?)`,
  ).run(nome, dia, `${dia} ${hora}`, `${dia} 23:00:00`);
}

let seq = 0;
function plantarFoto(
  db: DatabaseSync,
  foto: {
    capturada?: string | null;
    momentoId?: number | null;
    eventoId?: number | null;
    diaManual?: string | null;
  },
): number {
  seq += 1;
  const manual = foto.diaManual ? 1 : 0;
  const r = db
    .prepare(
      `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em,
         capturada_em_arquivo, momento_id, evento_id, largura, altura, manual,
         dia_manual)
       VALUES (1, ?, 'foto', ?, ?, ?, ?, 400, 300, ?, ?)`,
    )
    .run(
      `_teste/fixo/originais/geral-${seq}.jpg`,
      foto.capturada ?? null,
      foto.capturada ?? null,
      foto.momentoId ?? null,
      foto.eventoId ?? null,
      manual,
      foto.diaManual ?? null,
    );
  return Number(r.lastInsertRowid);
}

function cronograma(db: DatabaseSync): MomentoDoFiltro[] {
  return db.prepare(SQL_MOMENTOS_DO_RETIRO).all(1) as unknown as MomentoDoFiltro[];
}

function faixas(db: DatabaseSync) {
  return faixasDosDias(
    DIAS.map((d) => d.data),
    cronograma(db),
  );
}

// O que a grade do apagar mostra, pela consulta dela.
function idsDaGrade(
  db: DatabaseSync,
  brutos: { dia?: string; momento?: string },
): number[] {
  const { de, binds } = consultaAcervoAdmin(1, brutos, faixas(db), DIAS);
  const linhas = db
    .prepare(`SELECT f.id ${de} ORDER BY f.id`)
    .all(...binds) as unknown as { id: number }[];
  return linhas.map((l) => l.id);
}

describe("Geral do dia, contra o banco", () => {
  let db: DatabaseSync;
  let ids: Record<string, number>;

  beforeEach(() => {
    db = bancoDeTeste();
    plantarMomento(db, "Momento do dia 2", DIA2, "09:00:00");
    plantarMomento(db, "Momento do dia 3", DIA3, "09:00:00");
    const momentoDoDia2 = (
      db.prepare(`SELECT id FROM momentos WHERE dia = ?`).get(DIA2) as { id: number }
    ).id;
    db.prepare(
      `INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento de teste', ?)`,
    ).run(DIA2);
    const evento = (
      db.prepare(`SELECT id FROM eventos WHERE retiro_id = 1`).get() as { id: number }
    ).id;

    ids = {
      comMomento: plantarFoto(db, {
        capturada: `${DIA2} 09:30:00`,
        momentoId: momentoDoDia2,
      }),
      geralNaFaixa: plantarFoto(db, { capturada: `${DIA2} 11:00:00` }),
      geralAMao: plantarFoto(db, { diaManual: "dia-2" }),
      deEvento: plantarFoto(db, { capturada: `${DIA2} 14:00:00`, eventoId: evento }),
      geralDoDia3: plantarFoto(db, { capturada: `${DIA3} 11:00:00` }),
      semData: plantarFoto(db, {}),
      exclusiva: plantarFoto(db, { capturada: `${DIA2} 12:00:00` }),
    };
    db.prepare(
      `INSERT INTO albuns (retiro_id, nome, exclusivo) VALUES (1, 'Partilhas', 1)`,
    ).run();
    const album = (
      db.prepare(`SELECT id FROM albuns WHERE retiro_id = 1`).get() as { id: number }
    ).id;
    db.prepare(`INSERT INTO album_fotos (album_id, foto_id) VALUES (?, ?)`).run(
      album,
      ids.exclusiva,
    );
  });

  test("a grade do dia 2 em Geral traz a herdada pela faixa, a colocada à mão só no dia e a de álbum exclusivo", () => {
    expect(idsDaGrade(db, { dia: "dia-2", momento: "geral" })).toEqual([
      ids.geralNaFaixa,
      ids.geralAMao,
      ids.exclusiva,
    ]);
  });

  test("dado um dia sem foto em Geral, então a grade dele vem vazia, mesmo com Geral em outro dia", () => {
    expect(idsDaGrade(db, { dia: "dia-1", momento: "geral" })).toEqual([]);
    expect(idsDaGrade(db, { dia: "dia-3", momento: "geral" })).toEqual([ids.geralDoDia3]);
  });

  test("foto de evento na data do dia não entra no Geral do dia", () => {
    expect(idsDaGrade(db, { dia: "dia-2", momento: "geral" })).not.toContain(
      ids.deEvento,
    );
  });

  test("foto em álbum exclusivo entra, porque quem apaga vê tudo", () => {
    expect(idsDaGrade(db, { dia: "dia-2", momento: "geral" })).toContain(ids.exclusiva);
    expect(idsDaGrade(db, { momento: "geral" })).toContain(ids.exclusiva);
  });

  test("foto sem data nenhuma fica fora do dia e só aparece em Geral sem dia", () => {
    expect(idsDaGrade(db, { dia: "dia-2", momento: "geral" })).not.toContain(
      ids.semData,
    );
    expect(idsDaGrade(db, { momento: "geral" })).toContain(ids.semData);
  });
});

// O cronograma da edição, rodado de verdade: retiro-publico.test.ts confere o
// texto da consulta, e aqui se confere o que ela devolve, porque um nome que só
// aparecesse no ORDER BY passaria pelo teste de texto sem chegar ao resultado.
describe("cronograma da edição, contra o banco", () => {
  test("dado o cronograma, então a consulta devolve id, nome, dia e início de cada momento, em ordem de início, só da edição pedida", () => {
    const db = bancoDeTeste();
    db.prepare(
      `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
         data_dia3, publicado)
       VALUES (2, 'Renascer', 98, '98-outro', '98° de teste', ?, ?, ?, 1)`,
    ).run(RETIRO.data_dia1, RETIRO.data_dia2, RETIRO.data_dia3);
    // cadastrados fora de ordem, para a ordem vir da consulta
    plantarMomento(db, "Momento do dia 3", DIA3, "09:00:00");
    plantarMomento(db, "Momento do dia 2", DIA2, "08:00:00");
    db.prepare(
      `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim)
       VALUES (2, 'Momento de outra edição', ?, ?, ?)`,
    ).run(DIA2, `${DIA2} 07:00:00`, `${DIA2} 07:30:00`);

    const linhas = cronograma(db);

    expect(linhas.map((l) => Object.keys(l).sort())).toEqual([
      ["dia", "id", "inicio", "nome"],
      ["dia", "id", "inicio", "nome"],
    ]);
    expect(linhas.map((l) => [l.nome, l.dia, l.inicio])).toEqual([
      ["Momento do dia 2", DIA2, `${DIA2} 08:00:00`],
      ["Momento do dia 3", DIA3, `${DIA3} 09:00:00`],
    ]);
    expect(linhas.every((l) => typeof l.id === "number")).toBe(true);
  });
});
