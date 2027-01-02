// A tela de edições aberta desde antes de outra pessoa mexer, com a rota de verdade contra um SQLite
// em memória montado pelas migrations. A tela manda o que a pessoa pôs e o que ela mostrava.

import { beforeEach, describe, expect, test } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { camposDaEdicao, type EdicaoLida, marcaDaEdicao, nomeDaEdicao } from "~/lib/edicoes";
import { lerEdicoes } from "~/lib/edicoes.server";
import { retiro } from "~/lib/retiro-de-teste";
import { action } from "./retiros";

let banco: ReturnType<typeof bancoDoRetiro>;
beforeEach(() => {
  banco = bancoDoRetiro(retiro());
});

const enviar = async (campos: Record<string, string>) => {
  const veio = (await action({
    request: new Request("https://site.teste/admin/retiros", {
      method: "POST",
      body: new URLSearchParams(campos),
    }),
    params: {},
    context: { get: () => ({ env: { DB: comoD1(banco) } }) },
  } as never)) as { data?: unknown };
  return "data" in veio ? veio.data : veio;
};

const naTela = async (id = 1) => (await lerEdicoes(comoD1(banco))).find((e) => e.id === id)!;
// o formulário aberto, com o que a pessoa digitou
const salvar = (e: EdicaoLida, digitou: Partial<ReturnType<typeof camposDaEdicao>>) => {
  const era = camposDaEdicao(e);
  const { publicado, ...campos } = { ...era, ...digitou };
  return enviar({
    intent: "editar",
    id: String(e.id),
    ...campos,
    ...(publicado === "1" && { publicado: "on" }),
    ...Object.fromEntries(Object.entries(era).map(([c, v]) => [`era_${c}`, v])),
  });
};
const excluir = (e: EdicaoLida) =>
  enviar({ intent: "excluir", id: String(e.id), quem: nomeDaEdicao(e), previa: marcaDaEdicao(e) });
const outra = (sql: string) => banco.exec(sql);
const fotoNova = () =>
  outra(`INSERT INTO fotos (retiro_id, arquivo_r2, tipo, largura, altura)
         VALUES (1, 'f1', 'foto', 4, 3)`);

describe("salvar com a página aberta desde antes", () => {
  test("dada a edição que a outra tirou do ar, então corrigir o título não a põe no ar de novo", async () => {
    outra("UPDATE retiros SET publicado = 1");
    const aberta = await naTela();
    outra("UPDATE retiros SET publicado = 0");
    expect(await salvar(aberta, { titulo: "97 corrigido" })).toMatchObject({
      ok: true,
      salvo: "Salvo. Outra pessoa tirou a edição do ar, e a mudança dela ficou.",
      aviso: null,
    });
    expect(await naTela()).toMatchObject({ titulo: "97 corrigido", publicado: 0 });
  });

  test("dado o campo em que as duas mexeram, então nada é salvo, e salvar de novo confirma", async () => {
    const aberta = await naTela();
    outra("UPDATE retiros SET titulo = '97 da outra', data_dia3 = '2099-05-11'");
    expect(await salvar(aberta, { titulo: "97 meu" })).toEqual({
      erro: "Nada foi salvo. Outra pessoa mudou o título para 97 da outra. Para trocar pelo que está no campo, salve de novo.",
      reler: false,
      ficou: { titulo: "97 da outra" },
      id: 1,
      sumiu: null,
    });
    expect((await naTela()).titulo).toBe("97 da outra");
    // a tela já sabe do título; do Dia 3, ainda não, e é agora que ela conta
    const avisada = { ...aberta, titulo: "97 da outra" };
    expect(await salvar(avisada, { titulo: "97 meu" })).toMatchObject({
      salvo: "Salvo. Outra pessoa mudou o Dia 3 para 11/05/2099, e a mudança dela ficou.",
    });
    expect(await naTela()).toMatchObject({ titulo: "97 meu", data_dia3: "2099-05-11" });
  });

  test("dada a edição que a outra excluiu, então diz qual era", async () => {
    const aberta = await naTela();
    outra("DELETE FROM retiros");
    expect(await salvar(aberta, { titulo: "97 corrigido" })).toEqual({
      erro: "Nada foi salvo. Outra pessoa excluiu a edição 97 Recomeçar.",
      // o que ela digitou continua na tela, sem o "Salvar"
      reler: false,
      sumiu: "isto",
      ficou: null,
      id: 1,
    });
  });

  test("dada outra edição com o número da linha da excluída, então ela não vira a antiga", async () => {
    const aberta = await naTela();
    outra(`DELETE FROM retiros; INSERT INTO retiros (serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3)
           VALUES ('Renascer', 98, '98-renascer', '98 nova', '2099-09-01', '2099-09-02', '2099-09-03')`);
    expect((await naTela()).titulo).toBe("98 nova");
    expect(await salvar(aberta, { titulo: "97 corrigido" })).toMatchObject({ reler: true, erro: expect.stringMatching(/^Nada foi salvo\./) });
    expect(await naTela()).toMatchObject({ titulo: "98 nova", numero: 98 });
  });

  test("dadas as datas que as duas mudaram, cada uma a sua, então a ordem delas ainda é conferida", async () => {
    const aberta = await naTela();
    outra("UPDATE retiros SET data_dia2 = '2099-05-12', data_dia3 = '2099-05-13'");
    expect(await salvar(aberta, { data_dia1: "2099-05-12" })).toEqual({
      erro: "As datas precisam estar em ordem: Dia 1 < Dia 2 < Dia 3.",
      reler: true,
      ficou: null,
      id: 1,
      sumiu: null,
    });
  });
});

