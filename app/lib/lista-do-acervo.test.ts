// A lista pronta das fotos públicas (migration 0010), contra um SQLite em memória montado pelas
// migrations: o que entra nela, as contas em cima dela e por quanto tempo ela vale. Quem a joga
// fora no admin é de routes/admin/lista-esquecida.test.ts. Dados 100% sintéticos: datas de 2099,
// nomes inventados.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { loader } from "../routes/retiro/fotos";
import * as pastas from "../routes/retiro/pastas";
import * as pastasDia from "../routes/retiro/pastas-dia";
import { acervoDeAgora, bancoDasMigrations, comoD1, venceALista } from "./banco-de-teste";
import { faixasDosDias } from "./faixas";
import { analisarFiltros, condicoesGrade, sorteioEstavel } from "./galeria";
import { fotosDoFiltro, pastaDoDia } from "./lista-do-acervo";
import { SQL_FAZER_LISTA, SQL_RETIRO_COM_LISTA, carregarAcervo } from "./lista-do-acervo.server";
import { ORDEM_CRONOLOGICA, SEM_ALBUM_EXCLUSIVO } from "./retiro-publico.server";

const RETIRO = {
  data_pre: "2099-05-02",
  data_dia1: "2099-05-08",
  data_dia2: "2099-05-09",
  data_dia3: "2099-05-10",
};
const SABADO = RETIRO.data_dia2;

