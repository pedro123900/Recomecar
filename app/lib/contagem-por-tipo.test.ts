// O que a página de fotos carrega: a contagem por tipo ("12 fotos e 2 vídeos"), que é o
// título dela, o <title>, que diz o filtro, e o que entra e não entra na resposta. No
// próprio loader da rota contra um SQLite em memória montado pelas migrations, como em
// momento-sem-foto-publica.test.ts. Dados 100% sintéticos: datas de 2099, nomes
// inventados.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
  useLoaderData,
} from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import * as rota from "../routes/retiro/fotos";
import { FECHADO, arranjarAbas } from "./abas-da-grade";
import { SQL_ALBUM_EXISTE } from "./albuns.server";
import { venceALista } from "./banco-de-teste";
import { fundoDaPagina } from "./fundos";
import { SQL_EVENTO_EXISTE } from "./retiro-publico.server";

const SEXTA = "2099-09-25";
const SABADO = "2099-09-26";

function bancoDeTeste(): DatabaseSync {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const pasta = join(process.cwd(), "migrations");
  for (const arquivo of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(join(pasta, arquivo), "utf8"));
  }
  db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (1, 'Recomeçar', 99, '99-teste', '99º de teste',
       '2099-09-25', '2099-09-26', '2099-09-27', 1)`,
  ).run();
  return db;
}

// D1 de mentira sobre o node:sqlite: só o que o loader usa. "pedidos" guarda cada
// consulta feita.
function d1(db: DatabaseSync, pedidos: string[]): D1Database {
  return {
    prepare(sql: string) {
      pedidos.push(sql);
      let binds: unknown[] = [];
      const preparada = {
        bind(...valores: unknown[]) {
          binds = valores;
          return preparada;
        },
        async first() {
          return (db.prepare(sql).get(...(binds as never[])) as unknown) ?? null;
        },
        async all() {
          return { results: db.prepare(sql).all(...(binds as never[])) };
        },
      };
      return preparada;
    },
  } as unknown as D1Database;
}

function inserir(db: DatabaseSync, sql: string, ...valores: (string | number | null)[]) {
  return Number(db.prepare(sql).run(...valores).lastInsertRowid);
}

const momento = (
  db: DatabaseSync,
  nome: string,
  dia: string,
  inicio: string,
  fim: string,
  retiro = 1,
) =>
  inserir(
    db,
    "INSERT INTO momentos (retiro_id, nome, dia, inicio, fim) VALUES (?, ?, ?, ?, ?)",
    retiro,
    nome,
    dia,
    `${dia} ${inicio}`,
    `${dia} ${fim}`,
  );

const evento = (db: DatabaseSync, nome: string, retiro = 1) =>
  inserir(
    db,
    "INSERT INTO eventos (retiro_id, nome, data) VALUES (?, ?, '2099-08-23')",
    retiro,
    nome,
  );

let seq = 0;
const midia = (
  db: DatabaseSync,
  tipo: "foto" | "video",
  lugar: { momento?: number; evento?: number; retiro?: number; hora?: string } = {},
) => {
  seq += 1;
  const capturada = `${SABADO} ${lugar.hora ?? "09:30:00"}`;
  return inserir(
    db,
    `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo,
       momento_id, evento_id, largura, altura)
     VALUES (?, ?, ?, ?, ?, ?, ?, 400, 300)`,
    lugar.retiro ?? 1,
    `_teste/99-teste/originais/contagem${seq}.${tipo === "foto" ? "jpg" : "mp4"}`,
    tipo,
    capturada,
    capturada,
    lugar.momento ?? null,
    lugar.evento ?? null,
  );
};

function album(
  db: DatabaseSync,
  nome: string,
  exclusivo: 0 | 1,
  fotos: number[],
  { retiro = 1, ordem = 1 } = {},
): number {
  const id = inserir(
    db,
    "INSERT INTO albuns (retiro_id, nome, ordem, exclusivo) VALUES (?, ?, ?, ?)",
    retiro,
    nome,
    ordem,
    exclusivo,
  );
  fotos.forEach((foto, i) =>
    inserir(
      db,
      "INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (?, ?, ?)",
      id,
      foto,
      i + 1,
    ),
  );
  return id;
}

// o segundo retiro, para provar que nada dele aparece na página do primeiro
const outroRetiro = (db: DatabaseSync, publicado: 0 | 1) =>
  inserir(
    db,
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (2, 'Renascer', 98, '98-outro', '98º de teste',
       '2098-09-25', '2098-09-26', '2098-09-27', ?)`,
    publicado,
  );

