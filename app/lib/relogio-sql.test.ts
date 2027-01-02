// Testes no nível do SQL do ajuste de relógio. As funções puras são provadas em
// relogio.test.ts; aqui o que se prova é o que só o banco responde: como o
// GROUP BY junta câmera sem número de série e até onde o UPDATE do ajuste
// alcança. O banco é um SQLite em memória construído pelas PRÓPRIAS migrations
// do projeto, para o schema do teste não divergir do schema de verdade, com as
// FKs ligadas como o D1 as aplica.
//
// node:sqlite é do Node 22 (medido em 19/12/2026: roda dentro do vitest e passa
// no typecheck), não é dependência nova.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import {
  CONSULTA_CAMERAS,
  ajusteDaFoto,
  alcanceDoAjuste,
  apagarAjusteSql,
  atualizarHoras,
  gravarAjuste,
  type GrupoDeCamera,
} from "./relogio";
import { contarForaDeCamera, montarPrevia } from "./relogio.server";
import { SQL_RETAG } from "./retag.server";
import { horasDoRegistro } from "./upload";

function bancoDeTeste(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  return db;
}

// Edição sintética, com os quatro dias lógicos obrigatórios.
function plantarRetiro(db: DatabaseSync, id: number, slug: string) {
  db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (?, 'Recomeçar', ?, ?, ?, '2099-09-25', '2099-09-26', '2099-09-27', 1)`,
  ).run(id, id, slug, `${id}° de teste`);
}

let seq = 0;
function plantarFoto(
  db: DatabaseSync,
  foto: {
    retiroId: number;
    capturada: string | null;
    marca: string | null;
    modelo: string | null;
    serial?: string | null;
    tipo?: "foto" | "video";
  },
): number {
  // seq só serve para a chave do R2 ser única; o id devolvido é o do banco, que
  // recomeça do 1 a cada banco novo
  seq += 1;
  const { retiroId, capturada, marca, modelo } = foto;
  const inserida = db
    .prepare(
      `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em,
         capturada_em_arquivo, largura, altura, aparelho_marca, aparelho_modelo,
         aparelho_serial, manual, dia_manual)
       VALUES (?, ?, ?, ?, ?, 400, 300, ?, ?, ?, 0, NULL)`,
    )
    .run(
      retiroId,
      `_teste/fixo/originais/${seq}.jpg`,
      foto.tipo ?? "foto",
      capturada,
      capturada,
      marca,
      modelo,
      foto.serial ?? null,
    );
  return Number(inserida.lastInsertRowid);
}

// Momento sintético: o nome nunca sai de um cronograma real, e nenhum destes
// existe no banco local (conferido em 20/12/2026).
function plantarMomento(
  db: DatabaseSync,
  momento: { retiroId: number; nome: string; dia: string; inicio: string; fim: string },
): number {
  const inserido = db
    .prepare(
      `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(momento.retiroId, momento.nome, momento.dia, momento.inicio, momento.fim);
  return Number(inserido.lastInsertRowid);
}

