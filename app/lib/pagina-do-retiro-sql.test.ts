import type { DatabaseSync } from "node:sqlite";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GradeFotos } from "../componentes/grade-fotos";
import * as rota from "../routes/retiro/capa";
import { parDoAlbum } from "./albuns.server";
import { bancoDasMigrations, comoD1 } from "./banco-de-teste";
import {
  SQL_ITENS_POR_IDS,
  SQL_RESERVA,
  itensPorIds,
  parDeReserva,
  temMidia,
} from "./retiro-publico.server";
import type { Retiro } from "./tipos";

// A página do retiro contra o SQLite montado pelas migrations: de onde saem as duas fotos, o
// que a página lê do banco, e o HTML que chega ao navegador.

let db: DatabaseSync;
let d1: D1Database;
let retiro: Retiro;

beforeEach(() => {
  db = bancoDasMigrations();
  d1 = comoD1(db);
  db.exec(`INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, publicado)
    VALUES (1, 'Recomeçar', 97, '97-teste', '97 de teste', '2099-01-02', '2099-01-03', '2099-01-04', 1)`);
  retiro = db.prepare("SELECT * FROM retiros WHERE id = 1").get() as unknown as Retiro;
});

interface Foto {
  id: number;
  quando?: string | null;
  emPe?: boolean;
  video?: boolean;
}
function foto({ id, quando = "2099-01-03 14:00:00", emPe = false, video = false }: Foto) {
  const [largura, altura] = emPe ? [4000, 6000] : [6000, 4000];
  db.prepare(
    `INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo, largura, altura, manual)
     VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0)`,
  ).run(id, `_teste/97-teste/originais/${id}.jpg`, video ? "video" : "foto", quando, quando, largura, altura);
}
function album(id: number, nome: string, fotos: number[], exclusivo = 0) {
  db.prepare("INSERT INTO albuns (id, retiro_id, nome, ordem, exclusivo) VALUES (?, 1, ?, 0, ?)").run(id, nome, exclusivo);
  fotos.forEach((fotoId, ordem) =>
    db.prepare("INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (?, ?, ?)").run(id, fotoId, ordem),
  );
}
const ids = (fotos: { id: number }[] | undefined) => fotos?.map((f) => f.id);
const primeiro = () => 0;

describe("parDoAlbum: o sorteio no álbum Instagramáveis", () => {
  test("dado o álbum com fotos dos dois tipos, então sai uma de cada, com o álbum junto", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    foto({ id: 3 });
    album(7, "instagramaveis", [3, 2]);
    const par = await parDoAlbum(d1, retiro, undefined, primeiro);
    expect(par?.album).toBe(7);
    expect(ids(par?.fotos)).toEqual([2, 3]);
  });

  test("dado um vídeo no álbum, então ele nunca sai", async () => {
    foto({ id: 1, video: true, quando: null });
    foto({ id: 2 });
    foto({ id: 3 });
    album(7, "Instagramáveis", [1, 2, 3]);
    expect(ids((await parDoAlbum(d1, retiro, undefined, primeiro))?.fotos)).toEqual([2, 3]);
  });

  test("dado um álbum com fotos e vídeos, então a lista das que podem estar no par só tem as fotos", async () => {
    foto({ id: 1 });
    foto({ id: 2, video: true, quando: null });
    foto({ id: 3, emPe: true });
    foto({ id: 4 });
    foto({ id: 5 });
    album(7, "Instagramáveis", [4, 2, 3, 1]);
    expect((await parDoAlbum(d1, retiro, undefined, primeiro))?.possiveis).toEqual([4, 3, 1]);
  });

  test("dado o álbum só com deitadas, então elas saem na ordem da curadoria, e não na do cadastro", async () => {
    foto({ id: 1 });
    foto({ id: 2 });
    album(7, "Instagramáveis", [2, 1]);
    expect(ids((await parDoAlbum(d1, retiro, undefined, primeiro))?.fotos)).toEqual([2, 1]);
  });

  test("dado o álbum exclusivo, então as fotos dele continuam saindo", async () => {
    foto({ id: 1 });
    foto({ id: 2 });
    album(7, "Instagramáveis", [1, 2], 1);
    expect(ids((await parDoAlbum(d1, retiro, undefined, primeiro))?.fotos)).toEqual([1, 2]);
  });

  test("dado o álbum com uma foto só, então sai ela sozinha", async () => {
    foto({ id: 1 });
    foto({ id: 2 });
    album(7, "Instagramáveis", [2]);
    expect(ids((await parDoAlbum(d1, retiro, undefined, primeiro))?.fotos)).toEqual([2]);
  });

  test("dado o álbum vazio, só com vídeo, ou nenhum álbum com esse nome, então nulo: valem as de reserva", async () => {
    foto({ id: 1 });
    foto({ id: 2, video: true, quando: null });
    album(8, "Partilhas", [1]);
    expect(await parDoAlbum(d1, retiro, undefined, primeiro)).toBeNull();
    album(7, "Instagramáveis", []);
    expect(await parDoAlbum(d1, retiro, undefined, primeiro)).toBeNull();
    db.exec("INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (7, 2, 0)");
    expect(await parDoAlbum(d1, retiro, undefined, primeiro)).toBeNull();
  });
});