const contexto = (db: DatabaseSync, pedidos: string[]) => {
  const env = { DB: d1(db, pedidos), MIDIA_URL_PUBLICA: "https://midia.teste" };
  return { get: () => ({ env, ctx: {} }) };
};

async function pagina(db: DatabaseSync, consulta: string, edicao = "99-teste") {
  const pedidos: string[] = [];
  const dados = await rota.loader({
    context: contexto(db, pedidos),
    params: { edicao },
    request: new Request(`http://localhost/retiros/${edicao}/fotos${consulta}`),
  } as unknown as Parameters<typeof rota.loader>[0]);
  const meta = rota.meta({ loaderData: dados } as Parameters<typeof rota.meta>[0]);
  const [{ title }] = meta;
  return { dados, total: dados.total, videos: dados.videos, title, meta, pedidos };
}

// A página desenhada no servidor, com o loader dela: o HTML que chega ao navegador.
async function desenhar(db: DatabaseSync, consulta: string): Promise<string> {
  const Pagina = rota.default as unknown as FunctionComponent<{ loaderData: unknown }>;
  const servidor = createStaticHandler([
    {
      path: "/retiros/:edicao/fotos",
      loader: (args) => rota.loader({ ...args, context: contexto(db, []) } as never),
      Component: () => createElement(Pagina, { loaderData: useLoaderData() }),
    },
  ]);
  const resposta = await servidor.query(
    new Request(`http://localhost/retiros/99-teste/fotos${consulta}`),
  );
  if (resposta instanceof Response) throw resposta;
  const router = createStaticRouter(servidor.dataRoutes, resposta);
  return renderToString(createElement(StaticRouterProvider, { router, context: resposta }));
}

// o <title> de um filtro, no retiro sintético
const titulo = (nome: string) => `${nome} | 99º de teste | Grupo Recomeçar`;

describe("contagem por tipo e <title> da página de fotos", () => {
  let db: DatabaseSync;
  let daSexta: number;
  let doSabado: number;

  beforeEach(() => {
    db = bancoDeTeste();
    daSexta = momento(db, "Momento da sexta", SEXTA, "20:00:00", "21:00:00");
    doSabado = momento(db, "Momento do sábado", SABADO, "09:00:00", "10:00:00");
  });

  test("dado um filtro com fotos e vídeos, quando a grade do tempo conta, então os dois somam o total", async () => {
    // o turno só vale num dia com dois turnos com foto
    const daTarde = momento(db, "Momento da tarde", SABADO, "14:00:00", "15:00:00");
    midia(db, "foto", { momento: daTarde });
    midia(db, "foto", { momento: daSexta });
    midia(db, "foto", { momento: doSabado });
    midia(db, "foto", { momento: doSabado });
    midia(db, "video", { momento: doSabado });
    midia(db, "video");
    expect(await pagina(db, "")).toMatchObject({
      title: titulo("Todas as fotos"),
      videos: 2,
      total: 6,
    });
    expect(await pagina(db, "?dia=dia-2&turno=manha")).toMatchObject({
      title: titulo("Sábado de manhã"),
      videos: 1,
      total: 3,
    });
  });

  test("dado um álbum com fotos e vídeos, quando a grade dele conta, então os dois somam o total", async () => {
    const id = album(db, "Álbum aberto", 0, [
      midia(db, "foto", { momento: doSabado }),
      midia(db, "video", { momento: doSabado }),
      midia(db, "video"),
    ]);
    expect(await pagina(db, `?album=${id}`)).toMatchObject({
      title: titulo("Álbum aberto"),
      videos: 2,
      total: 3,
    });
  });

  test("dado um momento ligado, quando a página carrega, então o <title> leva o nome do momento", async () => {
    midia(db, "foto", { momento: daSexta });
    expect(await pagina(db, `?momento=${daSexta}`)).toMatchObject({
      title: titulo("Momento da sexta"),
      videos: 0,
      total: 1,
    });
  });

  test("dado um vídeo que só existe num álbum exclusivo, então ele conta no álbum e não conta na grade do tempo", async () => {
    midia(db, "foto", { momento: doSabado });
    const id = album(db, "Álbum exclusivo", 1, [midia(db, "video", { momento: doSabado })]);
    expect(await pagina(db, "")).toMatchObject({ videos: 0, total: 1 });
    expect(await pagina(db, `?album=${id}`)).toMatchObject({ videos: 1, total: 1 });
  });

  test("dado um evento com todas as fotos em álbum exclusivo, quando a URL o pede, então o título é Fotos e o nome do evento não sai na resposta", async () => {
    const evento = inserir(
      db,
      "INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento reservado', '2099-08-23')",
    );
    album(db, "Álbum exclusivo", 1, [midia(db, "foto", { evento })]);
    const resposta = await pagina(db, `?evento=${evento}`);
    expect(resposta).toMatchObject({ title: titulo("Fotos"), videos: 0, total: 0 });
    expect(JSON.stringify(resposta.dados)).not.toContain("Evento reservado");
  });
});

