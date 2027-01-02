// Os álbuns e a curadoria abertos desde antes de outra pessoa mexer, com as rotas de verdade contra
// um SQLite em memória montado pelas migrations. A tela manda o que a pessoa pôs e o que mostrava.

import { beforeEach, describe, expect, test } from "vitest";
import { camposDoAlbum, marcaDoAlbum } from "~/lib/albuns";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { fotoMarcada } from "~/lib/curadoria";
import { edicaoSumiu } from "~/lib/outra-pessoa";
import * as albuns from "./albuns";
import * as curadoria from "./albuns-acao";
import * as tela from "./albuns-album";

let banco: ReturnType<typeof bancoDoRetiro>;
beforeEach(() => {
  banco = bancoDoRetiro([]);
  banco.exec(`
    INSERT INTO albuns (id, retiro_id, nome, ordem, exclusivo) VALUES
      (1, 1, 'Instagramáveis', 0, 0), (2, 1, 'Pipa azul', 1, 0);
    INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, largura, altura) VALUES
      (1, 1, 'f1', 'foto', 4, 3), (2, 1, 'f2', 'foto', 4, 3), (3, 1, 'f3', 'foto', 4, 3);
    INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (2, 1, 0), (2, 2, 1)`);
});

const enviar = async (
  rota: { action: (args: never) => unknown },
  campos: Record<string, string>,
  album = "2",
) => {
  const veio = (await rota.action({
    request: new Request("https://site.teste/x", { method: "POST", body: new URLSearchParams(campos) }),
    params: { edicao: "97-teste", album },
    context: { get: () => ({ env: { DB: comoD1(banco) } }) },
  } as never)) as { data?: unknown };
  return "data" in veio ? veio.data : veio;
};
type Album = { nome: string; grupo: string | null; cor: string | null; ordem: number; exclusivo: number };
const album = (id = 2) =>
  banco.prepare("SELECT nome, grupo, cor, ordem, exclusivo FROM albuns WHERE id = ?").get(id) as
    | Album
    | undefined;
const naTela = (id = 2) => camposDoAlbum(album(id)!);
const nasFotos = (id = 2) =>
  banco
    .prepare("SELECT f.arquivo_r2 AS a FROM album_fotos JOIN fotos f ON f.id = foto_id WHERE album_id = ? ORDER BY ordem")
    .all(id)
    .map((l) => l.a);
const outra = (sql: string) => banco.exec(sql);
// o banco dá ao álbum novo o número do último excluído
const OUTRO_NO_LUGAR =
  "DELETE FROM albuns WHERE id = 2; INSERT INTO albuns (retiro_id, nome, ordem) VALUES (1, 'Papagaio', 5)";

describe("salvar com a página aberta desde antes", () => {
  const salvar = (era: ReturnType<typeof naTela>, digitou: Partial<typeof era>) =>
    enviar(albuns, {
      intent: "editar",
      id: "2",
      ...era,
      ...digitou,
      ...Object.fromEntries(Object.entries(era).map(([c, v]) => [`era_${c}`, v])),
    });

  test("dado o álbum que a outra marcou como exclusivo, então corrigir o nome não desmarca", async () => {
    const era = naTela();
    outra("UPDATE albuns SET exclusivo = 1 WHERE id = 2");
    expect(await salvar(era, { nome: "Pipa anil" })).toMatchObject({
      ok: true,
      salvo: "Salvo. Outra pessoa marcou o álbum como exclusivo, e a mudança dela ficou.",
    });
    expect(album()).toMatchObject({ nome: "Pipa anil", exclusivo: 1 });
  });

  test("dado o mesmo campo, então nada é salvo, e salvar de novo confirma", async () => {
    const era = naTela();
    outra("UPDATE albuns SET ordem = 7 WHERE id = 2");
    expect(await salvar(era, { ordem: "3" })).toEqual({
      erro: "Nada foi salvo. Outra pessoa mudou a ordem para 7. Para trocar pelo que está no campo, salve de novo.",
      id: 2,
      reler: false,
      ficou: { ordem: "7" },
      sumiu: null,
    });
    expect(album()?.ordem).toBe(7);
    await salvar(naTela(), { ordem: "3" });
    expect(album()?.ordem).toBe(3);
  });

  test("dado o álbum excluído, então diz qual era, e o digitado fica na tela", async () => {
    const era = naTela();
    outra("DELETE FROM albuns WHERE id = 2");
    expect(await salvar(era, { ordem: "3" })).toMatchObject({
      erro: "Nada foi salvo. Outra pessoa excluiu o álbum Pipa azul.",
      reler: false,
      sumiu: "isto",
    });
  });

  test("dado outro álbum com o número do excluído, então ele não vira o antigo", async () => {
    const era = naTela();
    outra(OUTRO_NO_LUGAR);
    // a tela mostra tudo o que está lá agora
    expect(await salvar(era, { ordem: "3" })).toMatchObject({ reler: true, ficou: naTela() });
    expect(album()).toMatchObject({ nome: "Papagaio", ordem: 5 });
  });
});

