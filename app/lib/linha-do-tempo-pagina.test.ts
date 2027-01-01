// A linha do tempo inteira: o próprio loader da rota contra um SQLite em memória montado pelas
// migrations, e o HTML que sai dele. Aqui se confere o que vai e o que não vai para o
// navegador; onde cada coisa entra é de linha-do-tempo.test.ts. Dados 100% sintéticos: datas de
// 2099, nomes inventados.

import type { DatabaseSync } from "node:sqlite";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
  useLoaderData,
} from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import * as rota from "../routes/retiro/linha-do-tempo";
import { bancoDasMigrations, comoD1, venceALista } from "./banco-de-teste";

const SEXTA = "2099-05-08";
const SABADO = "2099-05-09";

let db: DatabaseSync;
beforeEach(() => {
  db = bancoDasMigrations();
  db.exec(`INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, publicado)
    VALUES (1, 'Recomeçar', 97, '97-teste', '97 de teste', '${SEXTA}', '${SABADO}', '2099-05-10', 1)`);
});

function momento(nome: string, dia: string, de: string, ate: string, fotos: number, doLado = 0): number {
  const { lastInsertRowid } = db
    .prepare("INSERT INTO momentos (retiro_id, nome, dia, inicio, fim, ao_mesmo_tempo) VALUES (1, ?, ?, ?, ?, ?)")
    .run(nome, dia, `${dia} ${de}:00`, `${dia} ${ate}:00`, doLado);
  const id = Number(lastInsertRowid);
  for (let i = 0; i < fotos; i++) foto(id, `${dia} ${de}:${String(i).padStart(2, "0")}`);
  return id;
}

let proxima = 1;
function foto(momentoId: number | null, quando: string): number {
  const id = proxima++;
  db.prepare(
    `INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo, momento_id, largura, altura, manual)
     VALUES (?, 1, ?, 'foto', ?, ?, ?, 6000, 4000, 0)`,
  ).run(id, `_teste/97-teste/originais/${id}.jpg`, quando, quando, momentoId);
  return id;
}

// colocada à mão no momento, e sem data, como todo vídeo
function semData(momentoId: number, tipo: "foto" | "video"): number {
  const id = proxima++;
  db.prepare(
    `INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, momento_id, largura, altura, manual, dia_manual)
     VALUES (?, 1, ?, ?, ?, 6000, 4000, 1, 'dia-2')`,
  ).run(id, `_teste/97-teste/originais/${id}.jpg`, tipo, momentoId);
  return id;
}

const Pagina = rota.default as unknown as FunctionComponent<{ loaderData: unknown }>;

// de 15 em 15 minutos, desde as 8:00
function emSequencia(quantos: number, fotos: number) {
  const hora = (n: number) => `${String(8 + Math.floor(n / 4)).padStart(2, "0")}:${String((n % 4) * 15).padStart(2, "0")}`;
  for (let i = 0; i < quantos; i++) momento(`Momento ${i}`, SABADO, hora(i), hora(i + 1), fotos);
}

// o que o loader manda ao navegador, o HTML que o servidor escreve com isso, e quantas vezes o
// banco foi lido
async function abrir(): Promise<{ dados: string; html: string; consultas: number }> {
  let consultas = 0;
  const d1 = comoD1(db);
  const DB = { ...d1, prepare: (sql: string) => (consultas++, d1.prepare(sql)) };
  const context = { get: () => ({ env: { DB, MIDIA_URL_PUBLICA: "" } }) };
  const servidor = createStaticHandler([
    {
      id: "linha",
      path: "/retiros/:edicao/linha-do-tempo",
      loader: (args) => rota.loader({ ...args, context } as never),
      Component: () => createElement(Pagina, { loaderData: useLoaderData() }),
    },
  ]);
  const resposta = await servidor.query(new Request("http://localhost/retiros/97-teste/linha-do-tempo"));
  if (resposta instanceof Response) throw resposta;
  if (resposta.errors) throw Object.values(resposta.errors)[0];
  const router = createStaticRouter(servidor.dataRoutes, resposta);
  return {
    consultas,
    dados: JSON.stringify(resposta.loaderData),
    // sem as marcas que o React põe entre um texto e outro
    html: renderToString(createElement(StaticRouterProvider, { router, context: resposta, hydrate: false })).replaceAll("<!-- -->", ""),
  };
}
// o texto de cada título, com o nível dele: "h2 Sexta"
const titulos = (html: string) =>
  [...html.matchAll(/<(h[1-6])[^>]*>(.*?)<\/\1>/g)].map(([, nivel, texto]) => `${nivel} ${texto}`);