let db: DatabaseSync;
beforeEach(() => {
  db = bancoDasMigrations();
  const inserir = db.prepare(
    `INSERT INTO retiros (id, serie, numero, slug, titulo, data_pre, data_dia1, data_dia2,
       data_dia3, publicado)
     VALUES (?, 'Recomeçar', ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  const datas = Object.values(RETIRO);
  inserir.run(1, 97, "97-teste", "97 de teste", ...datas);
  inserir.run(2, 98, "98-teste", "98 de teste", ...datas);
});

const inserir = (sql: string, ...valores: (string | number | null)[]) =>
  Number(db.prepare(sql).run(...valores).lastInsertRowid);

const momento = (nome: string, dia: string, inicio: string, retiro = 1) =>
  inserir(
    "INSERT INTO momentos (retiro_id, nome, dia, inicio, fim) VALUES (?, ?, ?, ?, ?)",
    retiro,
    nome,
    dia,
    inicio,
    `${inicio.slice(0, 10)} 23:59:00`,
  );

const evento = (nome: string, data: string, horario: string, retiro = 1) =>
  inserir(
    "INSERT INTO eventos (retiro_id, nome, data, horario) VALUES (?, ?, ?, ?)",
    retiro,
    nome,
    data,
    horario,
  );

interface Foto {
  quando?: string | null;
  momento?: number;
  evento?: number;
  dia?: string;
  tipo?: "foto" | "video";
  retiro?: number;
}
let seq = 0;
const foto = ({ quando = null, momento, evento, dia, tipo = "foto", retiro = 1 }: Foto = {}) =>
  inserir(
    `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo, momento_id,
       evento_id, largura, altura, manual, dia_manual)
     VALUES (?, ?, ?, ?, ?, ?, ?, 6000, 4000, ?, ?)`,
    retiro,
    `_teste/97-teste/originais/lista${(seq += 1)}.jpg`,
    tipo,
    quando,
    quando,
    momento ?? null,
    evento ?? null,
    dia ? 1 : 0,
    dia ?? null,
  );

function album(nome: string, exclusivo: 0 | 1, fotos: number[], ordem = 0): number {
  const id = inserir(
    "INSERT INTO albuns (retiro_id, nome, ordem, exclusivo) VALUES (1, ?, ?, ?)",
    nome,
    ordem,
    exclusivo,
  );
  for (const f of fotos) inserir("INSERT INTO album_fotos (album_id, foto_id) VALUES (?, ?)", id, f);
  return id;
}

const acervo = () => acervoDeAgora(db, RETIRO);

describe("o que está na lista", () => {
  test("dadas fotos com hora e sem, então elas vêm na ordem da hora, no empate a que entrou antes, e as sem hora no fim", () => {
    const semHora = foto();
    const tarde = foto({ quando: `${SABADO} 15:00:00` });
    const empate1 = foto({ quando: `${SABADO} 09:00:00` });
    const empate2 = foto({ quando: `${SABADO} 09:00:00` });
    const video = foto({ tipo: "video" });
    const { fotos } = acervo();
    expect(fotos.map((f) => f.id)).toEqual([empate1, empate2, tarde, semHora, video]);
    expect(fotos.map((f) => f.video)).toEqual([false, false, false, false, true]);
  });

  test("dado um momento com foto, um sem e um que só tem foto em álbum exclusivo, então só o primeiro existe para fora, e o servidor conhece os três", () => {
    const horta = momento("Horta", SABADO, `${SABADO} 10:00:00`);
    momento("Surpresa sem foto", SABADO, `${SABADO} 08:00:00`);
    const doAlbum = momento("Surpresa do álbum", SABADO, `${SABADO} 14:00:00`);
    const daHorta = [foto({ quando: `${SABADO} 10:10:00`, momento: horta }), foto({ momento: horta, dia: "dia-2" })];
    album("Reservado", 1, [foto({ quando: `${SABADO} 14:10:00`, momento: doAlbum })]);
    const { momentos, cronograma, idsDoMomento } = acervo();
    expect(momentos).toEqual([
      { id: horta, nome: "Horta", dia: SABADO, inicio: `${SABADO} 10:00:00` },
    ]);
    expect(cronograma.map((m) => m.nome)).toEqual(["Surpresa sem foto", "Horta", "Surpresa do álbum"]);
    expect([...idsDoMomento]).toEqual([[horta, daHorta]]);
  });

  test("dados dois eventos com foto, um vazio e um só em álbum exclusivo, então vêm os dois, pelo dia e pelo horário, com a conta de cada um", () => {
    const noite = evento("Evento da noite", "2099-04-10", "20:00:00");
    const cedo = evento("Evento da manhã", "2099-04-10", "08:00:00");
    evento("Vazio", "2099-04-01", "08:00:00");
    const reservado = evento("Evento reservado", "2099-04-02", "08:00:00");
    foto({ quando: "2099-04-10 20:10:00", evento: noite });
    foto({ quando: "2099-04-10 08:10:00", evento: cedo });
    foto({ quando: "2099-04-10 08:20:00", evento: cedo, tipo: "video" });
    album("Reservado", 1, [foto({ quando: "2099-04-02 08:10:00", evento: reservado })]);
    const { eventos, fotos, idsDoMomento } = acervo();
    expect(eventos).toEqual([
      { id: cedo, nome: "Evento da manhã", data: "2099-04-10", total: 2 },
      { id: noite, nome: "Evento da noite", data: "2099-04-10", total: 1 },
    ]);
    // foto de evento não é de momento nenhum, nem de Geral
    expect(fotos.map((f) => [f.momento, f.evento])).toEqual([[null, cedo], [null, cedo], [null, noite]]);
    expect(idsDoMomento.size).toBe(0);
  });

  test.each([
    ["sem hora", {}],
    ["com hora", { quando: `${SABADO} 10:00:00` }],
  ])("dada uma foto só, %s e fora de momento e de evento, então há Geral", (_, dela) => {
    foto(dela);
    expect(acervo().geral).toBe(true);
  });

  test("dados um álbum aberto, um exclusivo e um vazio, então vêm os dois com foto, na ordem da curadoria", () => {
    const [a, b] = [foto(), foto()];
    const segundo = album("Segundo", 1, [a, b], 2);
    const primeiro = album("Primeiro", 0, [a], 1);
    album("Vazio", 0, [], 0);
    expect(acervo().albuns).toEqual([
      { id: primeiro, nome: "Primeiro", grupo: null, cor: null, exclusivo: 0, total: 1 },
      { id: segundo, nome: "Segundo", grupo: null, cor: null, exclusivo: 1, total: 2 },
    ]);
  });

  test("dado o primeiro momento do sábado sem foto, então a foto de Geral tirada durante ele já é do sábado, e não da sexta", () => {
    const ciranda = momento("Ciranda", RETIRO.data_dia1, `${RETIRO.data_dia1} 19:00:00`);
    momento("Café sem foto", SABADO, `${SABADO} 08:00:00`);
    const horta = momento("Horta", SABADO, `${SABADO} 10:00:00`);
    foto({ quando: `${RETIRO.data_dia1} 19:10:00`, momento: ciranda });
    foto({ quando: `${SABADO} 10:10:00`, momento: horta });
    const noCafe = foto({ quando: `${SABADO} 09:00:00` });
    expect(acervo().fotos.find((f) => f.id === noCafe)?.dia).toBe("dia-2");
  });

  test("dado um nome com aspas, barra invertida, acento e quebra de linha, então ele sai igual", () => {
    const nome = "O \"mutirão\" d'água \\ na praça\n🎈";
    const horta = momento(nome, SABADO, `${SABADO} 10:00:00`);
    db.prepare("UPDATE momentos SET musica = ?").run(nome);
    foto({ quando: `${SABADO} 10:10:00`, momento: horta });
    foto({ quando: "2099-04-10 08:10:00", evento: evento(nome, "2099-04-10", "08:00:00") });
    album(nome, 0, [foto()]);
    const { momentos, cronograma, eventos, albuns } = acervo();
    expect([...momentos, ...eventos, ...albuns].map((x) => x.nome)).toEqual([nome, nome, nome]);
    expect(cronograma[0].musica).toBe(nome);
  });

  test("dado o que é de outro retiro, então nada dele entra", () => {
    foto({ retiro: 2, quando: `${SABADO} 10:00:00` });
    momento("de outro", SABADO, `${SABADO} 09:00:00`, 2);
    foto({ retiro: 2, quando: "2099-04-10 08:10:00", evento: evento("de outro", "2099-04-10", "08:00:00", 2) });
    expect(acervo()).toMatchObject({ fotos: [], cronograma: [], eventos: [], albuns: [], geral: false });
  });
});

// A grade do admin (acervo-admin.server.ts) faz a mesma conta em SQL, com condicoesGrade. As duas
// não podem divergir: a foto que a equipe acha no Sábado do admin é a do Sábado do site.
describe("a conta da lista e a do SQL", () => {
  const HORAS = ["00:30:00", "08:00:00", "11:59:59", "12:00:00", "17:30:00", "18:00:00", "23:00:00"];
  const DATAS = ["2099-05-01", ...Object.values(RETIRO), "2099-05-11", "2099-05-12"];

  const SEM_CRONOGRAMA = "retiro sem cronograma";
  test.each([...Array.from({ length: 12 }, (_, i) => `retiro sorteado ${i + 1}`), SEM_CRONOGRAMA])(
    "%s: cada filtro traz as mesmas fotos, na mesma ordem",
    (semente) => {
      const sorteio = sorteioEstavel(semente);
      const um = <T>(lista: T[]): T => lista[Math.floor(sorteio() * lista.length)];
      const momentos = Array.from({ length: semente === SEM_CRONOGRAMA ? 0 : 9 }, (_, i) => {
        const dia = um(DATAS);
        return momento(`Momento ${i}`, dia, `${dia} ${um(HORAS)}`);
      });
      const eventos = ["08:00:00", "09:00:00"].map((h) => evento(`Evento ${h}`, "2099-04-10", h));
      const fotos = Array.from({ length: 160 }, () => {
        const quando = sorteio() < 0.8 ? `${um(DATAS)} ${um(HORAS)}` : null;
        const tipo = sorteio() < 0.1 ? "video" : "foto";
        const lugar = sorteio();
        const dia = um(["pre", "dia-1", "dia-2", "dia-3"]);
        if (lugar < 0.35 && quando) return foto({ quando, tipo, momento: um(momentos) });
        if (lugar < 0.5) return foto({ quando, tipo, momento: um(momentos), dia });
        if (lugar < 0.6) return foto({ quando, tipo, dia });
        if (lugar < 0.7 && quando) return foto({ quando, tipo, evento: um(eventos) });
        return foto({ quando, tipo });
      });
      album("Exclusivo", 1, fotos.filter(() => sorteio() < 0.1));
      album("Aberto", 0, fotos.filter(() => sorteio() < 0.1));

      const agora = acervo();
      const faixas = faixasDosDias(agora.dias.map((d) => d.data), agora.cronograma);
      const emSql = (brutos: Record<string, string>) => {
        const filtros = analisarFiltros(brutos, agora.dias, agora.momentos);
        const cond = condicoesGrade(filtros, faixas, agora.dias);
        const linhas = db
          .prepare(
            `SELECT f.id FROM fotos f LEFT JOIN momentos m ON m.id = f.momento_id
              WHERE f.retiro_id = 1 AND ${SEM_ALBUM_EXCLUSIVO}
              ${cond.sql ? `AND ${cond.sql}` : ""} ${ORDEM_CRONOLOGICA}`,
          )
          .all(...cond.binds) as { id: number }[];
        return { filtros, ids: linhas.map((l) => l.id) };
      };
      const enderecos: Record<string, string>[] = [
        {},
        { momento: "geral" },
        ...eventos.map((id) => ({ evento: String(id) })),
        ...momentos.map((id) => ({ momento: String(id) })),
        ...agora.dias.flatMap(({ ordinal: dia }) => [
          { dia },
          ...["manha", "tarde", "noite"].map((turno) => ({ dia, turno })),
          ...momentos.map((id) => ({ dia, momento: String(id) })),
        ]),
      ];
      for (const endereco of enderecos) {
        const { filtros, ids } = emSql(endereco);
        const daLista = fotosDoFiltro(agora, filtros).map((f) => f.id);
        expect(daLista, JSON.stringify(endereco)).toEqual(ids);
      }
      for (const dia of agora.dias) {
        const pasta = pastaDoDia(agora, dia);
        expect(pasta.total).toBe(emSql({ dia: dia.ordinal }).ids.length);
        const momentosDaPasta = db
          .prepare(
            `SELECT m.id, COUNT(*) AS total FROM momentos m JOIN fotos f ON f.momento_id = m.id
              WHERE m.dia = ? AND ${SEM_ALBUM_EXCLUSIVO} GROUP BY m.id ORDER BY m.inicio, m.id`,
          )
          .all(dia.data);
        expect(
          pasta.turnos.flatMap((t) => t.momentos).map(({ id, total }) => ({ id, total })),
        ).toEqual(momentosDaPasta);
      }
    },
  );
});

const pedido = (DB: D1Database, consulta = "", params = {}) =>
  ({
    context: { get: () => ({ env: { DB, MIDIA_URL_PUBLICA: "" }, ctx: {} }) },
    params: { edicao: "97-teste", ...params },
    request: new Request(`http://localhost/retiros/97-teste/fotos${consulta}`),
  }) as never;