// O endereço que pede o que não tem foto: a página precisa saber se aquilo ainda
// existe no retiro, para mostrar o X na aba, e o nome nunca sai na resposta.
describe("álbum e evento sem foto, no endereço da página", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = bancoDeTeste();
    midia(db, "foto", { momento: momento(db, "Momento", SABADO, "09:00:00", "10:00:00") });
  });

  // as abas que a página monta com a resposta: o nome de cada uma que filtra
  async function ligadas(consulta: string) {
    const { dados } = await pagina(db, consulta);
    const { abas, faixa } = arranjarAbas(dados, dados.filtros, FECHADO, "/fotos");
    return {
      ligadas: [...abas, ...(faixa?.opcoes ?? [])]
        .filter((x) => x.estado === "filtra")
        .map((x) => x.nome),
      texto: JSON.stringify(dados),
    };
  }

  test("dado um álbum que existe e ficou sem foto, então Extras e Álbuns vêm ligadas, e o nome dele não sai", async () => {
    const id = album(db, "Álbum reservado", 0, []);
    const resposta = await ligadas(`?album=${id}`);
    expect(resposta.ligadas).toEqual(["Extras", "Álbuns"]);
    expect(resposta.texto).not.toContain("Álbum reservado");
  });

  test("dado um álbum ou um evento de outro retiro, ou que não existe mais, então nenhuma aba vem ligada", async () => {
    inserir(
      db,
      `INSERT INTO retiros (id, serie, numero, slug, titulo, data_dia1, data_dia2,
         data_dia3, publicado)
       VALUES (2, 'Renascer', 98, '98-outro', '98º de teste',
         '2098-09-25', '2098-09-26', '2098-09-27', 1)`,
    );
    const albumDeOutro = inserir(
      db,
      "INSERT INTO albuns (retiro_id, nome, ordem, exclusivo) VALUES (2, 'Álbum de outro', 1, 0)",
    );
    const eventoDeOutro = inserir(
      db,
      "INSERT INTO eventos (retiro_id, nome, data) VALUES (2, 'Evento de outro', '2098-08-23')",
    );
    for (const consulta of [
      `?album=${albumDeOutro}`,
      `?evento=${eventoDeOutro}`,
      "?album=999",
      "?evento=999",
    ]) {
      expect((await ligadas(consulta)).ligadas, consulta).toEqual([]);
    }
  });

  test("dado um evento com todas as fotos em álbum exclusivo, então ele vale como sem foto: Extras e Preparação vêm ligadas, e o nome dele não sai", async () => {
    const evento = inserir(
      db,
      "INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento reservado', '2099-08-23')",
    );
    album(db, "Álbum exclusivo", 1, [midia(db, "foto", { evento })]);
    const resposta = await ligadas(`?evento=${evento}`);
    expect(resposta.ligadas).toEqual(["Extras", "Preparação"]);
    expect(resposta.texto).not.toContain("Evento reservado");
  });
});