describe("CONSULTA_CAMERAS", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
  });

  const cameras = (retiroId: number) =>
    db.prepare(CONSULTA_CAMERAS).all(retiroId) as unknown as GrupoDeCamera[];

  it("dadas duas fotos da mesma marca e modelo, as duas sem número de série, elas ficam na mesma câmera", () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: "Marca A", modelo: "Modelo 1" });
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 21:00:00", marca: "Marca A", modelo: "Modelo 1" });
    const lista = cameras(1);
    expect(lista).toHaveLength(1);
    expect(lista[0].n).toBe(2);
    expect(lista[0].primeira).toBe("2099-09-26 20:00:00");
    expect(lista[0].ultima).toBe("2099-09-26 21:00:00");
  });

  it("dado o mesmo modelo, uma foto com número de série e outra sem, são duas câmeras", () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: "Marca A", modelo: "Modelo 1" });
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 21:00:00", marca: "Marca A", modelo: "Modelo 1", serial: "S-1" });
    expect(cameras(1)).toHaveLength(2);
  });

  it("dada uma foto sem data, ela não entra em câmera nenhuma", () => {
    plantarFoto(db, { retiroId: 1, capturada: null, marca: "Marca A", modelo: "Modelo 1" });
    expect(cameras(1)).toEqual([]);
  });

  it("dada uma foto sem marca e sem modelo, ela não entra em câmera nenhuma", () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: null, modelo: null });
    expect(cameras(1)).toEqual([]);
  });

  it("dado um vídeo com marca e modelo, ele não entra em câmera nenhuma", () => {
    plantarFoto(db, { retiroId: 1, capturada: null, marca: "Marca A", modelo: "Modelo 1", tipo: "video" });
    expect(cameras(1)).toEqual([]);
  });

  it("dadas fotos de outra edição, elas não entram nas câmeras desta", () => {
    plantarRetiro(db, 2, "98-recomecar");
    plantarFoto(db, { retiroId: 2, capturada: "2099-09-26 20:00:00", marca: "Marca A", modelo: "Modelo 1" });
    expect(cameras(1)).toEqual([]);
    expect(cameras(2)).toHaveLength(1);
  });
});