describe("parDeReserva: enquanto o álbum não existe ou está vazio", () => {
  test("dadas fotos em todos os dias, então saem duas da tarde do segundo dia, sempre as mesmas", async () => {
    foto({ id: 1, quando: "2099-01-02 20:00:00" });
    foto({ id: 2, quando: "2099-01-03 11:59:59" });
    foto({ id: 3, quando: "2099-01-03 12:00:00" });
    foto({ id: 4, quando: "2099-01-03 15:00:00", emPe: true });
    const par = ids(await parDeReserva(d1, retiro, undefined));
    expect(par).toEqual([4, 3]);
    expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual(par);
  });

  test("dada a manhã do segundo dia com a única em pé, então ela não sai: a reserva começa ao meio-dia", async () => {
    foto({ id: 1, quando: "2099-01-03 11:59:59", emPe: true });
    foto({ id: 2, quando: "2099-01-03 12:00:00" });
    foto({ id: 3, quando: "2099-01-03 15:00:00" });
    expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual([2, 3]);
  });

  test("dado um vídeo com data, então ele nunca sai", async () => {
    foto({ id: 1 });
    foto({ id: 2 });
    foto({ id: 3, video: true, emPe: true });
    expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual([1, 2]);
  });

  test("dadas muitas fotos na tarde do segundo dia, então a cada leitura saem as mesmas duas", async () => {
    for (let id = 1; id <= 40; id++) foto({ id, emPe: id % 2 === 0 });
    const par = ids(await parDeReserva(d1, retiro, undefined));
    for (let vez = 0; vez < 5; vez++) {
      expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual(par);
    }
  });

  test("dado um retiro com uma foto só a partir dali, então saem duas das primeiras", async () => {
    foto({ id: 1, quando: "2099-01-02 20:00:00" });
    foto({ id: 2, quando: "2099-01-02 21:00:00", emPe: true });
    foto({ id: 3, quando: "2099-01-04 09:00:00", emPe: true });
    const par = ids(await parDeReserva(d1, retiro, undefined))!;
    expect([2, 3]).toContain(par[0]);
    expect(par[1]).toBe(1);
  });

  test("dado um retiro com mais de 60 fotos na tarde, então só as 60 primeiras concorrem", async () => {
    for (let id = 1; id <= 60; id++) foto({ id });
    foto({ id: 61, quando: "2099-01-03 14:00:01", emPe: true });
    const par = ids(await parDeReserva(d1, retiro, undefined))!;
    expect(par).not.toContain(61);
  });

  test("dado um retiro sem foto a partir dali, então saem duas das primeiras", async () => {
    foto({ id: 1, quando: "2099-01-02 20:00:00" });
    foto({ id: 2, quando: "2099-01-02 21:00:00", emPe: true });
    expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual([2, 1]);
  });

  test("dada foto em álbum exclusivo, então ela nunca sai: ela só existe no álbum", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    foto({ id: 3, emPe: true });
    album(8, "Partilhas", [2], 1);
    expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual([3, 1]);
  });

  test("dada uma foto só no retiro, então sai ela; dado um vídeo ou uma foto sem data, então nada", async () => {
    foto({ id: 1, video: true, quando: null });
    foto({ id: 2, quando: null });
    expect(await parDeReserva(d1, retiro, undefined)).toEqual([]);
    foto({ id: 3 });
    expect(ids(await parDeReserva(d1, retiro, undefined))).toEqual([3]);
  });
});

