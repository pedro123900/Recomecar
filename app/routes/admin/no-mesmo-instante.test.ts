// Duas pessoas no admin no mesmo instante, com as rotas de verdade contra um SQLite em memória
// montado pelas migrations. A ação da outra pessoa roda inteira em cada intervalo da primeira, entre
// uma ida ao banco e a seguinte, e o banco tem que ficar como o de uma depois da outra.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { selarBilhete } from "~/lib/bilhete";
import { assinaturaDaExclusao, assinaturaDaOrdem, type MomentoGravado } from "~/lib/corrente";
import { camposDaEdicao } from "~/lib/edicoes";
import { lerEdicoes } from "~/lib/edicoes.server";
import type { LugarManual } from "~/lib/lugar";
import { exclusaoNoDia } from "~/lib/plano-do-dia";
import { textoLugaresPendentes, textoRecusaAjuste, textoTirarSemFoto } from "~/lib/relogio";
import { montarPrevia } from "~/lib/relogio.server";
import { doLado, retiro, SABADO } from "~/lib/retiro-de-teste";
import { aplicarRetag } from "~/lib/retag.server";
import * as albuns from "./albuns";
import * as curadoria from "./albuns-acao";
import * as cronograma from "./cronograma";
import * as preparacao from "./preparacao";
import * as relogio from "./relogio-acao";
import * as retiros from "./retiros";
import * as upload from "./upload-acao";

const [ALONGAMENTO, GINCANA, ORIGAMI, BINGO, PEBOLIM] = [21, 22, 26, 34, 60];

const banco = bancoDoRetiro([
  ...retiro(),
  doLado(PEBOLIM, "Pebolim", SABADO, "18:50", "19:30", 1),
]);
banco.exec(`
  INSERT INTO eventos (id, retiro_id, nome, data, horario)
    VALUES (1, 1, 'Evento Alfa', '2099-02-10', NULL), (2, 1, 'Evento Beta', '2099-03-10', '09:00:00');
  INSERT INTO albuns (id, retiro_id, nome, ordem) VALUES (1, 1, 'Instagramáveis', 0), (2, 1, 'Pipas', 1);
  INSERT INTO fotos (id, retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo, momento_id,
      aparelho_marca, aparelho_modelo, largura, altura)
    SELECT value ->> 0, 1, 'f' || (value ->> 0), 'foto', value ->> 1, value ->> 1, value ->> 2, 'Sony',
        value ->> 3, 400, 300
      FROM json_each('[[1, "${SABADO} 08:10:00", 21, "A"], [2, "${SABADO} 11:07:00", 26, "A"],
        [3, "${SABADO} 11:27:00", 27, "A"], [4, "${SABADO} 10:45:00", 25, "B"],
        [5, "${SABADO} 20:00:00", 38, "B"], [6, "${SABADO} 20:05:00", 38, "B"],
        [7, "${SABADO} 20:10:00", 38, "B"]]');
  INSERT INTO album_fotos (album_id, foto_id, ordem) VALUES (1, 1, 0), (1, 2, 1), (1, 3, 2);
  INSERT INTO ajustes_relogio (retiro_id, aparelho_marca, aparelho_modelo, minutos, origem,
      referencia_lida, referencia_certa, criado_em)
    VALUES (1, 'Sony', 'C', -30, 'camera', '2099-05-10 10:30:00', '2099-05-10 10:00:00',
      '2099-05-10 10:00:00');`);

// cada teste começa do mesmo banco, sem montar outro
beforeEach(() => {
  banco.exec("SAVEPOINT teste");
  return () => banco.exec("ROLLBACK TO teste; RELEASE teste");
});

type Acao = (db: D1Database) => Promise<unknown>;
const SEGREDO = "segredo-de-teste";
const chamar = async (
  rota: { action: (args: never) => unknown },
  body: BodyInit,
  db: D1Database,
) => {
  const env = { DB: db, R2_SECRET_ACCESS_KEY: SEGREDO };
  const veio = await rota.action({
    request: new Request("https://site.teste/admin", { method: "POST", body }),
    params: { edicao: "97-teste", album: "1" },
    context: { get: () => ({ env, ctx: {} }) },
  } as never);
  if (veio instanceof Response) return veio.json();
  return veio !== null && typeof veio === "object" && "init" in veio && "data" in veio
    ? veio.data
    : veio;
};
const enviar =
  (rota: { action: (args: never) => unknown }, campos: Record<string, string> | [string, string][]): Acao =>
  (db) =>
    chamar(rota, new URLSearchParams(campos), db);