describe("alcanceDoAjuste", () => {
  let db: DatabaseSync;
  // Seis linhas plantadas: desta câmera com data, desta câmera sem data, mesma
  // marca e modelo com número de série, outra câmera, outra edição, e uma de
  // número de série vazio (que o upload nunca grava, mas o índice único trata
  // como igual a nulo).
  let desta: number;
  let destaSemData: number;
  let comSerial: number;
  let outraCamera: number;
  let outraEdicao: number;

  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    plantarRetiro(db, 2, "98-recomecar");
    desta = plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:30:00", marca: "Marca A", modelo: "Modelo 1" });
    destaSemData = plantarFoto(db, { retiroId: 1, capturada: null, marca: "Marca A", modelo: "Modelo 1" });
    comSerial = plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:30:00", marca: "Marca A", modelo: "Modelo 1", serial: "S-1" });
    outraCamera = plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:30:00", marca: "Marca B", modelo: "Modelo 1" });
    outraEdicao = plantarFoto(db, { retiroId: 2, capturada: "2099-09-26 20:30:00", marca: "Marca A", modelo: "Modelo 1" });
  });

  const rodarAjuste = (minutos: number) => {
    const alcance = alcanceDoAjuste(1, { marca: "Marca A", modelo: "Modelo 1", serial: null });
    return db
      .prepare(
        `UPDATE fotos
            SET capturada_em = strftime('%Y-%m-%d %H:%M:%S', capturada_em_arquivo, ?)
          WHERE ${alcance.sql}`,
      )
      .run(`${minutos} minutes`, ...alcance.binds);
  };

  const horaDe = (id: number) =>
    (db.prepare("SELECT capturada_em, capturada_em_arquivo FROM fotos WHERE id = ?").get(id) as {
      capturada_em: string | null;
      capturada_em_arquivo: string | null;
    });

  it("o UPDATE do ajuste só alcança fotos desta edição, desta câmera e com hora no arquivo; as demais ficam iguais", () => {
    const mexidas = rodarAjuste(-720);
    expect(mexidas.changes).toBe(1);
    // a foto da câmera ajustada andou, e a hora do arquivo não mudou
    expect(horaDe(desta)).toEqual({
      capturada_em: "2099-09-26 08:30:00",
      capturada_em_arquivo: "2099-09-26 20:30:00",
    });
    // sem data no arquivo: nada a andar
    expect(horaDe(destaSemData).capturada_em).toBe(null);
    // mesma marca e modelo, mas com número de série: é outra câmera
    expect(horaDe(comSerial).capturada_em).toBe("2099-09-26 20:30:00");
    expect(horaDe(outraCamera).capturada_em).toBe("2099-09-26 20:30:00");
    expect(horaDe(outraEdicao).capturada_em).toBe("2099-09-26 20:30:00");
  });

  it("dado número de série nulo, a comparação com IS acha a foto (com = não acharia nenhuma)", () => {
    expect(rodarAjuste(-720).changes).toBe(1);
    const comIgual = db
      .prepare(
        `SELECT COUNT(*) AS n FROM fotos
          WHERE retiro_id = 1 AND aparelho_marca = 'Marca A'
            AND aparelho_modelo = 'Modelo 1' AND aparelho_serial = NULL`,
      )
      .get() as { n: number };
    expect(comIgual.n).toBe(0);
  });

  it("dado um ajuste refeito, a hora nova sai da hora do arquivo, e não da corrigida antes", () => {
    rodarAjuste(-720);
    rodarAjuste(-60);
    expect(horaDe(desta).capturada_em).toBe("2099-09-26 19:30:00");
  });

  it("dado um vídeo da mesma câmera com hora no arquivo, o ajuste não o alcança", () => {
    const video = plantarFoto(db, { retiroId: 1, capturada: null, marca: "Marca A", modelo: "Modelo 1", tipo: "video" });
    db.prepare("UPDATE fotos SET capturada_em_arquivo = '2099-09-26 20:30:00' WHERE id = ?").run(video);
    expect(rodarAjuste(-720).changes).toBe(1);
    expect(horaDe(video).capturada_em).toBe(null);
  });

  it("dado um apelido de tabela, o alcance prefixa as colunas e a consulta com JOIN não fica ambígua", () => {
    const alcance = alcanceDoAjuste(1, { marca: "Marca A", modelo: "Modelo 1", serial: null }, "f");
    expect(alcance.sql).toContain("f.retiro_id = ?");
    const linhas = db
      .prepare(
        `SELECT f.id FROM fotos f
           LEFT JOIN momentos m ON m.id = f.momento_id
           LEFT JOIN eventos e ON e.id = f.evento_id
          WHERE ${alcance.sql}`,
      )
      .all(...alcance.binds) as { id: number }[];
    expect(linhas.map((l) => l.id)).toEqual([desta]);
  });

  it("dada uma câmera com número de série, o ajuste dela não alcança a câmera sem número de série", () => {
    const alcance = alcanceDoAjuste(1, { marca: "Marca A", modelo: "Modelo 1", serial: "S-1" });
    const mexidas = db
      .prepare(
        `UPDATE fotos
            SET capturada_em = strftime('%Y-%m-%d %H:%M:%S', capturada_em_arquivo, ?)
          WHERE ${alcance.sql}`,
      )
      .run("-720 minutes", ...alcance.binds);
    expect(mexidas.changes).toBe(1);
    expect(horaDe(comSerial).capturada_em).toBe("2099-09-26 08:30:00");
    expect(horaDe(desta).capturada_em).toBe("2099-09-26 20:30:00");
  });
});