describe("temMidia: se o retiro já tem o que mostrar", () => {
  test("dado um vídeo só, ou uma foto só em álbum exclusivo, então tem", async () => {
    expect(await temMidia(d1, retiro)).toBe(false);
    foto({ id: 1, video: true, quando: null });
    album(8, "Partilhas", [1], 1);
    expect(await temMidia(d1, retiro)).toBe(true);
  });
});

describe("itensPorIds", () => {
  test("dados mais de 100 ids, que o D1 não aceita um a um, então voltam todos, em ordem", async () => {
    for (let id = 1; id <= 147; id++) foto({ id });
    const pedidos = Array.from({ length: 147 }, (_, i) => 147 - i);
    expect(ids(await itensPorIds(d1, retiro, pedidos, undefined))).toEqual([...pedidos].reverse());
  });

  test("dado o id de uma foto de outro retiro, então ela não volta", async () => {
    foto({ id: 1 });
    db.exec(`INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, publicado)
      VALUES (2, 'Renascer', 96, '96-teste', '96 de teste', '2098-01-02', '2098-01-03', '2098-01-04', 1)`);
    foto({ id: 2 });
    db.exec("UPDATE fotos SET retiro_id = 2 WHERE id = 2");
    expect(ids(await itensPorIds(d1, retiro, [1, 2], undefined))).toEqual([1]);
  });

  test("dada uma consulta com 101 valores, então o banco de teste recusa, como o D1; com 100, aceita", async () => {
    const consultar = async (quantos: number) => {
      const valores = Array.from({ length: quantos }, () => 1);
      return d1.prepare(`SELECT ${valores.map(() => "?").join(" + ")} AS soma`).bind(...valores).first();
    };
    expect(await consultar(100)).toEqual({ soma: 100 });
    await expect(consultar(101)).rejects.toThrow("too many SQL variables");
  });
});

// O que a página lê não cresce com o número de fotos do retiro. O plano diz por onde o banco
// começa; quantas linhas ele lê se mede no D1.
describe("o caminho do banco até as fotos", () => {
  const plano = (sql: string) =>
    db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((passo) => String(passo.detail)).join("\n");

  test("dados os ids, então ele vai direto a eles, e não por todas as fotos do retiro", () => {
    expect(plano(SQL_ITENS_POR_IDS)).toContain("SEARCH f USING INTEGER PRIMARY KEY");
  });

  test("dadas as de reserva, então ele para nas 60 primeiras, sem pôr todas em ordem antes", () => {
    expect(plano(SQL_RESERVA)).toContain("(retiro_id=? AND capturada_em>?)");
    expect(plano(SQL_RESERVA)).not.toContain("TEMP B-TREE");
  });
});

// O loader da página, com o banco do teste.
const ler = (edicao = "97-teste") =>
  rota.loader({
    context: { get: () => ({ env: { DB: d1, MIDIA_URL_PUBLICA: "https://midia.teste" } }) },
    params: { edicao },
  } as never);

const noSite = (elemento: ReturnType<typeof createElement>) =>
  renderToString(createElement(MemoryRouter, null, elemento));