const editarMomento = (id: number, campos: Record<string, string>) =>
  enviar(cronograma, { intent: "editar", id: String(id), ...campos });
// a mudança de antes, para alguém ter o que desfazer
const { desfazer } = (await editarMomento(BINGO, { hora_fim: "17:55" })(comoD1(banco))) as {
  desfazer: string;
};

// O que cada tela manda, montado com o que ela mostrava antes de alguém mexer.
const naTela = banco
  .prepare("SELECT * FROM momentos ORDER BY inicio, id")
  .all() as unknown as MomentoGravado[];
const excluirMomento = (id: number) => {
  const plano = exclusaoNoDia(naTela, id);
  if (!plano.ok) throw new Error(plano.erro);
  const previa = assinaturaDaExclusao(plano, null);
  return enviar(cronograma, { intent: "excluir", id: String(id), previa });
};
const momentoNovo = (nome: string, hora_inicio: string, hora_fim: string) =>
  enviar(cronograma, { intent: "adicionar", dia: SABADO, nome, hora_inicio, hora_fim });
const arrastar = (id: number, depois: number) =>
  enviar(cronograma, {
    intent: "ordenar",
    id: String(id),
    depois_de: String(depois),
    previa: assinaturaDaOrdem(naTela, id),
  });
async function noRelogio(acao: "foto" | "tirar", modelo: string, foto: string | null = null, hora = "") {
  const aparelho = { marca: "Sony", modelo };
  const pedido = { camera: { ...aparelho, serial: null }, acao, foto, data: SABADO, hora };
  const previa = await montarPrevia(comoD1(banco), 1, pedido, new Date());
  if (!previa.ok) throw new Error(previa.recusa.motivo);
  const { assinatura, ateFoto } = previa;
  return enviar(relogio, {
    ...aparelho, intent: acao, acao, foto: foto ?? "", data: SABADO, hora, previa: assinatura,
    ate_foto: String(ateFoto),
  });
}
const gravarFoto =
  (chave: string, hora: string | null, modelo: string, lugar: LugarManual | null = null): Acao =>
  async (db) => {
    const foto = { capturadaEm: hora && `${SABADO} ${hora}:00`, largura: 400, altura: 300 };
    const bilhete = await selarBilhete(SEGREDO, { chave, retiroId: 1, tipo: "foto", lugar });
    const corpo = { intent: "gravar", bilhete, foto: { ...foto, marca: "Sony", modelo } };
    return chamar(upload, JSON.stringify(corpo), db);
  };
const evento = (campos: Record<string, string>) => enviar(preparacao, { horario: "", ...campos });
const album = (campos: Record<string, string>) => enviar(albuns, { cor: "", grupo: "", ...campos });
const noAlbum = (intent: string, fotos: number[], direcao = "") =>
  enviar(curadoria, [
    ...Object.entries({ intent, direcao, era_nome: "Instagramáveis", era_exclusivo: "0" }),
    ...fotos.map((id): [string, string] => ["foto", JSON.stringify([id, `f${id}`])]),
  ]);
// um formulário aberto: o que a pessoa pôs, e o que a tela mostrava
const formulario = (id: number, era: Record<string, string>, digitou: Record<string, string>) => ({
  intent: "editar",
  id: String(id),
  ...era,
  ...digitou,
  ...Object.fromEntries(Object.entries(era).map(([campo, valor]) => [`era_${campo}`, valor])),
});
const A_97 = camposDaEdicao((await lerEdicoes(comoD1(banco)))[0]);
const naEdicao = (digitou: Record<string, string>) =>
  enviar(retiros, formulario(1, A_97, digitou));