describe("o que é de outro retiro", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = bancoDeTeste();
    midia(db, "foto", { momento: momento(db, "Momento", SABADO, "09:00:00", "10:00:00") });
  });

  test("dados um álbum, um evento e fotos de outro retiro, quando o endereço os pede, então nem a foto nem o nome saem", async () => {
    outroRetiro(db, 1);
    const doMomento = midia(db, "foto", {
      retiro: 2,
      momento: momento(db, "Momento de outro", "2098-09-26", "09:00:00", "10:00:00", 2),
    });
    const eventoDeOutro = evento(db, "Evento de outro", 2);
    const doEvento = midia(db, "foto", { retiro: 2, evento: eventoDeOutro });
    const albumDeOutro = album(db, "Álbum de outro", 0, [doMomento], { retiro: 2 });
    // e uma sem momento e sem evento, que lá é Geral
    midia(db, "foto", { retiro: 2 });
    for (const [consulta, total] of [
      ["", 1],
      [`?foto=${doMomento}`, 1],
      [`?album=${albumDeOutro}`, 0],
      [`?album=${albumDeOutro}&foto=${doMomento}`, 0],
      [`?evento=${eventoDeOutro}`, 0],
      [`?evento=${eventoDeOutro}&foto=${doEvento}`, 0],
    ] as const) {
      const { dados } = await pagina(db, consulta);
      expect(dados, consulta).toMatchObject({
        total,
        fotoAberta: null,
        geral: false,
        vazio: null,
      });
      expect(dados.itens, consulta).toHaveLength(total);
      expect(JSON.stringify(dados), consulta).not.toContain("de outro");
    }
  });

  test("dado um retiro que não foi publicado, então a página dele não existe", async () => {
    outroRetiro(db, 0);
    midia(db, "foto", { retiro: 2 });
    await expect(pagina(db, "", "98-outro")).rejects.toMatchObject({ status: 404 });
  });
});

describe("as listas que as abas recebem", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = bancoDeTeste();
    midia(db, "foto", { momento: momento(db, "Momento", SABADO, "09:00:00", "10:00:00") });
  });

  test("dadas só fotos de momento e de evento, então não há nada em Geral; com uma foto fora dos dois, então há", async () => {
    midia(db, "foto", { evento: evento(db, "Evento") });
    expect((await pagina(db, "")).dados.geral).toBe(false);
    midia(db, "foto");
    venceALista(db);
    expect((await pagina(db, "")).dados.geral).toBe(true);
  });

  test("dados dois álbuns com foto, então eles vêm na ordem da curadoria, e não na do cadastro", async () => {
    const foto = midia(db, "foto");
    album(db, "Segundo", 0, [foto], { ordem: 2 });
    album(db, "Primeiro", 0, [foto], { ordem: 1 });
    const { dados } = await pagina(db, "");
    expect(dados.albuns.map((a) => a.nome)).toEqual(["Primeiro", "Segundo"]);
  });

  test("dado um álbum ou um evento com foto, então a página não pergunta ao banco se ele existe, porque a lista já diz", async () => {
    const doEndereco = evento(db, "Evento");
    midia(db, "foto", { evento: doEndereco });
    const comFoto = album(db, "Álbum", 0, [midia(db, "foto")]);
    const perguntas = async (consulta: string) =>
      (await pagina(db, consulta)).pedidos.filter((sql) =>
        [SQL_ALBUM_EXISTE, SQL_EVENTO_EXISTE].includes(sql),
      );
    expect(await perguntas("")).toEqual([]);
    expect(await perguntas(`?album=${comFoto}`)).toEqual([]);
    expect(await perguntas(`?evento=${doEndereco}`)).toEqual([]);
    // só o que não está na lista: pode ter ficado sem foto ou não existir mais
    expect(await perguntas("?album=999")).toEqual([SQL_ALBUM_EXISTE]);
    expect(await perguntas("?evento=999")).toEqual([SQL_EVENTO_EXISTE]);
  });
});

