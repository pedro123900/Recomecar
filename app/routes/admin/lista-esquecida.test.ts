// O admin joga fora a lista pronta do site (migration 0010) quando mexe em álbum, no cronograma ou apaga
// foto: as rotas de verdade contra um SQLite em memória montado pelas migrations. Sem isso, o nome de
// um momento que ficou sem foto pública continuaria nas abas do site por até 5 minutos.

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { marcaDoAlbum } from "~/lib/albuns";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import type { Valores } from "~/lib/campos";
import { assinaturaDaExclusao, assinaturaDaOrdem, type MomentoGravado } from "~/lib/corrente";
import { camposDaEdicao, marcaDaEdicao } from "~/lib/edicoes";
import { lerEdicoes } from "~/lib/edicoes.server";
import { marcaDoEvento } from "~/lib/eventos";
import { fotosDoFiltro } from "~/lib/lista-do-acervo";
import { SQL_FAZER_LISTA, carregarAcervo } from "~/lib/lista-do-acervo.server";
import { exclusaoNoDia } from "~/lib/plano-do-dia";
import { montarPrevia } from "~/lib/relogio.server";
import { DOMINGO, SABADO, momento } from "~/lib/retiro-de-teste";
import { aplicarRetag } from "~/lib/retag.server";
import * as albuns from "./albuns";
import * as acao from "./albuns-acao";
import * as cronograma from "./cronograma";
import * as preparacao from "./preparacao";
import * as relogio from "./relogio-acao";
import * as retiros from "./retiros";
import * as upload from "./upload-acao";

const HORTA = 1;
const PETECA = 2;

let db: DatabaseSync;
beforeEach(() => {
  db = bancoDoRetiro([
    momento(HORTA, "Horta", SABADO, "10:00", "11:00"),
    momento(PETECA, "Peteca", DOMINGO, "10:00", "11:00"),
  ]);
  db.exec("UPDATE retiros SET publicado = 1");
  db.exec(`INSERT INTO albuns (id, retiro_id, nome, exclusivo) VALUES (1, 1, 'Reservado', 1), (2, 1, 'Aberto', 0)`);
  for (let i = 1; i <= 3; i++) foto(i, HORTA);
  foto(4, PETECA);
});

afterEach(() => vi.unstubAllGlobals());

const foto = (id: number, momentoId: number) => {
  const quando = `${momentoId === HORTA ? SABADO : DOMINGO} 10:10:00`;
  db.prepare(
    `INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo,
       momento_id, largura, altura)
     VALUES (?, 1, ?, 'foto', ?, ?, ?, 6000, 4000)`,
  ).run(id, `_teste/97-teste/originais/${id}.jpg`, quando, quando, momentoId);
};

const acervo = async () => (await carregarAcervo(comoD1(db), "97-teste")).acervo;
// o que o site mostra agora: o nome de cada momento e de cada álbum, com quantas fotos
async function noSite() {
  const { momentos, idsDoMomento, albuns } = await acervo();
  return {
    momentos: momentos.map((m) => `${m.nome} ${idsDoMomento.get(m.id)!.length}`),
    albuns: albuns.map((a) => `${a.nome} ${a.total}`),
  };
}
const noCronograma = () =>
  db.prepare("SELECT * FROM momentos ORDER BY inicio, id").all() as unknown as MomentoGravado[];

const R2 = { R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "s", CF_ACCOUNT_ID: "conta", R2_BUCKET: "bucket" };
const chamar = (rota: { action: (args: never) => unknown }, body: BodyInit) =>
  rota.action({
    request: new Request("https://site.teste/admin", { method: "POST", body }),
    params: { edicao: "97-teste", album: "1" },
    context: { get: () => ({ env: { DB: comoD1(db), ...R2 }, ctx: {} }) },
  } as never);