// as consultas que a página de fotos fez, e o que a grade dela mostra
async function abrir(consulta = "") {
  const pedidos: string[] = [];
  const d1 = comoD1(db);
  const prepare = (sql: string) => (pedidos.push(sql), d1.prepare(sql));
  const dados = await loader(pedido({ ...d1, prepare } as D1Database, consulta));
  return { dados, pedidos, total: dados.total, ids: dados.itens.map((i) => i.id) };
}

describe("as páginas das pastas", () => {
  test("dado cada dia do retiro, então a lista de pastas, a pasta dele e a grade dizem o mesmo número", async () => {
    const horta = momento("Horta", SABADO, `${SABADO} 10:00:00`);
    const ciranda = momento("Ciranda", RETIRO.data_dia1, `${RETIRO.data_dia1} 19:00:00`);
    foto({ quando: `${RETIRO.data_dia1} 19:10:00`, momento: ciranda });
    foto({ quando: `${SABADO} 10:10:00`, momento: horta });
    foto({ quando: `${SABADO} 12:10:00` });
    foto({ dia: "dia-2" });
    foto();
    const { pastas: lista } = await pastas.loader(pedido(comoD1(db)));
    expect(lista.map((p) => [p.ordinal, p.total])).toEqual([["pre", 0], ["dia-1", 1], ["dia-2", 3], ["dia-3", 0]]);
    for (const { ordinal, total } of lista) {
      const pasta = await pastasDia.loader(pedido(comoD1(db), "", { dia: ordinal }));
      expect(pasta.totalDoDia).toBe(total);
      expect((await abrir(`?dia=${ordinal}`)).total).toBe(total);
    }
  });

  test("dado um dia que o retiro não tem, então a pasta dele não existe", async () => {
    await expect(pastasDia.loader(pedido(comoD1(db), "", { dia: "dia-9" }))).rejects.toMatchObject({ status: 404 });
  });

  test("dada a edição que sai do ar depois de uma visita, então as duas respondem 404, com a lista guardada", async () => {
    foto({ dia: "dia-2" });
    const lista = () => pastas.loader(pedido(comoD1(db)));
    const sabado = () => pastasDia.loader(pedido(comoD1(db), "", { dia: "dia-2" }));
    expect((await sabado()).totalDoDia).toBe(1);
    db.exec("UPDATE retiros SET publicado = 0");
    await expect(lista()).rejects.toMatchObject({ status: 404 });
    await expect(sabado()).rejects.toMatchObject({ status: 404 });
  });
});