describe("foto nova de uma câmera já ajustada", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    db.prepare(
      `INSERT INTO ajustes_relogio (retiro_id, aparelho_marca, aparelho_modelo,
         aparelho_serial, minutos, origem, referencia_lida, referencia_certa, criado_em)
       VALUES (1, 'Marca A', 'Modelo 1', NULL, -720, 'foto',
         '2099-09-27 09:54:37', '2099-09-26 21:54:00', '2099-12-19 18:40:00')`,
    ).run();
  });

  const ajustes = () =>
    db.prepare(
      `SELECT aparelho_marca, aparelho_modelo, aparelho_serial, minutos, origem,
              referencia_lida, referencia_certa, criado_em
         FROM ajustes_relogio WHERE retiro_id = 1`,
    ).all() as unknown as Parameters<typeof ajusteDaFoto>[0];

  // O mesmo INSERT que o gravar do upload faz, com as duas horas.
  const subir = (lidaEm: string | null, marca: string | null, modelo: string | null) => {
    const minutos = ajusteDaFoto(ajustes(), marca, modelo, null);
    const horas = horasDoRegistro(lidaEm, minutos);
    const inserida = db
      .prepare(
        `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em,
           capturada_em_arquivo, largura, altura, aparelho_marca, aparelho_modelo,
           aparelho_serial, manual, dia_manual)
         VALUES (1, ?, 'foto', ?, ?, 400, 300, ?, ?, NULL, 0, NULL)`,
      )
      .run(`_teste/fixo/originais/nova-${lidaEm ?? "sem"}-${marca ?? "sem"}.jpg`,
        horas.corrigida, horas.arquivo, marca, modelo);
    return db
      .prepare("SELECT capturada_em, capturada_em_arquivo FROM fotos WHERE id = ?")
      .get(Number(inserida.lastInsertRowid)) as {
        capturada_em: string | null;
        capturada_em_arquivo: string | null;
      };
  };

  it("dada uma câmera com ajuste de 12 h para trás, quando uma foto nova dela sobe, capturada_em_arquivo guarda a hora do EXIF e capturada_em guarda a corrigida", () => {
    expect(subir("2099-09-27 09:54:37", "Marca A", "Modelo 1")).toEqual({
      capturada_em: "2099-09-26 21:54:37",
      capturada_em_arquivo: "2099-09-27 09:54:37",
    });
  });

  it("dada uma foto de outra câmera, as duas horas ficam iguais à do EXIF", () => {
    expect(subir("2099-09-27 09:54:37", "Marca B", "Modelo 1")).toEqual({
      capturada_em: "2099-09-27 09:54:37",
      capturada_em_arquivo: "2099-09-27 09:54:37",
    });
  });

  it("dada uma foto sem data, as duas colunas ficam nulas mesmo com a câmera ajustada", () => {
    expect(subir(null, "Marca A", "Modelo 1")).toEqual({
      capturada_em: null,
      capturada_em_arquivo: null,
    });
  });
});