const enviar = (rota: { action: (args: never) => unknown }, campos: [string, string][]) => {
  const body = new FormData();
  for (const [campo, valor] of campos) body.append(campo, valor);
  return chamar(rota, body);
};
// a tela manda de cada foto o número e a chave, e do álbum, o que ela mostra dele
const naCuradoria = (intent: string, ids: number[], mais: [string, string][] = []) => {
  const { nome, exclusivo } = db.prepare("SELECT nome, exclusivo FROM albuns WHERE id = 1").get()!;
  const fotos = ids.map((id) => JSON.stringify([id, `_teste/97-teste/originais/${id}.jpg`]));
  return enviar(acao, [
    ["intent", intent], ["era_nome", String(nome)], ["era_exclusivo", String(exclusivo)],
    ...fotos.map((foto): [string, string] => ["foto", foto]), ...mais,
  ]);
};
// um formulário de editar que a pessoa abriu agora: o que está no banco e, por cima, o que ela digitou
const editar = <C extends string>(id: number, mostrava: Valores<C>, digitou: Partial<Valores<C>>) =>
  Object.entries({
    intent: "editar", id: String(id), ...mostrava, ...digitou,
    ...Object.fromEntries(Object.entries(mostrava).map(([campo, valor]) => [`era_${campo}`, valor])),
  }) as [string, string][];
const noVinculo = () =>
  db.prepare("SELECT foto_id FROM album_fotos ORDER BY foto_id").all().map((l) => l.foto_id);