describe("por quanto tempo a lista vale", () => {
  test("dada a segunda visita, então ela não conta as fotos de novo", async () => {
    foto();
    expect((await abrir()).pedidos).toContain(SQL_FAZER_LISTA);
    const { pedidos, total } = await abrir("?momento=geral");
    expect(pedidos).toHaveLength(2);
    expect(pedidos).not.toContain(SQL_FAZER_LISTA);
    expect(total).toBe(1);
  });

  test("dada uma foto nova, então ela aparece quando a lista vence, e não antes", async () => {
    const antiga = foto();
    await abrir();
    const nova = foto();
    db.exec("UPDATE listas_do_acervo SET feita_em = feita_em - 290");
    expect((await abrir()).ids).toEqual([antiga]);
    db.exec("UPDATE listas_do_acervo SET feita_em = feita_em - 10");
    expect((await abrir()).ids).toEqual([antiga, nova]);
    // e a lista nova vale outros 5 minutos
    expect((await abrir()).pedidos).not.toContain(SQL_FAZER_LISTA);
  });

  test("dada a lista que vence entre a página 1 e a 2, então a 2 já conta a foto nova, e a foto que passou para ela ainda abre pelo endereço da 1", async () => {
    const antes = Array.from({ length: 121 }, () => foto({ quando: `${SABADO} 10:00:00` }));
    const primeira = await abrir();
    expect(primeira.ids).toEqual(antes.slice(0, 120));
    // entra na frente de todas, e empurra a última da página 1 para a 2
    foto({ quando: `${SABADO} 09:00:00` });
    expect((await abrir("?pagina=2")).ids).toEqual(antes.slice(120));
    venceALista(db);
    const segunda = await abrir("?pagina=2");
    expect([segunda.total, segunda.ids]).toEqual([122, antes.slice(119)]);
    const { dados } = await abrir(`?foto=${antes[119]}`);
    expect(dados.fotoAberta?.id).toBe(antes[119]);
    expect(dados.itens.some((i) => i.id === antes[119])).toBe(false);
  });

  test("dada uma foto apagada, ou posta em álbum exclusivo, então ela sai da grade na hora, com a lista de antes", async () => {
    const [fica, apagada, reservada] = [foto(), foto(), foto()];
    await abrir();
    db.exec(`DELETE FROM fotos WHERE id = ${apagada}`);
    album("Reservado", 1, [reservada]);
    const { ids, pedidos } = await abrir();
    expect(ids).toEqual([fica]);
    expect(pedidos).not.toContain(SQL_FAZER_LISTA);
    // nem pelo endereço
    expect((await abrir(`?foto=${apagada}`)).dados.fotoAberta).toBeNull();
    expect((await abrir(`?foto=${reservada}`)).dados.fotoAberta).toBeNull();
  });

  test("dado o retiro que saiu do ar, então a lista pronta não o deixa aberto", async () => {
    foto();
    await abrir();
    db.exec("UPDATE retiros SET publicado = 0");
    await expect(abrir()).rejects.toMatchObject({ status: 404 });
  });

  test("dada uma lista de outro formato, então ela não vale, e a visita faz outra", async () => {
    const id = foto();
    await abrir();
    db.exec(`UPDATE listas_do_acervo SET formato = formato + 1, conteudo = '{}'`);
    expect((await abrir()).ids).toEqual([id]);
    expect((await abrir()).pedidos).not.toContain(SQL_FAZER_LISTA);
  });

  test("dadas duas visitas que acham a lista vencida ao mesmo tempo, então só a primeira faz, e a outra usa a dela", async () => {
    foto();
    await abrir();
    venceALista(db);
    const fazer = () => db.prepare(SQL_FAZER_LISTA).get(1) as { conteudo: string };
    const primeira = fazer();
    const feitaEm = () => db.prepare("SELECT feita_em FROM listas_do_acervo").get();
    db.exec("UPDATE listas_do_acervo SET feita_em = feita_em - 60");
    const antes = feitaEm();
    // se a segunda percorresse as fotos, esta estaria na dela
    foto();
    expect(fazer()).toEqual(primeira);
    // e a lista não ganha tempo de vida com isso
    expect(feitaEm()).toEqual(antes);
  });

  test("dado o outro retiro, então cada um tem a sua lista", async () => {
    const daqui = foto();
    const deLa = foto({ retiro: 2 });
    const ids = async (slug: string) =>
      (await carregarAcervo(comoD1(db), slug)).acervo.fotos.map((f) => f.id);
    expect(await ids("97-teste")).toEqual([daqui]);
    expect(await ids("98-teste")).toEqual([deLa]);
    expect(await ids("97-teste")).toEqual([daqui]);
  });

  test("dado o retiro, então nada da lista vai junto dele para a página", async () => {
    foto();
    await abrir();
    const { retiro } = await carregarAcervo(comoD1(db), "97-teste");
    const colunas = Object.keys(db.prepare("SELECT * FROM retiros").get() as object);
    expect(Object.keys(retiro).sort()).toEqual(colunas.sort());
    expect(SQL_RETIRO_COM_LISTA).toContain("publicado = 1");
  });
});