describe("mais fotos do que cabem numa página", () => {
  let db: DatabaseSync;
  let ids: number[];

  beforeEach(() => {
    db = bancoDeTeste();
    // 125 fotos, uma por segundo: 120 na primeira página e 5 na segunda
    ids = Array.from({ length: 125 }, (_, i) => {
      const [minuto, segundo] = [Math.floor(i / 60), i % 60].map((n) =>
        String(n).padStart(2, "0"),
      );
      return midia(db, "foto", { hora: `10:${minuto}:${segundo}` });
    });
  });

  test("dado ?pagina=2, então a grade do tempo traz da foto 121 em diante, e a primeira, só as 120", async () => {
    const { dados } = await pagina(db, "?pagina=2");
    expect(dados.pag).toMatchObject({ pagina: 2, paginas: 2 });
    expect(dados.itens.map((i) => i.id)).toEqual(ids.slice(120));
    expect((await pagina(db, "")).dados.itens.map((i) => i.id)).toEqual(ids.slice(0, 120));
  });

  test("dado um álbum exclusivo, então a segunda página traz o resto, na ordem da curadoria, e a foto dele que está em outra página abre", async () => {
    const daCuradoria = [...ids].reverse();
    const id = album(db, "Álbum exclusivo", 1, daCuradoria);
    const { dados } = await pagina(db, `?album=${id}&pagina=2`);
    expect(dados.itens.map((i) => i.id)).toEqual(daCuradoria.slice(120));
    const ultima = daCuradoria[124];
    expect((await pagina(db, `?album=${id}&foto=${ultima}`)).dados.fotoAberta?.id).toBe(ultima);
  });

  test("dada uma foto de outro álbum, e não do que está no endereço, então ela não abre", async () => {
    const id = album(db, "Álbum aberto", 0, [ids[0]]);
    album(db, "Álbum exclusivo", 1, [ids[5]]);
    expect((await pagina(db, `?album=${id}&foto=${ids[5]}`)).dados.fotoAberta).toBeNull();
  });
});

test("dada a página de fotos, com ou sem filtro, então ela pede para não ser indexada", async () => {
  const db = bancoDeTeste();
  for (const consulta of ["", "?dia=dia-2"]) {
    const { meta } = await pagina(db, consulta);
    expect(meta).toContainEqual({ name: "robots", content: "noindex" });
  }
});

describe("retiro sem foto pública nenhuma", () => {
  test("com ou sem filtro no endereço, então não há abas, e o título é a frase no lugar do número", async () => {
    const db = bancoDeTeste();
    const vazio = album(db, "Álbum ainda vazio", 0, []);
    for (const consulta of ["", "?dia=dia-2", "?momento=geral", `?album=${vazio}`]) {
      const html = await desenhar(db, consulta);
      expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1], consulta).toBe("Nenhuma foto ainda");
      expect(html, consulta).not.toContain('aria-label="Filtros"');
    }
    // com a primeira foto, o número e as abas entram no lugar dela
    midia(db, "foto");
    venceALista(db);
    const html = await desenhar(db, "");
    expect(html).toContain("1 foto");
    expect(html).toContain('aria-label="Filtros"');
    expect(html).not.toContain("Nenhuma foto ainda");
  });

  test("dado um filtro no endereço, então a página é a mesma de quem chega sem filtro", async () => {
    const db = bancoDeTeste();
    momento(db, "Momento que ainda vai acontecer", SABADO, "09:00:00", "10:00:00");
    const vazio = album(db, "Álbum ainda vazio", 0, []);
    for (const consulta of ["", "?dia=dia-2", "?momento=geral", `?album=${vazio}`, "?evento=999"]) {
      const resposta = await pagina(db, consulta);
      expect(resposta, consulta).toMatchObject({ title: titulo("Todas as fotos"), total: 0 });
      expect(resposta.dados.filtros, consulta).toEqual({});
      expect(JSON.stringify(resposta.dados)).not.toContain("ainda");
    }
  });
});

describe("o fundo da página com uma foto no endereço", () => {
  test("dada uma foto que abre, então o fundo é preto; dada uma que não existe, então é claro", async () => {
    const db = bancoDeTeste();
    const existe = midia(db, "foto");
    const reservada = midia(db, "foto");
    album(db, "Álbum exclusivo", 1, [reservada]);
    const fundo = async (consulta: string) => {
      const { dados } = await pagina(db, consulta);
      return fundoDaPagina([{ handle: undefined }, { ...rota, loaderData: dados }]);
    };
    expect(await fundo("")).toBe("claro");
    expect(await fundo(`?foto=${existe}`)).toBe("preto");
    // fora da página de agora, ela abre sozinha
    expect(await fundo(`?dia=dia-1&foto=${existe}`)).toBe("preto");
    // a foto de álbum exclusivo só existe no álbum
    expect(await fundo(`?foto=${reservada}`)).toBe("claro");
    expect(await fundo("?foto=999")).toBe("claro");
    expect(await fundo("?foto=abc")).toBe("claro");
  });

  test("dada a página que não carregou, porque o retiro não existe, então o fundo é claro", () => {
    expect(fundoDaPagina([{ handle: undefined }, { ...rota, loaderData: undefined }])).toBe("claro");
  });
});