describe("o que a curadoria muda aparece no site na hora", () => {
  test("dada a única foto de um momento posta em álbum exclusivo, então o nome do momento sai junto com ela; tirada do álbum, volta", async () => {
    expect((await noSite()).momentos).toEqual(["Horta 3", "Peteca 1"]);
    await expect(naCuradoria("vincular", [4])).resolves.toEqual({ ok: true });
    expect(await noSite()).toEqual({ momentos: ["Horta 3"], albuns: ["Reservado 1"] });
    await expect(naCuradoria("desvincular", [4])).resolves.toEqual({ ok: true });
    expect(await noSite()).toEqual({ momentos: ["Horta 3", "Peteca 1"], albuns: [] });
  });

  test("dado um álbum que deixa de ser exclusivo, que muda de nome ou que é excluído, então o site acompanha", async () => {
    await naCuradoria("vincular", [4]);
    expect(await noSite()).toEqual({ momentos: ["Horta 3"], albuns: ["Reservado 1"] });
    const mostrava = { nome: "Reservado", grupo: "", cor: "", ordem: "0", exclusivo: "1" };
    await enviar(albuns, editar(1, mostrava, { nome: "Reservado novo", exclusivo: "0" }));
    expect(await noSite()).toEqual({ momentos: ["Horta 3", "Peteca 1"], albuns: ["Reservado novo 1"] });
    const previa = marcaDoAlbum({ nome: "Reservado novo", exclusivo: 0, total: 1, videos: 0 });
    await enviar(albuns, [["intent", "excluir"], ["id", "1"], ["previa", previa]]);
    expect(await noSite()).toEqual({ momentos: ["Horta 3", "Peteca 1"], albuns: [] });
  });

  test("dada a troca de ordem dentro do álbum, então a lista fica: ela não diz a ordem", async () => {
    await naCuradoria("vincular", [1, 2]);
    await noSite();
    await naCuradoria("mover", [1], [["direcao", "descer"]]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM listas_do_acervo").get()).toEqual({ n: 1 });
  });

  test("dadas 150 fotos tiradas do álbum de uma vez, então saem as 150, e só elas", async () => {
    for (let id = 5; id <= 155; id++) foto(id, HORTA);
    const todas = Array.from({ length: 151 }, (_, i) => i + 5);
    await naCuradoria("vincular", todas);
    await expect(naCuradoria("desvincular", todas.slice(0, 150))).resolves.toEqual({ ok: true });
    expect(noVinculo()).toEqual([155]);
  });

  test("dada uma foto em dois álbuns, quando ela sai de um, então continua no outro", async () => {
    await naCuradoria("vincular", [1]);
    db.exec("INSERT INTO album_fotos (album_id, foto_id) VALUES (2, 1)");
    await naCuradoria("desvincular", [1]);
    expect((await noSite()).albuns).toEqual(["Aberto 1"]);
  });
});

describe("o que o cronograma muda aparece no site na hora", () => {
  test("dado um momento que só mudou de nome, então o nome novo entra, sem foto nenhuma ter mudado de lugar", async () => {
    await noSite();
    db.exec(`UPDATE momentos SET nome = 'Horta nova' WHERE id = ${HORTA}`);
    await aplicarRetag(comoD1(db), 1);
    expect((await noSite()).momentos).toEqual(["Horta nova 3", "Peteca 1"]);
  });

  test("dado um momento que mudou de hora, então as fotos que saíram dele saem da conta", async () => {
    await noSite();
    db.exec(`UPDATE momentos SET inicio = '${SABADO} 15:00:00', fim = '${SABADO} 16:00:00' WHERE id = ${HORTA}`);
    await aplicarRetag(comoD1(db), 1);
    expect((await noSite()).momentos).toEqual(["Peteca 1"]);
  });

  test("dado um retiro que ficou sem foto nenhuma, quando o cronograma muda, então a lista também é jogada fora", async () => {
    await noSite();
    db.exec("DELETE FROM fotos");
    expect((await noSite()).momentos).toEqual(["Horta 3", "Peteca 1"]);
    db.exec(`UPDATE momentos SET nome = 'Horta nova' WHERE id = ${HORTA}`);
    await aplicarRetag(comoD1(db), 1);
    expect((await noSite()).momentos).toEqual([]);
  });

  test("dado o que muda num retiro, então a lista do outro fica", async () => {
    db.exec(`INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, publicado)
      SELECT 2, serie, 98, '98-teste', '98 de teste', data_dia1, data_dia2, data_dia3, 1 FROM retiros`);
    db.prepare(SQL_FAZER_LISTA).get(1);
    db.prepare(SQL_FAZER_LISTA).get(2);
    await aplicarRetag(comoD1(db), 1);
    expect(db.prepare("SELECT retiro_id FROM listas_do_acervo").all()).toEqual([{ retiro_id: 2 }]);
  });
});

describe("cada tela do admin que mexe no tempo do retiro", () => {
  test("a do cronograma: dado um momento que muda de nome, que volta atrás ou que é excluído, então o site acompanha", async () => {
    await noSite();
    const nome = [["intent", "editar"], ["id", String(PETECA)], ["nome", "Peteca nova"]] as [string, string][];
    const { desfazer } = (await enviar(cronograma, nome)) as { desfazer: string };
    expect((await noSite()).momentos).toEqual(["Horta 3", "Peteca nova 1"]);
    await enviar(cronograma, [["intent", "desfazer"], ["desfazer", desfazer]]);
    expect((await noSite()).momentos).toEqual(["Horta 3", "Peteca 1"]);
    const plano = exclusaoNoDia(noCronograma(), PETECA);
    if (!plano.ok) throw new Error(plano.erro);
    await enviar(cronograma, [["intent", "excluir"], ["id", String(PETECA)], ["previa", assinaturaDaExclusao(plano, null)]]);
    expect((await noSite()).momentos).toEqual(["Horta 3"]);
  });

  test("a do cronograma: dado um momento novo no horário das fotos, ou dois que trocam de ordem, então o site acompanha", async () => {
    db.exec("UPDATE fotos SET capturada_em = replace(capturada_em, '10:10', '11:10') WHERE id = 3");
    await aplicarRetag(comoD1(db), 1);
    expect((await noSite()).momentos).toEqual(["Horta 2", "Peteca 1"]);
    await enviar(cronograma, [
      ["intent", "adicionar"], ["dia", SABADO], ["nome", "Pipa"], ["hora_inicio", "11:00"], ["hora_fim", "12:00"],
    ]);
    expect((await noSite()).momentos).toEqual(["Horta 2", "Pipa 1", "Peteca 1"]);
    const previa = assinaturaDaOrdem(noCronograma(), HORTA);
    const pipa = noCronograma().find((m) => m.nome === "Pipa")!.id;
    await enviar(cronograma, [["intent", "ordenar"], ["id", String(HORTA)], ["depois_de", String(pipa)], ["previa", previa]]);
    expect((await noSite()).momentos).toEqual(["Pipa 2", "Horta 1", "Peteca 1"]);
  });

  test("a da Preparação: dado um evento novo na data de uma foto, que muda de nome e que é excluído, então o site acompanha", async () => {
    db.exec("UPDATE fotos SET capturada_em = '2099-04-10 08:10:00' WHERE id = 4");
    await aplicarRetag(comoD1(db), 1);
    const eventos = async () => (await acervo()).eventos.map((e) => `${e.nome} ${e.total}`);
    expect(await eventos()).toEqual([]);
    const enviado = (campos: [string, string][]) =>
      expect(enviar(preparacao, campos)).resolves.toMatchObject({ ok: true });
    const mostrava = { nome: "Evento Alfa", data: "2099-04-10", horario: "" };
    await enviado([["intent", "adicionar"], ...Object.entries(mostrava)]);
    expect(await eventos()).toEqual(["Evento Alfa 1"]);
    await enviado(editar(1, mostrava, { nome: "Evento Beta" }));
    expect(await eventos()).toEqual(["Evento Beta 1"]);
    const previa = marcaDoEvento({ nome: "Evento Beta", data: "2099-04-10" });
    await enviado([["intent", "excluir"], ["id", "1"], ["previa", previa]]);
    expect(await eventos()).toEqual([]);
  });

  test("a do relógio: dada a câmera acertada em duas horas, então as fotos dela saem do momento", async () => {
    db.exec("UPDATE fotos SET aparelho_marca = 'Marca', aparelho_modelo = 'Modelo' WHERE momento_id = 1");
    expect((await noSite()).momentos).toEqual(["Horta 3", "Peteca 1"]);
    const pedido = { foto: "_teste/97-teste/originais/1.jpg", data: SABADO, hora: "12:10" };
    const camera = { marca: "Marca", modelo: "Modelo", serial: null };
    const previa = await montarPrevia(
      comoD1(db), 1, { camera, acao: "foto", ...pedido }, new Date(),
    );
    if (!previa.ok) throw new Error(JSON.stringify(previa.recusa));
    const resposta = (await enviar(relogio, [
      ["marca", "Marca"], ["modelo", "Modelo"], ["acao", "foto"], ...Object.entries(pedido),
      ["previa", previa.assinatura], ["ate_foto", String(previa.ateFoto)],
    ])) as Response;
    expect(await resposta.json()).toMatchObject({ ok: true });
    expect((await noSite()).momentos).toEqual(["Peteca 1"]);
  });

  test("a do upload: dada a única foto de um momento apagada, então o nome dele sai das abas, e a conta acompanha", async () => {
    vi.stubGlobal("fetch", async () => new Response("<DeleteResult/>"));
    expect((await noSite()).momentos).toEqual(["Horta 3", "Peteca 1"]);
    const chaves = { 1: "_teste/97-teste/originais/1.jpg", 4: "_teste/97-teste/originais/4.jpg" };
    const resposta = await chamar(upload, JSON.stringify({ intent: "apagar", ids: [1, 4], chaves }));
    expect(await (resposta as Response).json()).toMatchObject({ apagadas: 2, sobraram: [] });
    expect((await noSite()).momentos).toEqual(["Horta 2"]);
  });

  test("a das edições: dado o domingo que muda de data, então o dia do site muda com ele; e a edição excluída leva a lista", async () => {
    const domingo = async () => {
      const agora = await acervo();
      return [agora.dias[3].data, fotosDoFiltro(agora, { dia: "dia-3" }).length];
    };
    expect(await domingo()).toEqual([DOMINGO, 1]);
    const naTela = async () => (await lerEdicoes(comoD1(db)))[0];
    const mudada = editar(1, camposDaEdicao(await naTela()), { data_dia3: "2099-05-11" });
    await expect(enviar(retiros, mudada)).resolves.toMatchObject({ ok: true });
    expect(await domingo()).toEqual(["2099-05-11", 0]);
    db.exec("DELETE FROM fotos");
    const previa = marcaDaEdicao(await naTela());
    await expect(enviar(retiros, [["intent", "excluir"], ["id", "1"], ["previa", previa]])).resolves.toMatchObject({ ok: true });
    expect(db.prepare("SELECT COUNT(*) AS n FROM listas_do_acervo").get()).toEqual({ n: 0 });
  });
});