// O HTML que o servidor manda.
async function desenhar(): Promise<string> {
  const Pagina = rota.default as unknown as FunctionComponent<{ loaderData: unknown }>;
  return noSite(createElement(Pagina, { loaderData: await ler() }));
}

// O que a pessoa encontra, de cima para baixo.
const emOrdem = (html: string) =>
  html
    .replace(/<picture>.*?<\/picture>/gs, "[foto]")
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const enderecosDasFotos = (html: string) =>
  [...html.matchAll(/<a [^>]*data-foto[^>]*>/g)].map(([a]) =>
    /href="([^"]*)"/.exec(a)?.[1].replaceAll("&amp;", "&"),
  );

describe("a página do retiro, do banco ao HTML", () => {
  const NOME_E_DATA = "97 Recomeçar 2 a 4 de janeiro de 2099";
  const CAMINHOS = "Ver por pastas Linha do tempo Todas as fotos";

  test("dado o HTML do servidor, então nome, data, padroeira, fotos e caminhos vêm nessa ordem", async () => {
    db.exec(`UPDATE retiros SET padroeiro_nome = 'Padroeira Sintética',
      padroeiro_invocacao = 'rogai por nós'`);
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    expect(emOrdem(await desenhar())).toBe(
      `${NOME_E_DATA} Sob a proteção de Padroeira Sintética, rogai por nós [foto] [foto] ${CAMINHOS}`,
    );
  });

  test("dados os três caminhos, então eles ficam numa navegação com nome, e cada um leva à página dele", async () => {
    foto({ id: 1 });
    const navegacao = /<nav aria-label="Visões da galeria".*?<\/nav>/s.exec(await desenhar())?.[0] ?? "";
    expect([...navegacao.matchAll(/href="([^"]*)"/g)].map(([, destino]) => destino)).toEqual([
      "/retiros/97-teste/pastas",
      "/retiros/97-teste/linha-do-tempo",
      "/retiros/97-teste/fotos",
    ]);
  });

  test("dada a padroeira sem invocação, então a linha acaba no nome dela; sem padroeira, não há linha", async () => {
    foto({ id: 1 });
    expect(emOrdem(await desenhar())).toBe(`${NOME_E_DATA} [foto] ${CAMINHOS}`);
    db.exec("UPDATE retiros SET padroeiro_nome = 'Padroeira Sintética'");
    expect(emOrdem(await desenhar())).toBe(
      `${NOME_E_DATA} Sob a proteção de Padroeira Sintética [foto] ${CAMINHOS}`,
    );
  });

  test("dado um retiro com pré-retiro, evento e álbum, então a página não mostra nenhum dos três", async () => {
    db.exec("UPDATE retiros SET data_pre = '2098-12-27'");
    foto({ id: 1 });
    foto({ id: 2, quando: "2098-08-23 10:00:00" });
    db.exec("INSERT INTO eventos (id, retiro_id, nome, data) VALUES (5, 1, 'Evento inventado', '2098-08-23')");
    db.exec("UPDATE fotos SET evento_id = 5 WHERE id = 2");
    album(8, "Álbum inventado", [1]);
    expect(emOrdem(await desenhar())).toBe(`${NOME_E_DATA} [foto] [foto] ${CAMINHOS}`);
  });

  test("dadas as duas fotos, então elas vêm junto com a página, e no computador são as de 1600px", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    const html = await desenhar();
    expect(html.match(/loading="eager"/g)).toHaveLength(2);
    expect(html).not.toContain('loading="lazy"');
    expect(html.match(/<source media="\(min-width: 1024px\)" srcset="[^"]*\/media"/gi)).toHaveLength(2);
  });

  test("dada a grade das outras páginas, então as fotos dela continuam esperando a rolagem, só com a miniatura", async () => {
    foto({ id: 1 });
    const itens = await itensPorIds(d1, retiro, [1], undefined);
    const html = noSite(createElement(GradeFotos, { itens }));
    expect(html).toContain('loading="lazy"');
    expect(html).not.toContain("<source");
  });

  test("dado o álbum com foto, então a página traz o par dele, com o álbum no endereço; com ele vazio, traz as de reserva, sem álbum", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    foto({ id: 3, quando: "2099-01-02 20:00:00" });
    foto({ id: 4, quando: "2099-01-02 20:00:00", emPe: true });
    album(7, "Instagramáveis", []);
    expect(enderecosDasFotos(await desenhar())).toEqual([
      "/retiros/97-teste/fotos?foto=2",
      "/retiros/97-teste/fotos?foto=1",
    ]);
    db.exec("INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (7, 3, 0), (7, 4, 1)");
    expect(enderecosDasFotos(await desenhar())).toEqual([
      "/retiros/97-teste/fotos?album=7&foto=4",
      "/retiros/97-teste/fotos?album=7&foto=3",
    ]);
  });

  test("dada a foto na posição 121 do álbum, contando os vídeos, então o endereço leva a segunda página, onde estão as vizinhas; na 120, não leva", async () => {
    const naCuradoria = Array.from({ length: 121 }, (_, i) => i + 1);
    for (const id of naCuradoria) foto({ id, emPe: id === 120, video: id < 120 });
    album(7, "Instagramáveis", naCuradoria);
    expect(enderecosDasFotos(await desenhar())).toEqual([
      "/retiros/97-teste/fotos?album=7&foto=120",
      "/retiros/97-teste/fotos?album=7&pagina=2&foto=121",
    ]);
  });

  test("dado um retiro sem foto nem vídeo, então a página diz isso, sem os caminhos; só com vídeo, traz os três caminhos", async () => {
    expect(emOrdem(await desenhar())).toBe(`${NOME_E_DATA} Nenhuma foto ainda.`);
    foto({ id: 1, video: true, quando: null });
    expect(emOrdem(await desenhar())).toBe(`${NOME_E_DATA} ${CAMINHOS}`);
  });

  test("dado um retiro publicado, então ele não vai para a busca, e o título é o dele; sem publicar, a página não existe", async () => {
    expect(rota.meta({ loaderData: await ler() } as never)).toEqual([
      { title: "97 de teste | Grupo Recomeçar" },
      { name: "robots", content: "noindex" },
    ]);
    db.exec("UPDATE retiros SET publicado = 0");
    await expect(ler()).rejects.toMatchObject({ status: 404 });
  });
});

