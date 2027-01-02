// A tela de upload aberta desde antes de outra pessoa mexer na edição ou nos álbuns, com as ações de
// verdade contra um SQLite em memória montado pelas migrations.

import { beforeEach, describe, expect, test, vi } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { selarBilhete } from "~/lib/bilhete";
import { acoesDoUpload } from "~/lib/edicoes";
import { retiro, SABADO } from "~/lib/retiro-de-teste";
import { action } from "./upload-acao";

const SEGREDO = "segredo-de-teste";
const chave = (n: number) => `_teste/97-teste/originais/${n}.jpg`;

let banco: ReturnType<typeof bancoDoRetiro>;
beforeEach(() => {
  banco = bancoDoRetiro(retiro());
  vi.stubGlobal("fetch", async () => new Response("<DeleteResult/>"));
  return () => vi.unstubAllGlobals();
});

// quem a edição era quando a tela abriu
const TELA = acoesDoUpload({ id: 1, serie: "Recomeçar", numero: 97, slug: "97-teste" });
const pedir = async (corpo: object) => {
  const env = {
    DB: comoD1(banco), R2_SECRET_ACCESS_KEY: SEGREDO, R2_ACCESS_KEY_ID: "id",
    CF_ACCOUNT_ID: "conta", R2_BUCKET: "bucket",
  };
  const resposta = await action({
    request: new Request(`https://site.teste${TELA}`, { method: "POST", body: JSON.stringify(corpo) }),
    params: { edicao: "97-teste" },
    context: { get: () => ({ env, ctx: {} }) },
  } as never);
  return { status: resposta.status, corpo: (await resposta.json()) as Record<string, unknown> };
};
const assinar = () => pedir({ intent: "assinar", nome: "a.jpg", mime: "image/jpeg", tamanho: 9 });
const gravar = async (n: number) => {
  const bilhete = await selarBilhete(SEGREDO, { chave: chave(n), retiroId: 1, tipo: "foto", lugar: null });
  const foto = { capturadaEm: `${SABADO} 11:10:00`, largura: 400, altura: 300 };
  return pedir({ intent: "gravar", bilhete, foto });
};
const naEdicao = () => banco.prepare("SELECT COUNT(*) AS n FROM fotos").get()!.n;

describe("a edição mudou no meio do envio", () => {
  test("dado o endereço trocado antes da primeira foto, então o envio continua", async () => {
    banco.exec("UPDATE retiros SET slug = '97-novo'");
    expect((await assinar()).corpo).toHaveProperty("bilhete");
    expect((await gravar(1)).corpo).toHaveProperty("destino");
    expect(naEdicao()).toBe(1);
  });

  test("dada a série corrigida, então também", async () => {
    banco.exec("UPDATE retiros SET serie = 'Renascer'");
    expect((await assinar()).corpo).toHaveProperty("bilhete");
  });

  // o banco dá à edição nova o número da linha da última excluída
  test.each([
    ["excluída", "DELETE FROM retiros"],
    [
      "excluída, e outra ficou com o número dela",
      "UPDATE retiros SET serie = 'Renascer', numero = 96, slug = '96-renascer'",
    ],
  ])("dada a edição %s, então cada arquivo diz isso na hora, e nada entra", async (_, sql) => {
    banco.exec(sql);
    const erro = "Não enviado: outra pessoa excluiu esta edição.";
    expect(await assinar()).toEqual({ status: 404, corpo: { erro, edicaoSumiu: true } });
    expect(await gravar(1)).toEqual({ status: 404, corpo: { erro, edicaoSumiu: true } });
    expect(naEdicao()).toBe(0);
  });
});

test("dada a janela de excluir a edição, então a conta das fotos e dos vídeos dela", async () => {
  expect((await pedir({ intent: "contar" })).corpo).toEqual({ fotos: 0, videos: 0 });
  for (const n of [1, 2, 3]) await gravar(n);
  banco.exec("UPDATE fotos SET tipo = 'video', capturada_em = NULL, momento_id = NULL WHERE id = 3");
  expect((await pedir({ intent: "contar" })).corpo).toEqual({ fotos: 2, videos: 1 });
});

describe("apagar só o que a pergunta mostrou", () => {
  beforeEach(async () => {
    for (const n of [1, 2, 3]) await gravar(n);
    banco.exec("INSERT INTO albuns (id, retiro_id, nome) VALUES (1, 1, 'Pipa azul')");
  });
  const noAlbum = (foto: number) =>
    banco.exec(`INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (1, ${foto}, 0)`);
  // `emAlbum` são as que a pergunta contou
  const apagar = async (ids: number[], emAlbum: unknown) => {
    const chaves = Object.fromEntries(ids.map((id) => [id, chave(id)]));
    return (await pedir({ intent: "apagar", ids, chaves, emAlbum })).corpo;
  };

  test("dada a foto que entrou em álbum depois, então nada sai, e a resposta diz qual", async () => {
    noAlbum(2);
    expect(await apagar([1, 2], [])).toEqual({ emAlbum: [chave(2)] });
    expect(naEdicao()).toBe(3);
    // a pergunta voltou contando com ela, e a pessoa confirmou
    expect(await apagar([1, 2], [chave(2)])).toMatchObject({ apagadas: 2, sobraram: [] });
    expect(naEdicao()).toBe(1);
  });

  test("dado o que não perde nada a mais, então não pergunta de novo", async () => {
    noAlbum(3);
    // a 3 não está no pedido, e a 2 tinha saído do álbum
    expect(await apagar([1, 2], [chave(2)])).toMatchObject({ apagadas: 2 });
  });

  test("dada a que saiu e outra que entrou, então pergunta, mesmo com a conta igual", async () => {
    noAlbum(2);
    expect(await apagar([1, 2], [chave(1)])).toEqual({ emAlbum: [chave(2)] });
    expect(naEdicao()).toBe(3);
  });

  // a tela de antes mandava quantas eram, ou nada
  test.each([1, undefined])("dada a página que manda %s no lugar da lista, então pergunta", async (veio) => {
    noAlbum(2);
    expect(await apagar([1, 2], veio)).toEqual({ emAlbum: [chave(2)] });
    expect(naEdicao()).toBe(3);
    expect(await apagar([1, 3], veio)).toMatchObject({ apagadas: 2 });
  });
});
