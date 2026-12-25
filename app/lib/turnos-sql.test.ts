// Turnos nas pastas no nível do SQL: a pasta do dia agrupa os momentos de
// SQL_MOMENTOS_DO_DIA por turnoDoMomento, e a grade filtra ?turno= pelo
// recorte de condicoesGrade. Aqui se prova, com linhas de verdade, que os dois
// caminhos contam as mesmas fotos, e o que fica fora dos turnos (foto sem
// momento, foto de evento, foto de álbum exclusivo).
//
// O banco é um SQLite em memória construído pelas PRÓPRIAS migrations, como em
// relogio-sql.test.ts (node:sqlite é do Node 22, não é dependência nova).
// Dados 100% sintéticos: datas de 2099, nomes de momento inventados.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { faixasDosDias } from "./faixas";
import {
  analisarFiltros,
  condicoesGrade,
  diasDoRetiro,
  type MomentoDoFiltro,
} from "./galeria";
import {
  DE_FOTOS,
  SQL_MOMENTOS_COM_FOTO_PUBLICA,
  SQL_MOMENTOS_DO_DIA,
} from "./retiro-publico.server";
import { agruparPorTurno, type Turno } from "./turnos";

const RETIRO = {
  data_pre: null,
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
};
const DIAS = diasDoRetiro(RETIRO);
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
     VALUES (1, 'Recomeçar', 99, '99-teste', '99° de teste', ?, ?, ?, 1)`,
  ).run(RETIRO.data_dia1, RETIRO.data_dia2, RETIRO.data_dia3);
  return db;
}

function plantarMomento(
  db: DatabaseSync,
  nome: string,
  inicio: string,
  fim: string,
  dia = DIA2,
): number {
  const r = db
    .prepare(
      `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim) VALUES (1, ?, ?, ?, ?)`,
    )
    .run(nome, dia, inicio, fim);
  return Number(r.lastInsertRowid);
}

let seq = 0;
function plantarFoto(
  db: DatabaseSync,
  foto: {
    capturada: string | null;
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
      `_teste/fixo/originais/turno-${seq}.jpg`,
      foto.capturada,
      foto.capturada,
      foto.momentoId ?? null,
      foto.eventoId ?? null,
      manual,
      foto.diaManual ?? null,
    );
  return Number(r.lastInsertRowid);
}

function colocarEmAlbum(db: DatabaseSync, fotoId: number, exclusivo: 0 | 1) {
  const nome = `Álbum ${exclusivo ? "exclusivo" : "aberto"}`;
  db.prepare(
    `INSERT OR IGNORE INTO albuns (retiro_id, nome, exclusivo) VALUES (1, ?, ?)`,
  ).run(nome, exclusivo);
  const album = db.prepare(`SELECT id FROM albuns WHERE nome = ?`).get(nome) as {
    id: number;
  };
  db.prepare(`INSERT INTO album_fotos (album_id, foto_id) VALUES (?, ?)`).run(
    album.id,
    fotoId,
  );
}

// O que a pasta do dia 2 mostra: os momentos com foto, agrupados por turno.
function pastaDoDia2(db: DatabaseSync) {
  const momentos = db.prepare(SQL_MOMENTOS_DO_DIA).all(1, DIA2) as unknown as {
    id: number;
    nome: string;
    inicio: string;
    total: number;
  }[];
  return agruparPorTurno("dia-2", DIA2, momentos);
}

// O que a grade mostra para a query dada: os ids, pelo mesmo caminho da rota.
function idsDaGrade(db: DatabaseSync, brutos: Record<string, string>): number[] {
  const momentos = db
    .prepare("SELECT dia, inicio FROM momentos WHERE retiro_id = 1")
    .all() as unknown as { dia: string; inicio: string }[];
  const faixas = faixasDosDias(
    DIAS.map((d) => d.data),
    momentos,
  );
  const comFoto = db
    .prepare(SQL_MOMENTOS_COM_FOTO_PUBLICA)
    .all(1) as unknown as MomentoDoFiltro[];
  const cond = condicoesGrade(analisarFiltros(brutos, DIAS, comFoto), faixas, DIAS);
  const onde = cond.sql ? ` AND ${cond.sql}` : "";
  const linhas = db
    .prepare(`SELECT f.id ${DE_FOTOS}${onde} ORDER BY f.id`)
    .all(1, ...cond.binds) as unknown as { id: number }[];
  return linhas.map((l) => l.id);
}

describe("turnos da pasta do dia e da grade, contra o banco", () => {
  let db: DatabaseSync;
  let ids: Record<string, number>;
  let momentos: Record<string, number>;

  beforeEach(() => {
    db = bancoDeTeste();
    momentos = {
      cedo: plantarMomento(db, "Momento Cedo", `${DIA2} 08:00:00`, `${DIA2} 09:00:00`),
      virada: plantarMomento(db, "Momento Virada", `${DIA2} 11:40:00`, `${DIA2} 12:50:00`),
      tarde: plantarMomento(db, "Momento Tarde", `${DIA2} 13:00:00`, `${DIA2} 17:50:00`),
      fimDeTarde: plantarMomento(db, "Momento Fim de Tarde", `${DIA2} 17:50:00`, `${DIA2} 19:00:00`),
      noite: plantarMomento(db, "Momento Noite", `${DIA2} 21:00:00`, `${DIA2} 23:59:00`),
      madrugada: plantarMomento(db, "Momento Madrugada", "2099-09-27 00:30:00", "2099-09-27 01:30:00"),
    };
    const evento = Number(
      db
        .prepare(`INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento X', ?)`)
        .run(DIA2).lastInsertRowid,
    );
    ids = {
      cedo: plantarFoto(db, { capturada: `${DIA2} 08:30:00`, momentoId: momentos.cedo }),
      virada1230: plantarFoto(db, { capturada: `${DIA2} 12:30:00`, momentoId: momentos.virada }),
      tardeA: plantarFoto(db, { capturada: `${DIA2} 14:00:00`, momentoId: momentos.tarde }),
      tardeB: plantarFoto(db, { capturada: `${DIA2} 15:00:00`, momentoId: momentos.tarde }),
      // à mão num momento: sem data, com o dia guardado
      maoNoMomento: plantarFoto(db, {
        capturada: null,
        momentoId: momentos.tarde,
        diaManual: "dia-2",
      }),
      // 18:30 cabe na janela antiga (17:50) e na nova (18:10)
      fimDeTarde: plantarFoto(db, { capturada: `${DIA2} 18:30:00`, momentoId: momentos.fimDeTarde }),
      noite: plantarFoto(db, { capturada: `${DIA2} 21:30:00`, momentoId: momentos.noite }),
      noiteExclusiva: plantarFoto(db, { capturada: `${DIA2} 21:40:00`, momentoId: momentos.noite }),
      noiteAlbumAberto: plantarFoto(db, { capturada: `${DIA2} 22:00:00`, momentoId: momentos.noite }),
      madrugada: plantarFoto(db, { capturada: "2099-09-27 00:45:00", momentoId: momentos.madrugada }),
      // Geral herdada: no buraco entre dois momentos, dentro da faixa do dia 2
      geralHerdada: plantarFoto(db, { capturada: `${DIA2} 12:55:00` }),
      maoSoNoDia: plantarFoto(db, { capturada: null, diaManual: "dia-2" }),
      evento: plantarFoto(db, { capturada: `${DIA2} 10:00:00`, eventoId: evento }),
    };
    colocarEmAlbum(db, ids.noiteExclusiva, 1);
    colocarEmAlbum(db, ids.noiteAlbumAberto, 0);
  });

  const grupo = (turno: Turno) => pastaDoDia2(db).find((g) => g.turno === turno)!;
  const turnoNaGrade = (turno: Turno) => idsDaGrade(db, { dia: "dia-2", turno });

  it("dado um momento de 11:40 a 12:50 com uma foto de 12:30, então a foto conta na Manhã e só na grade da manhã", () => {
    const manha = grupo("manha");
    expect(manha.momentos.map((m) => m.id)).toContain(momentos.virada);
    expect(manha.total).toBe(2);
    expect(turnoNaGrade("manha")).toContain(ids.virada1230);
    expect(turnoNaGrade("tarde")).not.toContain(ids.virada1230);
  });

  it("dado um momento cujo início muda de 17:50 para 18:10, quando a pasta é montada de novo, então ele está na Noite", () => {
    expect(grupo("tarde").momentos.map((m) => m.id)).toContain(momentos.fimDeTarde);
    db.prepare(`UPDATE momentos SET inicio = ? WHERE id = ?`).run(
      `${DIA2} 18:10:00`,
      momentos.fimDeTarde,
    );
    expect(grupo("tarde").momentos.map((m) => m.id)).not.toContain(momentos.fimDeTarde);
    expect(grupo("noite").momentos.map((m) => m.id)).toContain(momentos.fimDeTarde);
    expect(turnoNaGrade("noite")).toContain(ids.fimDeTarde);
    expect(turnoNaGrade("tarde")).not.toContain(ids.fimDeTarde);
  });

  it("dada uma foto à mão num momento, então ela conta no turno do momento e aparece na grade dele", () => {
    const tarde = grupo("tarde");
    expect(tarde.momentos.find((m) => m.id === momentos.tarde)!.total).toBe(3);
    expect(turnoNaGrade("tarde")).toContain(ids.maoNoMomento);
  });

  it("dadas uma foto à mão só no dia e uma Geral herdada, então ficam fora dos turnos e dentro de Todas as fotos do dia", () => {
    for (const turno of ["manha", "tarde", "noite"] as const) {
      expect(turnoNaGrade(turno)).not.toContain(ids.maoSoNoDia);
      expect(turnoNaGrade(turno)).not.toContain(ids.geralHerdada);
    }
    const dia = idsDaGrade(db, { dia: "dia-2" });
    expect(dia).toContain(ids.maoSoNoDia);
    expect(dia).toContain(ids.geralHerdada);
  });

  it("dada uma foto de evento na data do dia, então ela fica fora dos turnos", () => {
    for (const turno of ["manha", "tarde", "noite"] as const) {
      expect(turnoNaGrade(turno)).not.toContain(ids.evento);
    }
  });

  it("dada uma foto de momento num álbum exclusivo, então ela não conta no turno nem aparece na grade; em álbum aberto, conta", () => {
    const noite = grupo("noite");
    expect(noite.momentos.find((m) => m.id === momentos.noite)!.total).toBe(2);
    expect(turnoNaGrade("noite")).not.toContain(ids.noiteExclusiva);
    expect(turnoNaGrade("noite")).toContain(ids.noiteAlbumAberto);
  });

  it("para cada turno, o N do link (soma da pasta) é igual ao total da grade com ?dia= e ?turno=", () => {
    const grupos = pastaDoDia2(db);
    expect(grupos.map((g) => g.turno)).toEqual(["manha", "tarde", "noite"]);
    for (const g of grupos) {
      expect(turnoNaGrade(g.turno)).toHaveLength(g.total);
    }
    // manhã: cedo + 12:30; tarde: 2 + 1 à mão + 18:30; noite: 2 + madrugada
    expect(grupos.map((g) => g.total)).toEqual([2, 4, 3]);
  });

  it("dado ?turno=noite sem ?dia=, então a grade mostra o mesmo que sem o parâmetro", () => {
    expect(idsDaGrade(db, { turno: "noite" })).toEqual(idsDaGrade(db, {}));
  });
});