describe("no navegador, durante a visita", () => {
  // o par fica guardado por retiro, e o módulo da página é um só neste arquivo: cada teste é a
  // visita a um endereço próprio
  let visitas = 0;
  let edicao: string;
  beforeEach(() => {
    edicao = `97-visita-${++visitas}`;
    db.prepare("UPDATE retiros SET slug = ?").run(edicao);
  });
  afterEach(() => vi.restoreAllMocks());

  const doServidor = (numero: number) => {
    vi.spyOn(Math, "random").mockReturnValue(numero);
    return ler(edicao);
  };
  const parNaPagina = async (numero: number) =>
    (await rota.clientLoader({
      params: { edicao },
      serverLoader: () => doServidor(numero),
    } as never)).par;
  const navegar = async (numero: number) => ids((await parNaPagina(numero)).fotos);

  test("dada a primeira leitura, quando a página é lida de novo, então o par é o mesmo, mesmo com outro sorteio no servidor", async () => {
    [1, 2, 3, 4].forEach((id) => foto({ id, emPe: id > 2 }));
    album(7, "Instagramáveis", [1, 2, 3, 4]);
    // a leitura que veio com a página passa por aqui também
    expect(rota.clientLoader.hydrate).toBe(true);
    expect(await navegar(0)).toEqual([3, 1]);
    expect(ids((await doServidor(0.99)).par.fotos)).toEqual([4, 2]);
    expect(await navegar(0.99)).toEqual([3, 1]);
  });

  test.each([
    ["sai do álbum", "DELETE FROM album_fotos WHERE foto_id = 1"],
    ["é apagada", "DELETE FROM fotos WHERE id = 1"],
  ])("dado um par guardado, quando uma das duas %s, então valem as novas, e daí em diante são elas", async (_, sql) => {
    [1, 2, 3, 4].forEach((id) => foto({ id, emPe: id > 2 }));
    album(7, "Instagramáveis", [1, 2, 3, 4]);
    expect(await navegar(0)).toEqual([3, 1]);
    db.exec(sql);
    expect(await navegar(0.99)).toEqual([4, 2]);
    expect(await navegar(0)).toEqual([4, 2]);
  });

  test("dado um par guardado, quando sai do álbum uma foto que não é dele, ou entram outras, então vale o de antes", async () => {
    [1, 2, 3, 4, 5, 6].forEach((id) => foto({ id, emPe: id % 2 === 0 }));
    album(7, "Instagramáveis", [1, 2, 3, 4]);
    expect(await navegar(0)).toEqual([2, 1]);
    db.exec("DELETE FROM album_fotos WHERE foto_id = 4");
    expect(await navegar(0.99)).toEqual([2, 1]);
    db.exec("INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (7, 5, 5), (7, 6, 6)");
    expect(await navegar(0.99)).toEqual([2, 1]);
  });

  test("dadas as de reserva, então a lista das que podem estar no par só tem as duas", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    foto({ id: 3, emPe: true, quando: "2099-01-02 20:00:00" });
    const { par } = await ler(edicao);
    expect(ids(par.fotos)).toEqual([2, 1]);
    expect(par.possiveis).toEqual([2, 1]);
  });

  test("dado um par de reserva, quando uma das duas é apagada, então vale a reserva nova", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    foto({ id: 3, emPe: true, quando: "2099-01-02 20:00:00" });
    expect(await navegar(0)).toEqual([2, 1]);
    db.exec("DELETE FROM fotos WHERE id = 2");
    expect(await navegar(0)).toEqual([3, 1]);
  });

  test("dado um par de reserva, quando uma foto nova muda as de reserva, então valem as de agora", async () => {
    foto({ id: 1, quando: "2099-01-02 20:00:00" });
    foto({ id: 2, emPe: true, quando: "2099-01-02 20:00:00" });
    expect(await navegar(0)).toEqual([2, 1]);
    foto({ id: 3 });
    foto({ id: 4, emPe: true });
    expect(await navegar(0)).toEqual([4, 3]);
  });

  test.each([
    ["é apagado", "DELETE FROM albuns WHERE id = 7"],
    ["fica vazio", "DELETE FROM album_fotos WHERE album_id = 7"],
    ["muda de nome", "UPDATE albuns SET nome = 'Álbum inventado' WHERE id = 7"],
  ])("dado um par do álbum, quando o álbum %s, então valem as de reserva", async (_, sql) => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    foto({ id: 3, quando: "2099-01-02 20:00:00" });
    foto({ id: 4, emPe: true, quando: "2099-01-02 20:00:00" });
    album(7, "Instagramáveis", [3, 4]);
    expect(await navegar(0)).toEqual([4, 3]);
    db.exec(sql);
    expect(await navegar(0)).toEqual([2, 1]);
  });

  test("dado um par guardado, quando as mesmas duas passam a sair de outro lugar, então é lá que elas abrem", async () => {
    foto({ id: 1 });
    foto({ id: 2, emPe: true });
    expect(await parNaPagina(0)).toMatchObject({ album: null, fotos: [{ id: 2 }, { id: 1 }] });
    album(7, "Instagramáveis", [1, 2]);
    expect(await parNaPagina(0)).toMatchObject({ album: 7, fotos: [{ id: 2 }, { id: 1 }] });
    db.exec("DELETE FROM albuns WHERE id = 7");
    expect(await parNaPagina(0)).toMatchObject({ album: null, fotos: [{ id: 2 }, { id: 1 }] });
  });
});