// O que só o banco responde sobre a linha do ajuste: um por câmera por edição,
// com o vazio do número de série contando como nulo, e a remoção achando a
// câmera sem número de série. O índice único da 0008 usa IFNULL justamente
// porque no SQLite NULL não conflita com NULL num UNIQUE.
describe("gravarAjuste e apagarAjusteSql", () => {
  let db: DatabaseSync;
  const SEM_SERIAL = { marca: "MarcaX", modelo: "ModeloY", serial: null };
  const COM_SERIAL = { marca: "MarcaX", modelo: "ModeloY", serial: "SN-1" };
  const DADOS = {
    minutos: -720,
    origem: "foto" as const,
    referenciaLida: "2099-09-27 09:54:37",
    referenciaCerta: "2099-09-26 21:54:00",
    criadoEm: "2099-12-19 19:00:00",
  };

  function rodar(f: { sql: string; binds: (string | number | null)[] }) {
    db.prepare(f.sql).run(...f.binds);
  }

  function ajustes() {
    return db
      .prepare("SELECT aparelho_serial, minutos, origem FROM ajustes_relogio ORDER BY id")
      .all() as { aparelho_serial: string | null; minutos: number; origem: string }[];
  }

  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    plantarRetiro(db, 2, "98-recomecar");
  });

  it("dada uma câmera sem número de série gravada duas vezes, fica uma linha só, com o valor novo", () => {
    rodar(gravarAjuste(1, SEM_SERIAL, DADOS));
    rodar(gravarAjuste(1, SEM_SERIAL, { ...DADOS, minutos: -704, origem: "camera" }));
    expect(ajustes()).toEqual([
      { aparelho_serial: null, minutos: -704, origem: "camera" },
    ]);
  });

  it("dada a mesma marca e modelo, uma com número de série e outra sem, são duas linhas", () => {
    rodar(gravarAjuste(1, SEM_SERIAL, DADOS));
    rodar(gravarAjuste(1, COM_SERIAL, { ...DADOS, minutos: 60 }));
    expect(ajustes()).toHaveLength(2);
  });

  it("dada a mesma câmera em outra edição, o ajuste de uma não mexe no da outra", () => {
    rodar(gravarAjuste(1, SEM_SERIAL, DADOS));
    rodar(gravarAjuste(2, SEM_SERIAL, { ...DADOS, minutos: 15 }));
    expect(ajustes().map((a) => a.minutos)).toEqual([-720, 15]);
  });

  it("dada uma câmera sem número de série, a remoção acha a linha (com = não acharia nenhuma)", () => {
    rodar(gravarAjuste(1, SEM_SERIAL, DADOS));
    rodar(apagarAjusteSql(1, SEM_SERIAL));
    expect(ajustes()).toEqual([]);
  });

  it("dada uma câmera com número de série, a remoção não leva junto a câmera sem número de série", () => {
    rodar(gravarAjuste(1, SEM_SERIAL, DADOS));
    rodar(gravarAjuste(1, COM_SERIAL, { ...DADOS, minutos: 60 }));
    rodar(apagarAjusteSql(1, COM_SERIAL));
    expect(ajustes()).toEqual([
      { aparelho_serial: null, minutos: -720, origem: "foto" },
    ]);
  });

  it("dado o UPDATE das horas, ele sai da hora do arquivo e não da corrigida de antes", () => {
    const foto = plantarFoto(db, {
      retiroId: 1,
      capturada: "2099-09-27 09:54:37",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    // um ajuste anterior já deixou a hora corrigida 12 h atrás da do arquivo: o
    // UPDATE novo tem que ignorar essa e partir de novo da hora do arquivo
    db.prepare("UPDATE fotos SET capturada_em = ? WHERE id = ?").run(
      "2099-09-26 21:54:37",
      foto,
    );
    const f = atualizarHoras(1, SEM_SERIAL, -704);
    db.prepare(f.sql).run(...f.binds);
    const linha = db
      .prepare("SELECT capturada_em, capturada_em_arquivo FROM fotos WHERE id = ?")
      .get(foto) as { capturada_em: string; capturada_em_arquivo: string };
    expect(linha.capturada_em).toBe("2099-09-26 22:10:37");
    expect(linha.capturada_em_arquivo).toBe("2099-09-27 09:54:37");
  });
});

// Adaptador fino de node:sqlite para a fatia de D1Database que relogio.server.ts
// usa (prepare().bind().all() e .first()): com ele a prévia inteira roda em
// teste, sem dependência nova (achado do Gemini, 19/12/2026).
function comoD1(db: DatabaseSync): D1Database {
  const prepare = (sql: string) => {
    let binds: unknown[] = [];
    const stmt = {
      bind: (...args: unknown[]) => {
        binds = args;
        return stmt;
      },
      all: async () => ({ results: db.prepare(sql).all(...(binds as never[])) }),
      first: async () => db.prepare(sql).get(...(binds as never[])) ?? null,
    };
    return stmt;
  };
  return { prepare } as unknown as D1Database;
}

describe("contarForaDeCamera", () => {
  let db: DatabaseSync;
  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
  });

  it("dadas foto sem data, vídeo e foto sem marca, cada uma entra em um grupo só", () => {
    plantarFoto(db, { retiroId: 1, capturada: null, marca: "MarcaX", modelo: "ModeloY" });
    plantarFoto(db, {
      retiroId: 1,
      capturada: null,
      marca: "MarcaX",
      modelo: "ModeloY",
      tipo: "video",
    });
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: null, modelo: null });
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 21:00:00", marca: "MarcaX", modelo: "ModeloY" });
    return expect(contarForaDeCamera(comoD1(db), 1)).resolves.toEqual({
      semData: 1,
      videos: 1,
      semAparelho: 1,
    });
  });

  it("dada uma edição sem foto nenhuma, os três grupos vêm zerados", () => {
    return expect(contarForaDeCamera(comoD1(db), 2)).resolves.toEqual({
      semData: 0,
      videos: 0,
      semAparelho: 0,
    });
  });
});