const links = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map(([, url]) => url.replaceAll("&amp;", "&"));

describe("a página da linha do tempo", () => {
  test("dada a página, então ela volta para o retiro, tem o título certo e noindex, e termina no céu", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 1);
    const { html } = await abrir();
    expect(html).toMatch(/^<main class="pagina"><header[^>]*><a[^>]* href="\/retiros\/97-teste"[^>]*>.*?97 de teste.*?<\/a><h1>Linha do tempo<\/h1>/);
    expect(html).toMatch(/<footer[^>]* class="ceu">.*<\/footer><\/main>$/);
    expect(rota.meta({ loaderData: { retiro: { titulo: "97 de teste" } } } as never)).toEqual([
      { title: "Linha do tempo | 97 de teste | Grupo Recomeçar" },
      { name: "robots", content: "noindex" },
    ]);
  });

  test("dado um dia, então ele é uma parte da página com o nome e a data, e a data aparece junto do nome", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 1);
    const { html } = await abrir();
    expect(html).toContain('<section id="dia-2" aria-label="Sábado, 9 de maio de 2099"');
    // o tabindex deixa a aba levar o foco até ele
    expect(html).toContain('<h2 tabindex="-1">Sábado</h2><p>9 de maio de 2099</p>');
  });

  test("dado um retiro com 40 momentos de três fotos, então saem as 120", async () => {
    emSequencia(40, 3);
    const { html } = await abrir();
    expect(html.match(/data-foto=/g)).toHaveLength(120);
  });

  test("dado um retiro com 1 ou com 40 momentos, então o banco é lido o mesmo número de vezes", async () => {
    emSequencia(1, 3);
    const { consultas } = await abrir();
    emSequencia(39, 3);
    venceALista(db);
    expect((await abrir()).consultas).toBe(consultas);
  });

  test("dado um momento com mais de três fotos, então o nome e \"Ver as 5\" levam ao dia e ao momento; com três, nenhum dos dois", async () => {
    const horta = momento("Horta", SABADO, "10:00", "11:00", 5);
    const peteca = momento("Peteca", SABADO, "11:00", "12:00", 3);
    const { html } = await abrir();
    const grade = `/retiros/97-teste/fotos?dia=dia-2&momento=`;
    expect(html).toContain("Ver as 5");
    expect(html.match(/Ver as/g)).toHaveLength(1);
    expect(links(html)).toContain(`${grade}${horta}`);
    expect(links(html)).not.toContain(`${grade}${peteca}`);
    // e cada foto abre no dia e no momento dela
    expect(links(html).filter((url) => /&foto=\d+$/.test(url) && url.startsWith(`${grade}${horta}&`))).toHaveLength(3);
    expect(links(html).filter((url) => /&foto=\d+$/.test(url) && url.startsWith(`${grade}${peteca}&`))).toHaveLength(3);
  });

  test("dado um momento com mil fotos e um vídeo, então \"Ver as 1.001\"", async () => {
    const horta = momento("Horta", SABADO, "10:00", "11:00", 0);
    for (let i = 0; i < 1000; i++) semData(horta, "foto");
    semData(horta, "video");
    expect((await abrir()).html).toContain("Ver as 1.001");
  });

  test("dado um momento com música, então o leitor de tela ouve \"Música: \" antes dela; sem música, nada", async () => {
    const horta = momento("Horta", SABADO, "10:00", "11:00", 1);
    momento("Peteca", SABADO, "11:00", "12:00", 1);
    db.exec(`UPDATE momentos SET musica = 'Canção sintética' WHERE id = ${horta}`);
    const { html } = await abrir();
    expect(html).toMatch(/Horta<\/h3><p><svg.*?<\/svg><span class="sr-only">Música: <\/span>Canção sintética<\/p>/);
    expect(html).toContain('Peteca</h3></div><div data-forma="poucas"');
  });

  test("dado o que tem mais fotos no turno, então só ele sai maior, e a forma das fotos vai pronta no HTML", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 4);
    momento("Peteca", SABADO, "11:00", "12:00", 3);
    const { html } = await abrir();
    expect(html).toMatch(/<div class="tempo-momento tempo-maior">.*?Horta.*?Ver as 4.*?<div data-forma="esquerda" style="--menores:calc\(\(100% - 4px\) \* 0\.33333 - 2\.000px\)"/);
    expect(html).toMatch(/<div class="tempo-momento">.*?Peteca.*?<div data-forma="fileira"/);
  });

  test("dados dois ao mesmo tempo, então eles saem juntos, embaixo da frase que diz isso", async () => {
    momento("Karaokê", SABADO, "18:00", "19:00", 1);
    momento("Pebolim", SABADO, "18:10", "18:40", 1, 1);
    const { html } = await abrir();
    expect(html).toMatch(/<div class="tempo-juntos"><p>Ao mesmo tempo<\/p><div><div class="tempo-momento">.*Karaokê.*Pebolim/);
  });

  test("dado outro retiro nas mesmas datas, então os momentos dele não mexem nos deste", async () => {
    momento("Karaokê", SABADO, "18:00", "19:00", 1);
    momento("Pebolim", SABADO, "18:10", "18:40", 1, 1);
    const { html } = await abrir();
    db.exec(`INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2, data_dia3, publicado)
      SELECT 2, serie, 98, '98-teste', '98 de teste', data_dia1, data_dia2, data_dia3, 1 FROM retiros`);
    db.exec(`INSERT INTO momentos (retiro_id, nome, dia, inicio, fim)
      VALUES (2, 'Bingo', '${SABADO}', '${SABADO} 18:05:00', '${SABADO} 19:00:00')`);
    venceALista(db);
    expect((await abrir()).html).toBe(html);
  });

  test("dado um momento com 360 fotos e vídeos, então cada foto daqui abre na página da grade em que está, contando os vídeos", async () => {
    const horta = momento("Horta", SABADO, "10:00", "11:00", 0);
    const enderecos = Array.from({ length: 360 }, (_, i) => {
      const id = semData(horta, i % 2 === 0 ? "video" : "foto");
      const pagina = ["", "&pagina=2", "&pagina=3"][Math.floor(i / 120)];
      return `/retiros/97-teste/fotos?dia=dia-2&momento=${horta}${pagina}&foto=${id}`;
    });
    const daqui = links((await abrir()).html).filter((url) => url.includes("&foto="));
    expect(daqui).toHaveLength(3);
    expect(daqui.filter((url) => !enderecos.includes(url))).toEqual([]);
    expect(daqui.join()).toContain("&pagina=");
  });

  test("dado um momento num dia que saiu das datas do retiro, então ele não aparece, nem o nome dele sai na resposta", async () => {
    momento("Origami", "2099-05-02", "10:00", "11:00", 4);
    momento("Ciranda", SEXTA, "19:00", "20:00", 1);
    const { dados, html } = await abrir();
    expect(titulos(html)).toEqual(["h1 Linha do tempo", "h2 Sexta", "h3 Ciranda"]);
    expect(`${dados}${html}`).not.toContain("Origami");
  });

  test("dados dois dias com foto, então há uma aba para cada, com a primeira ligada; dado um só, nenhuma", async () => {
    momento("Ciranda", SEXTA, "19:00", "20:00", 1);
    expect((await abrir()).html).not.toContain('aria-label="Dias"');
    momento("Horta", SABADO, "10:00", "11:00", 1);
    venceALista(db);
    const { html } = await abrir();
    expect(html).toMatch(/<nav aria-label="Dias" data-turno="noite"/);
    expect(html).toMatch(/<a href="#dia-1" aria-current="true"[^>]*>.*?Sexta/);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html.match(/com-pes/g)).toHaveLength(1);
    expect(html).toContain('<section id="dia-2"');
  });

  test("dado um dia de dois turnos, então o turno é h3 e o momento, h4; dado um dia de um só, o momento é h3", async () => {
    momento("Ciranda", SEXTA, "19:00", "20:00", 1);
    momento("Horta", SABADO, "10:00", "11:00", 1);
    momento("Futebol", SABADO, "15:00", "16:00", 1);
    expect(titulos((await abrir()).html)).toEqual([
      "h1 Linha do tempo",
      "h2 Sexta",
      "h3 Ciranda",
      "h2 Sábado",
      "h3 Manhã",
      "h4 Horta",
      "h3 Tarde",
      "h4 Futebol",
    ]);
  });

  test("dado um momento, então as fotos dele são as mesmas de antes do desenho novo", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 40);
    const primeira = proxima - 40;
    const { html } = await abrir();
    // tiradas do código de antes, para este momento, com a semente "97-teste:1"
    expect([...html.matchAll(/data-foto="(\d+)"/g)].map(([, id]) => Number(id) - primeira + 1)).toEqual([7, 14, 23]);
  });

  test("dada outra leitura, com a mesma lista ou com outra, então as fotos de cada momento são as mesmas", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 40);
    const fotos = async () => (await abrir()).html.match(/data-foto="\d+"/g);
    const primeira = await fotos();
    expect(primeira).toHaveLength(3);
    expect(await fotos()).toEqual(primeira);
    venceALista(db);
    expect(await fotos()).toEqual(primeira);
  });

  test("dado um retiro sem foto em momento, então a página diz isso, sem abas", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 0);
    foto(null, `${SABADO} 12:00:00`);
    const { html } = await abrir();
    expect(html).toContain("Nenhuma foto nos momentos ainda.");
    expect(titulos(html)).toEqual(["h1 Linha do tempo"]);
  });

  test("dado um retiro que não está publicado, então 404", async () => {
    db.exec("UPDATE retiros SET publicado = 0");
    await expect(abrir()).rejects.toMatchObject({ status: 404 });
  });

  test("dada a edição que sai do ar depois de uma visita, então 404 também com a lista de antes", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 1);
    await abrir();
    db.exec("UPDATE retiros SET publicado = 0");
    await expect(abrir()).rejects.toMatchObject({ status: 404 });
  });
});