const a99 = (titulo: string) =>
  enviar(retiros, {
    intent: "criar", serie: "Recomeçar", numero: "99", titulo,
    data_dia1: "2099-11-01", data_dia2: "2099-11-02", data_dia3: "2099-11-03",
  });

// O banco sem os números, que mudam com a ordem das duas.
const TABELAS = [
  "SELECT titulo, publicado, data_pre, data_dia1, data_dia2, data_dia3 FROM retiros ORDER BY 1",
  "SELECT nome, dia, inicio, fim, musica, ao_mesmo_tempo, recebe_fotos FROM momentos ORDER BY 3, 1",
  "SELECT nome, data, horario FROM eventos ORDER BY data, nome",
  "SELECT aparelho_modelo, minutos FROM ajustes_relogio ORDER BY 1",
  "SELECT nome, ordem FROM albuns ORDER BY nome",
  `SELECT a.nome, f.arquivo_r2 FROM album_fotos af JOIN albuns a ON a.id = af.album_id
     JOIN fotos f ON f.id = af.foto_id ORDER BY a.nome, af.ordem, f.id`,
  `SELECT f.arquivo_r2, f.capturada_em, f.manual, f.dia_manual, m.nome, e.nome AS evento FROM fotos f
     LEFT JOIN momentos m ON m.id = f.momento_id LEFT JOIN eventos e ON e.id = f.evento_id ORDER BY 1`,
];
const retrato = () => JSON.stringify(TABELAS.map((sql) => banco.prepare(sql).all()));
// a janela de choque também não gravou nada
const recusou = (resposta: unknown) => /"erro"|"choque"/.test(JSON.stringify(resposta));

// Roda e desfaz: o que ficou no banco, quem foi recusada, o que cada uma leu e quantas idas a
// primeira fez.
async function rodar(primeira: Acao, outra?: Acao, quando = Infinity) {
  banco.exec("SAVEPOINT rodada");
  try {
    let idas = 0;
    let daOutra: unknown;
    const db = comoD1(banco, async () => {
      if (idas++ === quando) daOutra = await outra!(comoD1(banco));
    });
    const dela = await primeira(db);
    if (outra !== undefined && quando === Infinity) daOutra = await outra(comoD1(banco));
    const recusas = [recusou(dela), outra !== undefined && recusou(daOutra)];
    return { ficou: retrato(), recusas, leram: JSON.stringify([dela, daOutra]), idas };
  } finally {
    banco.exec("ROLLBACK TO rodada; RELEASE rodada");
  }
}

// Cada ação com cada outra, em todos os intervalos. O certo é o que fica, e quem é recusada, com uma
// depois da outra. Quem é recusada também pode contar como quem não clicou.
async function cruzar(nome: string, acoes: Record<string, Acao>) {
  const errados: string[] = [];
  const dela = acoes[nome];
  const soEla = await rodar(dela);
  for (const [nomeDaOutra, daOutra] of Object.entries(acoes)) {
    const [antes, depois] = [await rodar(dela, daOutra), await rodar(daOutra, dela)];
    const soAOutra = await rodar(daOutra);
    const certos = [
      [antes.ficou, ...antes.recusas],
      [depois.ficou, depois.recusas[1], depois.recusas[0]],
      [soEla.ficou, soEla.recusas[0], true],
      [soAOutra.ficou, true, soAOutra.recusas[0]],
    ].map(String);
    for (let quando = 1; quando < soEla.idas; quando++) {
      const { ficou, recusas, leram } = await rodar(dela, daOutra, quando);
      if (!certos.includes(String([ficou, ...recusas])) || leram.includes("Erro do banco")) {
        errados.push(`${nomeDaOutra}, na ida ${quando}`);
      }
    }
  }
  return errados;
}

