// A conferência que vai junto com a gravação, contra um SQLite em memória montado pelas migrations.
// O que cada tela faz com ela está em no-mesmo-instante.test.ts.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { bancoDoRetiro, comoD1 } from "./banco-de-teste";
import { leituraDoRetiro, lerRetiro, type RetiroLido } from "./leitura-do-retiro.server";
import { fraseDoErro, type Gravar, lerEGravar } from "./ler-e-gravar.server";
import { momento, SABADO } from "./retiro-de-teste";

const HORTA = momento(1, "Horta", SABADO, "10:00", "11:00");
const PETECA = momento(2, "Peteca", SABADO, "11:00", "12:00");

let banco: DatabaseSync;
let db: D1Database;
beforeEach(() => {
  banco = bancoDoRetiro([HORTA, PETECA]);
  db = comoD1(banco);
});

const nomes = () => banco.prepare("SELECT nome FROM momentos ORDER BY id").all().map((m) => m.nome);
const renomear = (id: number, nome: string) =>
  db.prepare("UPDATE momentos SET nome = ? WHERE id = ?").bind(nome, id);

// põe um sinal no fim do nome da Horta; `outra` é o que outra pessoa faz entre a leitura e a gravação
const marcarHorta = (outra: (vez: number) => void = () => {}) => {
  let vez = 0;
  return lerEGravar(
    db,
    leituraDoRetiro(1),
    async ({ momentos }: RetiroLido, gravar: Gravar) => {
      outra(++vez);
      await gravar([renomear(1, `${momentos[0].nome}!`)]);
      return vez;
    },
  );
};

describe("ler, fazer a conta e gravar", () => {
  test("dado que ninguém mexeu, então grava na primeira, e quem gravou recebe o resultado de cada comando", async () => {
    const feitas = await lerEGravar(db, leituraDoRetiro(1), (_: RetiroLido, gravar) =>
      gravar([
        db.prepare("UPDATE momentos SET nome = 'Horta grande' WHERE id = 1 RETURNING nome"),
        db.prepare("INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento Alfa', '2099-02-10')"),
      ]),
    );
    expect(feitas).toHaveLength(2);
    expect(feitas[0].results).toEqual([{ nome: "Horta grande" }]);
    expect(feitas[1].meta.last_row_id).toBe(1);
  });

  test("dado que outra pessoa mudou no meio, então a conta é refeita em cima do que ela deixou", async () => {
    const vezes = await marcarHorta((vez) => {
      if (vez === 1) banco.exec("UPDATE momentos SET nome = 'Horta nova' WHERE id = 1");
    });
    expect(vezes).toBe(2);
    expect(nomes()).toEqual(["Horta nova!", "Peteca"]);
  });

  test.each([
    ["um momento", "UPDATE momentos SET fim = '2099-05-09 12:30:00' WHERE id = 2"],
    ["o lado que recebe as fotos", "UPDATE momentos SET ao_mesmo_tempo = 1, recebe_fotos = 0 WHERE id = 2"],
    ["um evento da Preparação", "INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento Alfa', '2099-02-10')"],
    ["uma data do retiro", "UPDATE retiros SET data_dia3 = '2099-05-11'"],
    [
      "o ajuste de uma câmera",
      `INSERT INTO ajustes_relogio (retiro_id, aparelho_marca, aparelho_modelo, minutos, origem,
         referencia_lida, referencia_certa, criado_em)
       VALUES (1, 'Sony', 'A', -60, 'camera', '2099-05-09 11:00:00', '2099-05-09 10:00:00',
         '2099-05-11 10:00:00')`,
    ],
  ])("dado que %s mudou no meio, então a conta recomeça", async (_, mudanca) => {
    await expect(marcarHorta((vez) => void (vez === 1 && banco.exec(mudanca)))).resolves.toBe(2);
  });

  test("dado que o meio foi só a outra edição ou uma foto, então não recomeça", async () => {
    banco.exec(`INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3)
      VALUES (2, 'Recomeçar', 98, '98-teste', '98 de teste', '2099-09-01', '2099-09-02', '2099-09-03')`);
    const vezes = await marcarHorta(() =>
      banco.exec(`
        INSERT INTO momentos (retiro_id, nome, dia, inicio, fim)
          VALUES (2, 'Dama', '2099-09-01', '2099-09-01 20:00:00', '2099-09-01 21:00:00');
        INSERT INTO fotos (retiro_id, arquivo_r2, tipo, largura, altura)
          VALUES (1, 'a.jpg', 'foto', 4, 3);`),
    );
    expect(vezes).toBe(1);
  });

  test("dado um comando do lote que o banco recusa, então nada do lote fica, e a ação não recomeça", async () => {
    let vezes = 0;
    const erro = await lerEGravar(db, leituraDoRetiro(1), (_: RetiroLido, gravar) => {
      vezes++;
      const diaErrado = db.prepare("UPDATE momentos SET dia = 'ontem' WHERE id = 2");
      return gravar([renomear(1, "Horta nova"), diaErrado]);
    }).catch((e: unknown) => e);
    expect(vezes).toBe(1);
    expect(fraseDoErro(erro)).toMatch(/^Erro do banco: .*CHECK constraint failed/);
    expect(nomes()).toEqual(["Horta", "Peteca"]);
  });

  test("dado um erro depois de gravar, então a ação não recomeça: gravaria duas vezes", async () => {
    let vezes = 0;
    const acao = lerEGravar(db, leituraDoRetiro(1), async (_: RetiroLido, gravar) => {
      vezes++;
      await gravar([renomear(1, "Horta nova")]);
      throw new Error("malformed JSON, de outra consulta");
    });
    await expect(acao).rejects.toThrow("de outra consulta");
    expect(vezes).toBe(1);
  });

  test("dado alguém que não para de mudar, então a ação desiste na quinta, sem gravar, e diz isso", async () => {
    let vezes = 0;
    const erro = await marcarHorta((vez) => {
      vezes = vez;
      banco.exec(`UPDATE momentos SET nome = 'Peteca ${vez}' WHERE id = 2`);
    }).catch((e: unknown) => e);
    expect(vezes).toBe(5);
    expect(nomes()).toEqual(["Horta", "Peteca 5"]);
    expect(fraseDoErro(erro)).toBe(
      "Nada foi salvo. Outra pessoa está salvando ao mesmo tempo. Tente de novo.",
    );
  });
});