describe("o endereço trava com foto ou com a edição no ar", () => {
  test("dada a tela aberta antes da primeira foto, então trocar o endereço é recusado", async () => {
    const aberta = await naTela();
    fotoNova();
    expect(await salvar(aberta, { slug: "97-novo" })).toEqual({
      erro: "Nada foi salvo. O endereço não muda enquanto a edição tem foto ou vídeo.",
      reler: true,
      ficou: null,
      id: 1,
      sumiu: null,
    });
    // o resto continua mudando
    await salvar(aberta, { titulo: "97 corrigido" });
    expect(await naTela()).toMatchObject({ titulo: "97 corrigido", slug: "97-teste" });
  });

  test("dada a edição sem foto e fora do ar, então ele muda", async () => {
    await salvar(await naTela(), { slug: "97 novo" });
    expect((await naTela()).slug).toBe("97-novo");
  });
});

describe("excluir só o que a pergunta mostrou", () => {
  test("dado que ninguém mexeu, então ela sai com tudo", async () => {
    expect(await excluir(await naTela())).toMatchObject({ ok: true, salvo: null, aviso: null });
    expect(banco.prepare("SELECT COUNT(*) AS n FROM momentos").get()).toEqual({ n: 0 });
  });

  test("dado o momento que a outra pôs, então nada sai, e a tela lê os números de agora", async () => {
    const aberta = await naTela();
    outra(`INSERT INTO momentos (retiro_id, nome, dia, inicio, fim)
           VALUES (1, 'Truco', '2099-05-02', '2099-05-02 18:00:00', '2099-05-02 19:00:00')`);
    expect(await excluir(aberta)).toEqual({
      erro: "Nada foi excluído. Outra pessoa mudou esta edição. A janela mostra como ela está agora.",
      reler: true,
      ficou: null,
      id: null,
      sumiu: null,
    });
    expect((await naTela()).momentos).toBe(aberta.momentos + 1);
  });

  test("dada a edição nova com o número da linha da excluída, então ela não sai no lugar da antiga", async () => {
    const aberta = await naTela();
    outra(`DELETE FROM retiros; INSERT INTO retiros (serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3)
           VALUES ('Renascer', 98, '98-renascer', '98 nova', '2099-09-01', '2099-09-02', '2099-09-03')`);
    expect(await excluir(aberta)).toMatchObject({ reler: true });
    expect((await naTela()).titulo).toBe("98 nova");
  });

  test("dada a foto que chegou, então ela não sai, nem com a marca de agora", async () => {
    const aberta = await naTela();
    fotoNova();
    for (const e of [aberta, await naTela()]) {
      expect(await excluir(e)).toMatchObject({
        erro: expect.stringMatching(/^Nada foi excluído\. Outra pessoa mudou esta edição\./),
        reler: true,
      });
    }
    expect(await naTela()).toBeDefined();
  });

  test("só recusa se mudou algo que a pergunta mostra: o título e o endereço, não", async () => {
    const aberta = await naTela();
    outra("UPDATE retiros SET titulo = '97 da outra', slug = '97-novo'");
    expect(await excluir(aberta)).toMatchObject({ ok: true });
  });

  test("dada a edição que a outra já excluiu, então era o que a pessoa queria", async () => {
    const aberta = await naTela();
    outra("DELETE FROM retiros");
    expect(await excluir(aberta)).toMatchObject({
      ok: true,
      salvo: "Outra pessoa já tinha excluído 97 Recomeçar.",
    });
  });
});

describe("criar", () => {
  const nova = { intent: "criar", serie: "Recomeçar", numero: "97", titulo: "97 repetida", slug: "", data_dia1: "2099-11-01", data_dia2: "2099-11-02", data_dia3: "2099-11-03" };

  test("dada a mesma edição criada pelas duas, então a segunda lê qual já existe", async () => {
    expect(await enviar(nova)).toMatchObject({
      erro: "A edição 97 Recomeçar já existe e está na lista.",
      // para ela estar mesmo na lista
      reler: true,
    });
  });

  test("dado o endereço em branco, então ele sai do número e da série", async () => {
    expect(await enviar({ ...nova, numero: "98" })).toMatchObject({ ok: true, salvo: null, aviso: null });
    expect(await naTela(2)).toMatchObject({ slug: "98-recomecar", publicado: 0 });
  });
});