describe("montarPrevia", () => {
  let db: DatabaseSync;
  const CAMERA = { marca: "MarcaX", modelo: "ModeloY", serial: null };
  const AGORA = new Date("2099-12-19T22:06:18Z");
  const DADOS = {
    minutos: -720,
    origem: "foto" as const,
    referenciaLida: "2099-09-27 09:54:37",
    referenciaCerta: "2099-09-26 21:54:00",
    criadoEm: "2099-12-19 19:00:00",
  };

  function pedido(extra: Record<string, unknown> = {}) {
    return {
      camera: CAMERA,
      acao: "camera" as const,
      foto: null,
      data: "2099-12-19",
      hora: "18:06",
      ...extra,
    };
  }

  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
  });

  it("dada uma data que não existe no calendário na referência da confirmação, a prévia recusa em vez de rolar para o mês seguinte", async () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: "MarcaX", modelo: "ModeloY" });
    const r = await montarPrevia(comoD1(db), 1, pedido({ referenciaCerta: "2099-02-30 12:00:00" }), AGORA);
    expect(r).toEqual({ ok: false, recusa: { motivo: "formulario" } });
  });

  it("dada uma data impossível na referência da confirmação, a prévia recusa em vez de estourar", async () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: "MarcaX", modelo: "ModeloY" });
    const r = await montarPrevia(comoD1(db), 1, pedido({ referenciaCerta: "2099-99-99 99:99:99" }), AGORA);
    expect(r).toEqual({ ok: false, recusa: { motivo: "formulario" } });
  });

  it("dada uma hora impossível na referência da confirmação, a prévia recusa", async () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: "MarcaX", modelo: "ModeloY" });
    const r = await montarPrevia(comoD1(db), 1, pedido({ referenciaCerta: "2099-12-19 25:00:00" }), AGORA);
    expect(r).toEqual({ ok: false, recusa: { motivo: "formulario" } });
  });

  it("dada a referência que a prévia usou, a conta sai dela e não do relógio do servidor", async () => {
    plantarFoto(db, { retiroId: 1, capturada: "2099-09-26 20:00:00", marca: "MarcaX", modelo: "ModeloY" });
    const r = await montarPrevia(comoD1(db), 1, pedido({ referenciaCerta: "2099-12-19 20:06:18" }), AGORA);
    if (!r.ok || r.semFoto) throw new Error("a prévia tinha que sair");
    // 18:06 lida contra 20:06 certa: 2 h para a frente, e não as 4 h que a hora
    // de agora do servidor daria
    expect(r.previa.minutos).toBe(120);
    expect(r.referenciaCerta).toBe("2099-12-19 20:06:18");
  });

  it("dado o ajuste trocado entre a prévia e a confirmação de uma câmera sem foto, a assinatura muda", async () => {
    const sql = gravarAjuste(1, CAMERA, DADOS);
    db.prepare(sql.sql).run(...sql.binds);
    const antes = await montarPrevia(comoD1(db), 1, pedido({ acao: "tirar" }), AGORA);
    const outro = gravarAjuste(1, CAMERA, { ...DADOS, minutos: 60, criadoEm: "2099-12-19 19:30:00" });
    db.prepare(outro.sql).run(...outro.binds);
    const depois = await montarPrevia(comoD1(db), 1, pedido({ acao: "tirar" }), AGORA);
    if (!antes.ok || !depois.ok) throw new Error("as duas prévias tinham que sair");
    expect(depois.assinatura).not.toBe(antes.assinatura);
  });

  it("dada uma foto que é vídeo, escolhê-la recusa como foto de outra câmera", async () => {
    const video = plantarFoto(db, {
      retiroId: 1,
      capturada: "2099-09-26 20:00:00",
      marca: "MarcaX",
      modelo: "ModeloY",
      tipo: "video",
    });
    const { arquivo_r2 } = db.prepare("SELECT arquivo_r2 FROM fotos WHERE id = ?").get(video)!;
    const r = await montarPrevia(
      comoD1(db),
      1,
      pedido({ acao: "foto", foto: arquivo_r2, referenciaCerta: null }),
      AGORA,
    );
    expect(r).toEqual({
      ok: false,
      recusa: { motivo: "foto-de-outra-camera", camera: "MarcaX ModeloY" },
    });
  });
});

