// A 0009 recria a tabela momentos, e o DROP TABLE dispara o ON DELETE SET NULL de
// fotos.momento_id: sem a guarda do arquivo, toda foto se solta do momento, e a colocada
// à mão não volta mais, porque o re-tag não toca nela. É o que estes testes seguram.
//
// O banco é um SQLite em memória construído pelas PRÓPRIAS migrations, como em
// relogio-sql.test.ts: até a 0008, com o que foi plantado, e só então a 0009. Dados 100%
// sintéticos, com datas de 2099.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";

const PASTA = join(process.cwd(), "migrations");

// Cada arquivo numa transação, como o D1 roda: ou entra inteiro, ou não entra.
function aplicar(db: DatabaseSync, quais: (arquivo: string) => boolean) {
  const arquivos = readdirSync(PASTA).filter((f) => f.endsWith(".sql")).sort();
  for (const arquivo of arquivos.filter(quais)) {
    db.exec("BEGIN");
    db.exec(readFileSync(join(PASTA, arquivo), "utf8"));
    db.exec("COMMIT");
  }
}

const aplicar0009 = (db: DatabaseSync) => aplicar(db, (f) => f.startsWith("0009_"));

function bancoNa0008(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  aplicar(db, (f) => f < "0009");
  db.exec(`
    INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3)
    VALUES (1, 'Recomeçar', 99, '99-teste', '99° de teste',
            '2099-09-25', '2099-09-26', '2099-09-27');

    INSERT INTO momentos (id, retiro_id, dia, inicio, fim, nome, musica) VALUES
      (11, 1, '2099-09-26', '2099-09-26 18:35:00', '2099-09-26 19:15:00', 'Karaokê', 'Música A'),
      (12, 1, '2099-09-26', '2099-09-26 19:15:00', '2099-09-26 19:45:00', 'Fantoches', NULL),
      (13, 1, '2099-09-26', '2099-09-26 19:45:00', '2099-09-26 20:30:00', 'Peteca', NULL);

    INSERT INTO eventos (id, retiro_id, nome, data) VALUES (5, 1, 'Evento de teste', '2099-08-23');

    -- 1 e 2, pelo motor; 3 e 4, à mão num momento; 5, à mão só no dia; 6, num horário sem
    -- momento; 7, de evento; 8, sem data
    INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, capturada_em, momento_id, evento_id,
                       manual, dia_manual, largura, altura) VALUES
      (1, 1, 'm-1.jpg', 'foto',  '2099-09-26 18:40:00', 11,   NULL, 0, NULL,    400, 300),
      (2, 1, 'm-2.jpg', 'foto',  '2099-09-26 19:20:00', 12,   NULL, 0, NULL,    400, 300),
      (3, 1, 'm-3.mp4', 'video', NULL,                  11,   NULL, 1, 'dia-2', 400, 300),
      (4, 1, 'm-4.jpg', 'foto',  '2099-09-26 10:00:00', 13,   NULL, 1, 'dia-2', 400, 300),
      (5, 1, 'm-5.jpg', 'foto',  NULL,                  NULL, NULL, 1, 'dia-3', 400, 300),
      (6, 1, 'm-6.jpg', 'foto',  '2099-09-26 03:00:00', NULL, NULL, 0, NULL,    400, 300),
      (7, 1, 'm-7.jpg', 'foto',  '2099-08-23 10:00:00', NULL, 5,    0, NULL,    400, 300),
      (8, 1, 'm-8.jpg', 'foto',  NULL,                  NULL, NULL, 0, NULL,    400, 300);

    INSERT INTO albuns (id, retiro_id, nome) VALUES (1, 1, 'Álbum de teste');
    INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (1, 4, 0), (1, 1, 1), (1, 6, 2);
  `);
  return db;
}

const ler = (db: DatabaseSync, sql: string) => db.prepare(sql).all().map((l) => ({ ...l }));

// Um momento novo, sem dizer o id, como o site cria. colunas troca o que o teste quer mudar.
type Valor = string | number | null | Uint8Array;
function criar(db: DatabaseSync, colunas: Record<string, Valor> = {}): number {
  const linha: Record<string, Valor> = {
    retiro_id: 1,
    nome: "Truco",
    dia: "2099-09-26",
    inicio: "2099-09-26 21:00:00",
    fim: "2099-09-26 21:30:00",
    ...colunas,
  };
  const nomes = Object.keys(linha);
  const criado = db
    .prepare(
      `INSERT INTO momentos (${nomes.join(", ")}) VALUES (${nomes.map(() => "?").join(", ")})`,
    )
    .run(...Object.values(linha));
  return Number(criado.lastInsertRowid);
}