const RETIRO = {
  "estica Alongamento": editarMomento(ALONGAMENTO, { hora_fim: "08:40" }),
  "estica Origami": editarMomento(ORIGAMI, { hora_fim: "11:30" }),
  "adiciona Ciranda": momentoNovo("Ciranda", "16:08", "16:28"),
  "adiciona Truco": momentoNovo("Truco", "16:10", "16:26"),
  "adiciona no pré": enviar(cronograma, {
    intent: "adicionar", dia: "2099-05-02", nome: "Dama", hora_inicio: "18:00", hora_fim: "19:00",
  }),
  "exclui Gincana": excluirMomento(GINCANA),
  "arrasta Origami": arrastar(ORIGAMI, GINCANA),
  "desfaz a mudança de Bingo": enviar(cronograma, { intent: "desfazer", desfazer }),
  "tira o pré das datas": naEdicao({ data_pre: "" }),
  "cria um evento sem hora": evento({ intent: "adicionar", nome: "Evento Gama", data: "2099-04-04" }),
  "cria outro com hora, no mesmo dia": evento({
    intent: "adicionar", nome: "Evento Delta", data: "2099-04-04", horario: "10:00",
  }),
  "ajusta a Sony A": await noRelogio("foto", "A", "f2", "11:27"),
  "ajusta a Sony A de outro jeito": await noRelogio("foto", "A", "f2", "10:47"),
  "tira o ajuste da Sony C, que não tem foto": await noRelogio("tirar", "C"),
  "envia foto de Origami": gravarFoto("nova1.jpg", "11:10", "B"),
  "envia foto da Sony A": gravarFoto("nova2.jpg", "11:09", "A"),
  "envia foto da Sony C": gravarFoto("nova4.jpg", "11:40", "C"),
  "envia foto à mão em Origami": gravarFoto("nova3.jpg", null, "B", { momentoId: ORIGAMI, dia: "dia-2" }),
};
const PIPAS = { nome: "Pipas", grupo: "", cor: "", ordem: "1", exclusivo: "0" };
const ALBUNS = {
  "cria Tobogã": album({ intent: "adicionar", nome: "Tobogã", ordem: "2" }),
  "cria toboga": album({ intent: "adicionar", nome: "toboga", ordem: "3" }),
  "troca o nome de Pipas": enviar(albuns, formulario(2, PIPAS, { nome: "TOBOGA" })),
};
const NO_ALBUM = {
  "põe duas": noAlbum("vincular", [4, 7]),
  "põe outras duas": noAlbum("vincular", [5, 6]),
  "tira a segunda": noAlbum("desvincular", [2]),
  "sobe a terceira": noAlbum("mover", [3], "subir"),
  "desce a primeira": noAlbum("mover", [1], "descer"),
};

const EDICOES = {
  "corrige o título": naEdicao({ titulo: "97 corrigido" }),
  "publica": naEdicao({ publicado: "1" }),
  "tira o pré": naEdicao({ data_pre: "" }),
  "cria a 99": a99("99 da Ana"),
  "cria a 99 com outro título": a99("99 da Bia"),
};

describe("o banco fica como o de uma depois da outra", () => {
  test.each(Object.keys(EDICOES))("quando alguém %s e a outra mexe nas edições", async (nome) => {
    expect(await cruzar(nome, EDICOES)).toEqual([]);
  });
  test.each(Object.keys(RETIRO))("quando alguém %s e a outra mexe no retiro", async (nome) => {
    expect(await cruzar(nome, RETIRO)).toEqual([]);
  });
  test.each(Object.keys(ALBUNS))("quando alguém %s e a outra mexe nos álbuns", async (nome) => {
    expect(await cruzar(nome, ALBUNS)).toEqual([]);
  });
  test.each(Object.keys(NO_ALBUM))("quando alguém %s e a outra mexe no álbum", async (nome) => {
    expect(await cruzar(nome, NO_ALBUM)).toEqual([]);
  });
});

// A outra pessoa age logo antes de uma gravação que confere o que foi lido: a primeira da ação, ou a
// segunda, que no cronograma é a do re-tag.
const noMeio = (outra: Acao, qual = 1) => {
  let vistas = 0;
  return comoD1(banco, async (sql) => {
    if (sql.startsWith("SELECT json(CASE") && ++vistas === qual) await outra(comoD1(banco));
  });
};
// O banco cai depois de gravar as horas, antes de as fotos irem para o lugar.
const caiNoRetag = (outra: Acao = async () => {}) => {
  let vistas = 0;
  return comoD1(banco, async (sql) => {
    if (!sql.startsWith("SELECT json(CASE")) return;
    if (++vistas === 2) throw new Error("o banco caiu");
    await outra(comoD1(banco));
  });
};
const horas = (...nomes: string[]) =>
  nomes.map((nome) => {
    const m = banco.prepare("SELECT inicio, fim FROM momentos WHERE nome = ?").get(nome)!;
    return `${String(m.inicio).slice(11, 16)} a ${String(m.fim).slice(11, 16)}`;
  });