// Dia 1 é todo Noite: com um turno só não há faixa, e o turno do endereço cai em
// silêncio, qualquer que seja.
describe("dia 1 contra o banco", () => {
  const DIA1 = "2099-09-25";
  let db: DatabaseSync;
  let ids: Record<string, number>;

  beforeEach(() => {
    db = bancoDeTeste();
    const chegada = plantarMomento(db, "Momento Chegada", `${DIA1} 15:00:00`, `${DIA1} 16:00:00`, DIA1);
    const abertura = plantarMomento(db, "Momento Abertura", `${DIA1} 19:00:00`, `${DIA1} 21:00:00`, DIA1);
    const madrugada = plantarMomento(db, "Momento Madrugada", "2099-09-26 01:00:00", "2099-09-26 02:00:00", DIA1);
    ids = {
      chegada: plantarFoto(db, { capturada: `${DIA1} 15:30:00`, momentoId: chegada }),
      abertura: plantarFoto(db, { capturada: `${DIA1} 19:30:00`, momentoId: abertura }),
      madrugada: plantarFoto(db, { capturada: "2099-09-26 01:30:00", momentoId: madrugada }),
      // Geral herdada: no buraco entre a chegada e a abertura
      geralHerdada: plantarFoto(db, { capturada: `${DIA1} 17:00:00` }),
      maoSoNoDia: plantarFoto(db, { capturada: null, diaManual: "dia-1" }),
    };
  });

  it("dado ?dia=dia-1&turno=noite, então o turno cai e entra o dia inteiro, também com as fotos sem momento", () => {
    expect(idsDaGrade(db, { dia: "dia-1", turno: "noite" })).toEqual([
      ids.chegada,
      ids.abertura,
      ids.madrugada,
      ids.geralHerdada,
      ids.maoSoNoDia,
    ]);
  });

  it("dado ?dia=dia-1&turno=manha, então a grade mostra o dia 1 inteiro", () => {
    const dia = idsDaGrade(db, { dia: "dia-1" });
    expect(dia).toContain(ids.geralHerdada);
    expect(dia).toContain(ids.maoSoNoDia);
    expect(idsDaGrade(db, { dia: "dia-1", turno: "manha" })).toEqual(dia);
  });
});
