// As ações do upload contra um SQLite em memória montado pelas migrations. O destino de cada
// foto está em fotos-ao-mesmo-tempo.test.ts; aqui, o que a tela faz quando a internet falha.

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { selarBilhete } from "~/lib/bilhete";
import { retiro, SABADO } from "~/lib/retiro-de-teste";
import { action, loader } from "./upload-acao";

const SEGREDO = "segredo-de-teste";
const CHAVE = "_teste/97-teste/originais/foto.jpg";

let db: DatabaseSync;
beforeEach(() => {
  db = bancoDoRetiro(retiro());
});

afterEach(() => vi.unstubAllGlobals());

const R2 = { R2_ACCESS_KEY_ID: "id", CF_ACCOUNT_ID: "conta", R2_BUCKET: "bucket" };
const pedido = (corpo?: unknown, banco = comoD1(db)) =>
  ({
    request: new Request("https://site.teste/admin/retiros/97-teste/upload/acao", {
      ...(corpo === undefined ? {} : { method: "POST", body: JSON.stringify(corpo) }),
    }),
    params: { edicao: "97-teste" },
    context: {
      get: () => ({ env: { DB: banco, R2_SECRET_ACCESS_KEY: SEGREDO, ...R2 }, ctx: {} }),
    },
  }) as never;

const gravar = async (foto: object) => {
  const bilhete = await selarBilhete(SEGREDO, {
    chave: CHAVE,
    retiroId: 1,
    tipo: "foto",
    lugar: null,
  });
  return (await action(pedido({ intent: "gravar", bilhete, foto }))).json();
};
const FOTO = { capturadaEm: `${SABADO} 11:10:00`, largura: 400, altura: 300 };
const quantas = () => db.prepare("SELECT COUNT(*) AS n FROM fotos").get()?.n;

describe("gravar outra vez, quando a primeira resposta se perdeu", () => {
  test("dado o mesmo pedido duas vezes, então o registro é um só, e a segunda resposta é igual à primeira", async () => {
    const primeira = await gravar(FOTO);
    expect(primeira).toHaveProperty("destino.nome");
    await expect(gravar(FOTO)).resolves.toEqual(primeira);
    expect(quantas()).toBe(1);
  });

  test("dado o banco que recusa, então nada entra, e a resposta diz isso", async () => {
    db.exec("CREATE TRIGGER recusar BEFORE INSERT ON fotos BEGIN SELECT RAISE(ABORT, 'não'); END");
    await expect(gravar(FOTO)).resolves.toEqual({ falha: "banco" });
    expect(quantas()).toBe(0);
  });
});

describe("o apagar, e a pergunta de quem ficou sem a resposta dele", () => {
  const chaves = { 1: CHAVE, 2: "_teste/97-teste/originais/outra.jpg" };
  const restam = async (corpo: object) => {
    const resposta = await action(pedido({ intent: "restam", ...corpo }));
    return { status: resposta.status, corpo: await resposta.json() };
  };
  const apagar = async (vistas: object) => {
    vi.stubGlobal("fetch", async () => new Response("<DeleteResult/>"));
    return (await action(pedido({ intent: "apagar", ids: [1], chaves: vistas }))).json();
  };

  test("dadas as fotos que se pediu para apagar, então o site diz quais ainda existem, e nada sai", async () => {
    await gravar(FOTO);
    await expect(restam({ ids: [1, 2], chaves })).resolves.toEqual({
      status: 200,
      corpo: { restam: [1] },
    });
    expect(quantas()).toBe(1);
  });

  test("dado o número que passou para outra foto, então a antiga não existe mais", async () => {
    await gravar(FOTO);
    await expect(restam({ ids: [1], chaves: { 1: chaves[2] } })).resolves.toMatchObject({
      corpo: { restam: [] },
    });
  });

  test("dado o apagar, então só sai a foto em que o número e a chave conferem", async () => {
    await gravar(FOTO);
    await expect(apagar({ 1: chaves[2] })).resolves.toMatchObject({ apagadas: 0 });
    expect(quantas()).toBe(1);
    await expect(apagar(chaves)).resolves.toEqual({
      apagadas: 1,
      texto: "1 foto apagada.",
      sobraram: [],
    });
    expect(quantas()).toBe(0);
  });

  test("dada a foto de outra edição, então ela não sai, nem conta como desta", async () => {
    await gravar(FOTO);
    db.exec(`
      INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3)
        SELECT 2, serie, 96, '96-teste', '96 de teste', data_dia1, data_dia2, data_dia3 FROM retiros;
      UPDATE fotos SET retiro_id = 2, momento_id = NULL;
    `);
    await expect(restam({ ids: [1], chaves })).resolves.toMatchObject({ corpo: { restam: [] } });
    await expect(apagar(chaves)).resolves.toMatchObject({ apagadas: 0 });
    expect(quantas()).toBe(1);
  });

  test("dado o pedido sem a lista ou sem as chaves, então ele é recusado", async () => {
    await expect(restam({})).resolves.toMatchObject({ status: 400 });
    await expect(restam({ ids: [1] })).resolves.toMatchObject({ status: 400 });
  });
});

describe("a conferência da conexão", () => {
  test("com o banco no ar, responde 204, e nenhuma cópia dela é guardada", async () => {
    const resposta = await loader(pedido());
    expect(resposta.status).toBe(204);
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
  });

  test("sem banco, ela falha: o envio não pode continuar", async () => {
    const semBanco = {
      prepare: () => ({ first: () => Promise.reject(new Error("sem banco")) }),
    } as unknown as D1Database;
    await expect(loader(pedido(undefined, semBanco))).rejects.toThrow("sem banco");
  });
});