describe("0009: momentos ao mesmo tempo, e id que não volta", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = bancoNa0008();
    aplicar0009(db);
  });

  it("dado o último momento excluído, quando outro é criado, então o id é novo", () => {
    db.exec("DELETE FROM momentos WHERE id = 13");
    expect(criar(db)).toBe(14);
  });

  // Os dois caem se a guarda sair do arquivo, com a lista vazia. As do motor o re-tag
  // refaz depois; as colocadas à mão se perderiam para sempre.
  it.each([
    ["do motor", 0, [{ foto: 1, momento: 11 }, { foto: 2, momento: 12 }]],
    ["à mão", 1, [{ foto: 3, momento: 11 }, { foto: 4, momento: 13 }]],
  ])("dadas fotos %s em momentos, então cada uma continua onde estava", (_, manual, pares) => {
    const lidos = ler(
      db,
      `SELECT id AS foto, momento_id AS momento FROM fotos
       WHERE momento_id IS NOT NULL AND manual = ${manual} ORDER BY id`,
    );
    expect(lidos).toEqual(pares);
  });

  // Tudo o que já existia, lido no banco que passou pela 0009 e no que parou na 0008.
  it.each([
    ["as fotos", "* FROM fotos ORDER BY id", 8],
    ["os álbuns", "* FROM album_fotos ORDER BY ordem", 3],
    ["os momentos", "id, retiro_id, nome, dia, inicio, fim, musica FROM momentos ORDER BY id", 3],
  ])("dado o que havia antes, então %s ficam iguais, coluna por coluna", (_, colunas, quantos) => {
    const sql = `SELECT ${colunas}`;
    const depois = ler(db, sql);
    expect(depois).toHaveLength(quantos);
    expect(depois).toEqual(ler(bancoNa0008(), sql));
  });

  it("dada a tabela recriada, então não sobra tabela provisória nem chave solta", () => {
    const tabelas = "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name";
    expect(ler(db, tabelas).map((l) => l.name)).toEqual(
      // sqlite_sequence é do próprio SQLite: é onde o AUTOINCREMENT guarda o último id
      [...ler(bancoNa0008(), tabelas).map((l) => l.name), "sqlite_sequence"].sort(),
    );
    expect(ler(db, "PRAGMA foreign_key_check")).toEqual([]);
  });

  it("dados momentos que já existiam, então todos ficam na fila e recebem as fotos", () => {
    const lidos = ler(db, "SELECT id, ao_mesmo_tempo, recebe_fotos FROM momentos ORDER BY id");
    expect(lidos).toEqual([
      { id: 11, ao_mesmo_tempo: 0, recebe_fotos: 1 },
      { id: 12, ao_mesmo_tempo: 0, recebe_fotos: 1 },
      { id: 13, ao_mesmo_tempo: 0, recebe_fotos: 1 },
    ]);
  });

  it("dado um momento na fila que não recebe, então recusa; do lado, aceita os dois", () => {
    expect(() => criar(db, { ao_mesmo_tempo: 0, recebe_fotos: 0 })).toThrow("CHECK constraint");
    expect(() => criar(db, { ao_mesmo_tempo: 1, recebe_fotos: 0 })).not.toThrow();
    expect(() => criar(db, { ao_mesmo_tempo: 1, recebe_fotos: 1 })).not.toThrow();
  });

  it.each([
    ["ao_mesmo_tempo 2", { ao_mesmo_tempo: 2 }, "CHECK constraint"],
    ["recebe_fotos 2", { ao_mesmo_tempo: 1, recebe_fotos: 2 }, "CHECK constraint"],
    ["ao_mesmo_tempo vazio", { ao_mesmo_tempo: null }, "NOT NULL constraint"],
    ["recebe_fotos vazio", { ao_mesmo_tempo: 1, recebe_fotos: null }, "NOT NULL constraint"],
  ])("dado %s, então o banco recusa", (_, colunas, recusa) => {
    expect(() => criar(db, colunas)).toThrow(recusa);
  });

  // As travas que a tabela já tinha, e que uma tabela recriada perde sem avisar.
  it.each([
    ["momento sem nome", { nome: null }, "NOT NULL constraint"],
    ["nome que não é texto", { nome: new Uint8Array([1]) }, "cannot store BLOB"],
    ["dia fora do formato", { dia: "2099-9-26" }, "CHECK constraint"],
    ["início sem os segundos", { inicio: "2099-09-26 21:00" }, "CHECK constraint"],
    ["fim com T no meio", { fim: "2099-09-26T21:30:00" }, "CHECK constraint"],
    ["fim igual ao início", { fim: "2099-09-26 21:00:00" }, "CHECK constraint"],
    ["retiro que não existe", { retiro_id: 2 }, "FOREIGN KEY constraint"],
  ])("dado %s, então o banco continua recusando", (_, colunas, recusa) => {
    expect(() => criar(db, colunas)).toThrow(recusa);
  });

  it("dado um retiro excluído, então os momentos saem junto", () => {
    db.exec("DELETE FROM fotos; DELETE FROM retiros WHERE id = 1");
    expect(ler(db, "SELECT id FROM momentos")).toEqual([]);
  });

  it("dado um momento excluído, então as fotos se soltam, e a colocada à mão fica no dia", () => {
    db.exec("DELETE FROM momentos WHERE id = 11");
    expect(ler(db, "SELECT id, momento_id, dia_manual FROM fotos WHERE id <= 3")).toEqual([
      { id: 1, momento_id: null, dia_manual: null },
      { id: 2, momento_id: 12, dia_manual: null },
      { id: 3, momento_id: null, dia_manual: "dia-2" },
    ]);
  });

  it("dada a leitura dos momentos de um retiro em ordem de hora, então o índice serve", () => {
    const plano = ler(
      db,
      "EXPLAIN QUERY PLAN SELECT id FROM momentos WHERE retiro_id = 1 ORDER BY inicio",
    );
    // um passo só: com o índice sem a hora, viria outro, para ordenar
    expect(plano).toHaveLength(1);
    expect(plano[0].detail).toContain("idx_momentos_retiro_inicio (retiro_id=?)");
  });
});