describe("a leitura do retiro", () => {
  test("dado o que há no banco, então ela traz todas as colunas de cada tabela, só desta edição", async () => {
    banco.exec(`
      INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3)
        VALUES (2, 'Recomeçar', 98, '98-teste', '98 de teste', '2099-09-01', '2099-09-02', '2099-09-03');
      INSERT INTO momentos (id, retiro_id, nome, dia, inicio, fim, musica, ao_mesmo_tempo, recebe_fotos)
        VALUES (3, 1, 'Café "da" manhã', '2099-05-09', '2099-05-09 08:00:00', '2099-05-09 09:00:00', 'Canção', 1, 0),
               (4, 2, 'Dama', '2099-09-01', '2099-09-01 20:00:00', '2099-09-01 21:00:00', NULL, 0, 1);
      INSERT INTO eventos (retiro_id, nome, data, horario)
        VALUES (1, 'Evento Alfa', '2099-02-10', NULL), (1, 'Evento Beta', '2099-03-10', '09:00:00'), (2, 'Outro', '2099-02-10', NULL);
      INSERT INTO ajustes_relogio (retiro_id, aparelho_marca, aparelho_modelo, aparelho_serial, minutos, origem,
          referencia_lida, referencia_certa, criado_em)
        VALUES (1, 'Sony', 'A', 'x1', -60, 'foto', '2099-05-09 11:00:00', '2099-05-09 10:00:00', '2099-05-11 10:00:00');`);
    const tabela = (sql: string) => banco.prepare(sql).all().map((l) => ({ ...l }));
    expect(await lerRetiro(db, 1)).toEqual({
      datas: tabela("SELECT data_pre, data_dia1, data_dia2, data_dia3 FROM retiros WHERE id = 1")[0],
      momentos: tabela("SELECT * FROM momentos WHERE retiro_id = 1 ORDER BY inicio, id"),
      eventos: tabela("SELECT * FROM eventos WHERE retiro_id = 1 ORDER BY id"),
      ajustes: tabela("SELECT * FROM ajustes_relogio WHERE retiro_id = 1 ORDER BY id"),
    });
  });

  test("dada uma edição que não existe mais, então as datas vêm nulas, e as listas, vazias", async () => {
    await expect(lerRetiro(db, 9)).resolves.toEqual({ datas: null, momentos: [], eventos: [], ajustes: [] });
  });
});