const momentoDaFoto = (chave: string) =>
  banco
    .prepare("SELECT m.nome FROM fotos f LEFT JOIN momentos m ON m.id = f.momento_id WHERE f.arquivo_r2 = ?")
    .get(chave)?.nome;

describe("o que cada uma encontra", () => {
  test("dado o dia que a outra atrasou no meio, então a mudança entra no dia já atrasado, e ninguém fica em cima de ninguém", async () => {
    await RETIRO["estica Origami"](noMeio(RETIRO["estica Alongamento"]));
    expect(horas("Oficina de pipas", "Origami", "Caça ao tesouro")).toEqual([
      "10:40 a 11:15",
      "11:15 a 11:30",
      "11:30 a 12:30",
    ]);
  });

  test("dados dois momentos novos na mesma hora vaga, então a segunda pessoa vê a janela de choque", async () => {
    const leu = await RETIRO["adiciona Ciranda"](noMeio(RETIRO["adiciona Truco"]));
    expect(leu).toMatchObject({ tipo: "choque" });
  });

  test("dado o dia que a outra tirou das datas no meio, então o momento novo não entra nele", async () => {
    const leu = await RETIRO["adiciona no pré"](noMeio(RETIRO["tira o pré das datas"]));
    expect(leu).toMatchObject({ tipo: "recusa", erro: expect.stringMatching(/^Nada foi salvo\./) });
  });

  test("dadas as datas que a outra mudou no meio do envio, então a resposta diz o dia pelas datas de agora", async () => {
    const mudarDatas = naEdicao({ data_pre: "", data_dia2: "2099-05-10", data_dia3: "2099-05-11" });
    const leu = await RETIRO["envia foto de Origami"](noMeio(mudarDatas));
    expect(leu).toMatchObject({ destino: { tipo: "momento", nome: "Origami", dia: null } });
  });

  test("dado o evento ou o álbum que a outra criou no meio, então a recusa é a do site, e não a do banco", async () => {
    await expect(
      RETIRO["cria um evento sem hora"](noMeio(RETIRO["cria um evento sem hora"])),
    ).resolves.toMatchObject({
      erro: "Com mais de um evento na mesma data, todos precisam de horário.",
    });
    await expect(ALBUNS["cria Tobogã"](noMeio(ALBUNS["cria toboga"]))).resolves.toMatchObject({
      erro: expect.stringMatching(/^Um álbum com este nome já existe nesta edição/),
    });
  });

  test("dada a câmera sem foto cujo ajuste outra pessoa trocou no meio, então tirar o ajuste não leva o novo", async () => {
    const trocar: Acao = async () =>
      banco.exec("UPDATE ajustes_relogio SET minutos = -45 WHERE aparelho_modelo = 'C'");
    const leu = await RETIRO["tira o ajuste da Sony C, que não tem foto"](noMeio(trocar));
    expect(leu).toEqual({ erro: textoRecusaAjuste({ motivo: "previa-velha" }) });
    expect(banco.prepare("SELECT minutos FROM ajustes_relogio").get()?.minutos).toBe(-45);
  });

  test("dada a câmera sem foto que recebeu uma no meio, quando o banco cai antes de ela mudar de lugar, então tirar o ajuste avisa", async () => {
    const leu = await RETIRO["tira o ajuste da Sony C, que não tem foto"](
      caiNoRetag(RETIRO["envia foto da Sony C"]),
    );
    expect(leu).toEqual({ erro: textoLugaresPendentes("Sony C", true), horasGravadas: true });
    expect(momentoDaFoto("nova4.jpg")).toBe("Origami");
  });

  test("dada a câmera que continua sem foto, quando o banco cai depois de o ajuste sair, então a tela diz que ele saiu", async () => {
    const leu = await RETIRO["tira o ajuste da Sony C, que não tem foto"](caiNoRetag());
    expect(leu).toEqual({
      ok: true, cameraFora: true, linhas: [textoTirarSemFoto("Sony C", "depois")],
    });
  });

  test("dado o momento excluído enquanto as fotos iam para ele, então a mudança vale, com o Desfazer, e a foto fica sem momento", async () => {
    banco.exec(`UPDATE fotos SET capturada_em = '${SABADO} 08:35:00', momento_id = ${GINCANA} WHERE id = 5`);
    const excluir: Acao = async () => banco.exec(`DELETE FROM momentos WHERE id = ${ALONGAMENTO}`);
    const leu = await RETIRO["estica Alongamento"](noMeio(excluir, 2));
    expect(leu).toMatchObject({ tipo: "gravou", desfazer: expect.any(String) });
    expect(momentoDaFoto("f5")).toBeNull();
  });

  test("dado um cronograma que não para de mudar durante o re-tag, então quem já salvou lê que salvou", async () => {
    let vistas = 0;
    const db = comoD1(banco, (sql) => {
      if (!sql.startsWith("SELECT json(CASE") || ++vistas === 1) return;
      banco.exec(`UPDATE momentos SET musica = 'Canção ${vistas}' WHERE id = ${PEBOLIM}`);
    });
    await expect(RETIRO["estica Origami"](db)).resolves.toMatchObject({ tipo: "gravou" });
    expect(vistas).toBe(6);
  });

  test("dada a foto nova que ficou com o número da apagada no meio do re-tag, então ela fica no lugar da própria hora", async () => {
    banco.exec("UPDATE fotos SET momento_id = NULL WHERE id = 7");
    const trocar: Acao = async (db) => {
      banco.exec("DELETE FROM fotos WHERE id = 7");
      await RETIRO["envia foto de Origami"](db);
    };
    await aplicarRetag(noMeio(trocar), 1);
    expect(banco.prepare("SELECT id FROM fotos WHERE arquivo_r2 = 'nova1.jpg'").get()?.id).toBe(7);
    expect(momentoDaFoto("nova1.jpg")).toBe("Origami");
  });
});