describe("limite da data de captura no UPDATE do ajuste", () => {
  let db: DatabaseSync;
  const CAMERA = { marca: "MarcaX", modelo: "ModeloY", serial: null };

  function rodar(minutos: number) {
    const f = atualizarHoras(1, CAMERA, minutos);
    db.prepare(f.sql).run(...f.binds);
  }

  function horas(id: number) {
    return db
      .prepare("SELECT capturada_em, capturada_em_arquivo FROM fotos WHERE id = ?")
      .get(id) as { capturada_em: string | null; capturada_em_arquivo: string };
  }

  beforeEach(() => {
    db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
  });

  it("dada uma foto de 01/01/1970 00:30, o ajuste de 12 h para trás grava data nula, e não 1969", () => {
    const id = plantarFoto(db, {
      retiroId: 1,
      capturada: "1970-01-01 00:30:00",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    rodar(-720);
    expect(horas(id)).toEqual({
      capturada_em: null,
      capturada_em_arquivo: "1970-01-01 00:30:00",
    });
  });

  it("dada uma foto de 31/12/9999 23:30, o ajuste de 12 h para a frente grava data nula", () => {
    const id = plantarFoto(db, {
      retiroId: 1,
      capturada: "9999-12-31 23:30:00",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    rodar(720);
    expect(horas(id).capturada_em).toBeNull();
  });

  it("dada a foto que ficou sem data, um ajuste que a traz de volta para dentro do limite devolve a data a ela", () => {
    const id = plantarFoto(db, {
      retiroId: 1,
      capturada: "1970-01-01 00:30:00",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    rodar(-720);
    expect(horas(id).capturada_em).toBeNull();
    rodar(60);
    expect(horas(id).capturada_em).toBe("1970-01-01 01:30:00");
  });

  it("dada a foto que ficou sem data, tirar o ajuste a devolve à hora do arquivo", () => {
    const id = plantarFoto(db, {
      retiroId: 1,
      capturada: "1970-01-01 00:30:00",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    rodar(-720);
    rodar(0);
    expect(horas(id).capturada_em).toBe("1970-01-01 00:30:00");
  });

  it("dada uma foto do retiro na mesma câmera, o limite não mexe na hora dela", () => {
    const id = plantarFoto(db, {
      retiroId: 1,
      capturada: "2099-09-27 09:54:37",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    rodar(-720);
    expect(horas(id).capturada_em).toBe("2099-09-26 21:54:37");
  });
});

// Item 1 da conferência do Pedro (20/12/2026): o nome de cada destino vem do
// cronograma pelo mesmo caminho que monta a prévia, e não de uma consulta à
// parte na rota.
describe("montarPrevia: nomes dos destinos", () => {
  const CAMERA = { marca: "MarcaX", modelo: "ModeloY", serial: null };
  const AGORA = new Date("2099-12-19T22:06:18Z");

  it("dada uma prévia que leva fotos a um momento, o resultado traz o nome daquele momento", async () => {
    const db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    const momentoId = plantarMomento(db, {
      retiroId: 1,
      nome: "Momento Alfa",
      dia: "2099-09-26",
      inicio: "2099-09-26 20:00:00",
      fim: "2099-09-26 22:00:00",
    });
    plantarFoto(db, {
      retiroId: 1,
      capturada: "2099-09-26 19:00:00",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    const r = await montarPrevia(
      comoD1(db),
      1,
      {
        camera: CAMERA,
        acao: "camera",
        foto: null,
        data: "2099-12-19",
        hora: "18:06",
        referenciaCerta: "2099-12-19 20:06:18",
      },
      AGORA,
    );
    if (!r.ok || r.semFoto) throw new Error("a prévia tinha que sair");
    expect(r.previa.entraEmMomento).toEqual([{ momentoId, fotos: 1 }]);
    expect(r.nomes.momentos[momentoId]).toBe("Momento Alfa");
  });

  it("dada uma prévia que leva fotos a um evento da Preparação, o resultado traz o nome daquele evento", async () => {
    const db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    const inserido = db
      .prepare("INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento Alfa', '2099-09-10')")
      .run();
    const eventoId = Number(inserido.lastInsertRowid);
    plantarFoto(db, {
      retiroId: 1,
      capturada: "2099-09-11 10:00:00",
      marca: "MarcaX",
      modelo: "ModeloY",
    });
    const r = await montarPrevia(
      comoD1(db),
      1,
      {
        camera: CAMERA,
        acao: "camera",
        foto: null,
        data: "2099-12-20",
        hora: "20:06",
        referenciaCerta: "2099-12-19 20:06:18",
      },
      AGORA,
    );
    if (!r.ok || r.semFoto) throw new Error("a prévia tinha que sair");
    expect(r.previa.entraNaPreparacao).toEqual([{ eventoId, fotos: 1 }]);
    expect(r.nomes.eventos[eventoId]).toBe("Evento Alfa");
  });
});

// Achado do CodeRabbit no PR #17, terceiro ciclo: o re-tag lê as fotos de uma
// edição e grava depois, por id. O SQLite reusa o id da última linha apagada,
// então, entre a leitura e a escrita, o id lido pode ter passado a uma foto
// nova, até de outra edição. A edição e a hora na condição limitam o alcance.
describe("SQL_RETAG: até onde a escrita do re-tag alcança", () => {
  it("dada uma foto de outra edição com o id que o re-tag calculou, a escrita não a alcança", () => {
    const db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    plantarRetiro(db, 2, "98-recomecar");
    const daOutra = plantarFoto(db, {
      retiroId: 2,
      capturada: "2099-09-26 10:00:00",
      marca: "MarcaTeste",
      modelo: "ModeloTeste",
    });
    const momento = plantarMomento(db, {
      retiroId: 1,
      nome: "Momento Alfa",
      dia: "2099-09-26",
      inicio: "2099-09-26 09:00:00",
      fim: "2099-09-26 12:00:00",
    });
    // a escrita sai do re-tag da edição 1, com o id que agora é da edição 2
    const fora = db.prepare(SQL_RETAG).run(momento, null, daOutra, 1, "2099-09-26 10:00:00");
    expect(fora.changes).toBe(0);
    const linha = db
      .prepare("SELECT momento_id FROM fotos WHERE id = ?")
      .get(daOutra) as { momento_id: number | null };
    expect(linha.momento_id).toBeNull();
  });

  it("dada uma foto da própria edição, a escrita só alcança se a hora é a que o re-tag leu", () => {
    const db = bancoDeTeste();
    plantarRetiro(db, 1, "99-recomecar");
    const propria = plantarFoto(db, {
      retiroId: 1,
      capturada: "2099-09-26 10:00:00",
      marca: "MarcaTeste",
      modelo: "ModeloTeste",
    });
    const momento = plantarMomento(db, {
      retiroId: 1,
      nome: "Momento Alfa",
      dia: "2099-09-26",
      inicio: "2099-09-26 09:00:00",
      fim: "2099-09-26 12:00:00",
    });
    const gravar = (hora: string) =>
      db.prepare(SQL_RETAG).run(momento, null, propria, 1, hora).changes;
    expect(gravar("2099-09-26 11:00:00")).toBe(0);
    expect(gravar("2099-09-26 10:00:00")).toBe(1);
  });
});