describe("excluir só o que a pergunta mostrou", () => {
  const marca = (total = 2) => marcaDoAlbum({ ...album()!, total, videos: 0 });
  const excluir = (previa: string) =>
    enviar(albuns, { intent: "excluir", id: "2", nome: "Pipa azul", previa });

  test("dado que ninguém mexeu, então sai, e as fotos ficam", async () => {
    expect(await excluir(marca())).toMatchObject({ ok: true, salvo: null });
    expect(album()).toBeUndefined();
    expect(banco.prepare("SELECT COUNT(*) AS n FROM fotos").get()).toEqual({ n: 3 });
  });

  test.each([
    ["a outra pôs uma foto", "INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (2, 3, 2)"],
    ["a outra o marcou como exclusivo", "UPDATE albuns SET exclusivo = 1 WHERE id = 2"],
    ["outro ficou com o número dele", OUTRO_NO_LUGAR],
  ])("dado que %s, então nada sai, e a pergunta volta", async (_, sql) => {
    const previa = marca();
    outra(sql);
    expect(await excluir(previa)).toMatchObject({
      erro: "Nada foi excluído. Outra pessoa mudou este álbum. A janela mostra como ele está agora.",
      reler: true,
    });
    expect(album()).toBeDefined();
  });

  test("dado o que a outra já excluiu, então era o que a pessoa queria", async () => {
    const previa = marca();
    outra("DELETE FROM albuns WHERE id = 2");
    expect(await excluir(previa)).toMatchObject({
      ok: true,
      salvo: "Outra pessoa já tinha excluído Pipa azul.",
    });
  });
});