// Alguém que não para de mudar o cronograma, os álbuns e a ordem das fotos, uma vez antes de cada
// gravação.
const mexer = (vez: number) =>
  banco.exec(`UPDATE momentos SET musica = 'Canção ${vez}' WHERE id = ${PEBOLIM};
    UPDATE albuns SET nome = 'Pipas ${vez}' WHERE id = 2;
    UPDATE album_fotos SET ordem = 1 - ordem WHERE album_id = 1 AND foto_id < 3;`);
const DESISTIU = "Nada foi salvo. Outra pessoa está salvando ao mesmo tempo. Tente de novo.";

describe("quem não consegue", () => {
  test.each([
    ["o cronograma", RETIRO["estica Origami"], { erro: DESISTIU }],
    ["a Preparação", RETIRO["cria um evento sem hora"], { erro: DESISTIU }],
    ["os álbuns", ALBUNS["cria Tobogã"], { erro: DESISTIU }],
    ["a curadoria", NO_ALBUM["sobe a terceira"], { erro: DESISTIU }],
    ["o relógio", RETIRO["ajusta a Sony A"], { erro: textoRecusaAjuste({ motivo: "banco" }) }],
    // a tela do envio tenta de novo sozinha
    ["o envio", RETIRO["envia foto de Origami"], { falha: "banco" }],
  ])("dado alguém que não para de mudar, então %s desiste na quinta, sem gravar, e diz isso", async (_, acao, diz) => {
    let vezes = 0;
    const db = comoD1(banco, (sql) => void (sql.startsWith("SELECT json(CASE") && mexer(++vezes)));
    banco.exec("SAVEPOINT tentativa");
    expect(await acao(db)).toMatchObject(diz);
    expect(vezes).toBe(5);
    const ficou = retrato();
    banco.exec("ROLLBACK TO tentativa; RELEASE tentativa");
    for (let vez = 1; vez <= 5; vez++) mexer(vez);
    expect(ficou).toBe(retrato());
  });
});