// É a regra do PR #20: quem abre a página antes do retiro não pode ler o cronograma nela.
describe("o que não sai do servidor", () => {
  test("dado um momento sem foto pública, então o nome dele não sai, nem quando quem está do lado tem foto", async () => {
    momento("Surpresa sem foto", SABADO, "10:00", "11:00", 0);
    momento("Pebolim", SABADO, "10:10", "10:40", 4, 1);
    const exclusiva = momento("Surpresa do álbum", SABADO, "12:00", "13:00", 1);
    db.exec("INSERT INTO albuns (id, retiro_id, nome, ordem, exclusivo) VALUES (7, 1, 'Partilha sintética', 0, 1)");
    db.exec(`INSERT INTO album_fotos (album_id, foto_id, ordem) SELECT 7, id, 0 FROM fotos WHERE momento_id = ${exclusiva}`);
    const { dados, html } = await abrir();
    expect(html).toContain("Pebolim");
    expect(html).not.toContain("Ao mesmo tempo");
    expect(`${dados}${html}`).not.toMatch(/Surpresa|Partilha/);
  });

  test("dada a única foto de um momento apagada, então nem com a lista de antes o nome dele sai", async () => {
    const horta = momento("Horta", SABADO, "10:00", "11:00", 1);
    momento("Peteca", SABADO, "11:00", "12:00", 1);
    expect((await abrir()).html).toContain("Horta");
    db.exec(`DELETE FROM fotos WHERE momento_id = ${horta}`);
    const { dados, html } = await abrir();
    expect(html).toContain("Peteca");
    expect(`${dados}${html}`).not.toContain("Horta");
  });

  test("dada uma foto que entrou num álbum exclusivo, então nem com a lista de antes ela sai", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 3);
    const reservada = proxima - 1;
    expect((await abrir()).dados).toContain(`originais/${reservada}.jpg`);
    db.exec("INSERT INTO albuns (id, retiro_id, nome, ordem, exclusivo) VALUES (7, 1, 'Partilha sintética', 0, 1)");
    db.exec(`INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (7, ${reservada}, 0)`);
    const { dados, html } = await abrir();
    expect(html.match(/data-foto=/g)).toHaveLength(2);
    expect(`${dados}${html}`).not.toContain(`originais/${reservada}.jpg`);
  });

  test("dado um momento com foto, então a hora dele não sai", async () => {
    momento("Horta", SABADO, "10:00", "11:00", 1);
    const { dados, html } = await abrir();
    expect(`${dados}${html}`).not.toMatch(/10:00|11:00|inicio|"fim"/);
  });
});