describe("a curadoria aberta desde antes", () => {
  const mostrava = { era_nome: "Pipa azul", era_exclusivo: "0" };
  const por = (foto: [number, string]) =>
    enviar(curadoria, { intent: "vincular", foto: JSON.stringify(foto), ...mostrava });

  test("dado que ninguém mexeu, então a foto entra no fim", async () => {
    expect(await por([3, "f3"])).toEqual({ ok: true });
    expect(nasFotos()).toEqual(["f1", "f2", "f3"]);
  });

  // o banco dá à foto nova o número da última apagada
  test("dada a foto nova com o número da apagada, então ela não entra no lugar da outra", async () => {
    outra("DELETE FROM fotos WHERE id = 3; INSERT INTO fotos (retiro_id, arquivo_r2, tipo, largura, altura) VALUES (1, 'nova', 'foto', 4, 3)");
    await por([3, "f3"]);
    expect(nasFotos()).toEqual(["f1", "f2"]);
  });

  // o valor de cada botão sai da leitura da página, e não escrito à mão
  test("dado o que a página leu, então pôr, mover e tirar funcionam", async () => {
    outra("UPDATE fotos SET arquivo_r2 = '97/originais/' || arquivo_r2 || '.jpg'");
    const [f1, f2, f3] = [1, 2, 3].map((n) => `97/originais/f${n}.jpg`);
    const lido = await tela.loader({
      request: new Request("https://site.teste/x"),
      params: { edicao: "97-teste", album: "2" },
      context: { get: () => ({ env: { DB: comoD1(banco) } }) },
    } as never);
    const manda = (intent: string, foto: string) =>
      enviar(curadoria, { intent, foto, direcao: "subir", ...mostrava });
    await manda("mover", fotoMarcada(lido.noAlbum[1]));
    expect(nasFotos()).toEqual([f2, f1]);
    await manda("desvincular", fotoMarcada(lido.noAlbum[1]));
    expect(nasFotos()).toEqual([f1]);
    await manda("vincular", fotoMarcada(lido.acervo.find((f) => f.id === 3)!));
    expect(nasFotos()).toEqual([f1, f3]);
  });

  test("dado o álbum que virou exclusivo, então nada entra, e a tela diz o que isso faz", async () => {
    outra("UPDATE albuns SET exclusivo = 1 WHERE id = 2");
    expect(await por([3, "f3"])).toEqual({
      erro: "Nada mudou. Outra pessoa marcou o álbum como exclusivo: a foto que entra nele só aparece dentro dele. Para pôr mesmo assim, adicione de novo.",
      reler: true,
    });
    expect(nasFotos()).toEqual(["f1", "f2"]);
  });

  test("dado outro álbum com o número do excluído, então nada entra nele", async () => {
    outra(OUTRO_NO_LUGAR);
    expect(await por([3, "f3"])).toEqual({
      erro: "Nada mudou. Outra pessoa mudou o nome para Papagaio. Para pôr mesmo assim, adicione de novo.",
      reler: true,
    });
    expect(nasFotos()).toEqual([]);
  });

  test.each(["vincular", "desvincular", "mover"])(
    "dado o álbum excluído, então %s diz isso, e a tela continua de pé",
    async (intent) => {
      outra("DELETE FROM albuns WHERE id = 2");
      const campos = { intent, foto: JSON.stringify([3, "f3"]), direcao: "subir", ...mostrava };
      expect(await enviar(curadoria, campos)).toEqual({
        erro: "Nada mudou. Outra pessoa excluiu o álbum Pipa azul.",
        sumiu: "album",
      });
    },
  );

  test("dado o álbum que mudou, então mover e tirar não perguntam", async () => {
    outra("UPDATE albuns SET exclusivo = 1, nome = 'Pipa verde' WHERE id = 2");
    const sobe = { intent: "mover", foto: '[2,"f2"]', direcao: "subir", ...mostrava };
    expect(await enviar(curadoria, sobe)).toEqual({ ok: true });
    expect(nasFotos()).toEqual(["f2", "f1"]);
    await enviar(curadoria, { intent: "desvincular", foto: '[2,"f2"]', ...mostrava });
    expect(nasFotos()).toEqual(["f1"]);
  });

  // a nova entrou neste álbum depois que a tela abriu
  test.each([
    ["desvincular", {}],
    ["mover", { direcao: "subir" }],
  ])("dada a foto nova com o número da apagada, no mesmo álbum, então %s não mexe nela", async (intent, mais) => {
    outra(`DELETE FROM fotos WHERE id IN (2, 3);
      INSERT INTO fotos (retiro_id, arquivo_r2, tipo, largura, altura) VALUES (1, 'nova', 'foto', 4, 3);
      INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (2, 2, 1)`);
    expect(await enviar(curadoria, { intent, foto: '[2,"f2"]', ...mais, ...mostrava })).toEqual({ ok: true });
    expect(nasFotos()).toEqual(["f1", "nova"]);
  });

  test("dado o que deixou de ser exclusivo, então a tela diz o que isso faz", async () => {
    expect(await enviar(curadoria, { intent: "vincular", foto: '[3,"f3"]', ...mostrava, era_exclusivo: "1" })).toEqual({
      erro: "Nada mudou. Outra pessoa desmarcou o exclusivo: a foto que entra nele continua junto das outras do retiro. Para pôr mesmo assim, adicione de novo.",
      reler: true,
    });
  });
});

test("dada a edição que sumiu do endereço, então a tela não vira página de erro", async () => {
  outra("UPDATE retiros SET slug = '97-novo'");
  expect(await enviar(albuns, { intent: "editar", id: "2", nome: "x" })).toMatchObject({
    erro: edicaoSumiu("Nada foi salvo."),
    sumiu: "edicao",
    id: 2,
  });
  expect(await enviar(albuns, { intent: "excluir", id: "2" })).toMatchObject({
    erro: edicaoSumiu("Nada foi excluído."),
  });
  expect(await enviar(curadoria, { intent: "mover", foto: "[1,\"f1\"]" })).toEqual({
    erro: edicaoSumiu("Nada mudou."),
    sumiu: "edicao",
  });
});
