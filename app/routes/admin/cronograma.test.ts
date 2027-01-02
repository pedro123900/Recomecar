// A rota do cronograma contra um SQLite em memória montado pelas migrations: o que cada
// pedido grava, o que a resposta traz e o que acontece com o mesmo pedido mandado de novo.
// O retiro é o inventado, de retiro-de-teste.ts.

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import {
  assinaturaDaExclusao,
  assinaturaDaOrdem,
  ERRO_CONFIRMACAO_VELHA,
  ERRO_DESFAZER,
  ERRO_MOMENTO_SUMIU,
  ERRO_ORDEM_VELHA,
  type FotosAMao,
  type MomentoGravado,
} from "~/lib/corrente";
import { edicaoSumiu } from "~/lib/outra-pessoa";
import { exclusaoNoDia } from "~/lib/plano-do-dia";
import {
  DIAS,
  doLado,
  momento,
  pebolim,
  retiro,
  SABADO,
  SEXTA,
} from "~/lib/retiro-de-teste";
import type { Resposta } from "~/lib/tela-do-cronograma";
import * as rota from "./cronograma";

const ORIGAMI = 26;
const CACA = 27;
const PIQUENIQUE = 28;
const HORTA = 29;
const FUTEBOL = 31;
const CABO = 32;

const bancoDeTeste = () => bancoDoRetiro(retiro());

// quantas vezes ainda dá para ler o cronograma que vai na resposta; depois, a leitura falha
let leiturasQueFaltam = Infinity;
const d1 = () =>
  comoD1(db, (sql) => {
    if (sql.startsWith("SELECT * FROM momentos") && leiturasQueFaltam-- <= 0) {
      throw new Error("sem banco");
    }
  });

let db: DatabaseSync;
beforeEach(() => {
  db = bancoDeTeste();
  leiturasQueFaltam = Infinity;
});
afterEach(() => {
  vi.useRealTimers();
});

const argumentos = (request: Request, edicao: string) =>
  ({
    request,
    params: { edicao },
    context: { get: () => ({ env: { DB: d1() }, ctx: {} }) },
  }) as never;

const ENDERECO = "https://site.teste/admin/retiros/97-teste/cronograma";

async function enviar(
  campos: Record<string, string>,
): Promise<{ resposta: Resposta; status: number }> {
  const body = new FormData();
  for (const [campo, valor] of Object.entries(campos)) body.append(campo, valor);
  const request = new Request(ENDERECO, { method: "POST", body });
  const veio = await rota.action(argumentos(request, "97-teste"));
  return veio !== null && "init" in veio
    ? { resposta: veio.data as Resposta, status: veio.init?.status ?? 200 }
    : { resposta: veio as Resposta, status: 200 };
}

const noBanco = () =>
  db
    .prepare(
      `SELECT id, nome, dia, inicio, fim, musica, ao_mesmo_tempo, recebe_fotos
         FROM momentos ORDER BY inicio, id`,
    )
    .all()
    .map((m) => ({ ...m })) as unknown as MomentoGravado[];

const doBanco = (id: number) => noBanco().find((m) => m.id === id);

const semRetiro = (momentos: MomentoGravado[] | null | undefined) =>
  momentos?.map(({ id, nome, dia, inicio, fim, musica, ao_mesmo_tempo, recebe_fotos }) => ({
    id,
    nome,
    dia,
    inicio,
    fim,
    musica,
    ao_mesmo_tempo,
    recebe_fotos,
  }));

let seq = 0;
const foto = (capturada: string, lugar: { momento: number | null; aMao?: boolean }) => {
  seq += 1;
  return Number(
    db
      .prepare(
        `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo,
           momento_id, manual, dia_manual, largura, altura)
         VALUES (1, ?, 'foto', ?, ?, ?, ?, ?, 400, 300)`,
      )
      .run(
        `_teste/97-teste/originais/cronograma${seq}.jpg`,
        capturada,
        capturada,
        lugar.momento,
        lugar.aMao ? 1 : 0,
        lugar.aMao ? "dia-2" : null,
      ).lastInsertRowid,
  );
};
const momentoDaFoto = (id: number) =>
  db.prepare("SELECT momento_id FROM fotos WHERE id = ?").get(id)?.momento_id;

const ORIGAMI_ATE_1135 = { intent: "editar", id: "26", hora_fim: "11:35" };
const CIRANDA = {
  intent: "adicionar",
  dia: SABADO,
  nome: "Ciranda",
  hora_inicio: "16:10",
  hora_fim: "16:25",
  musica: "",
};
const excluir = (id: number, aMao: FotosAMao | null = null) => {
  const plano = exclusaoNoDia(noBanco(), id);
  if (!plano.ok) throw new Error(plano.erro);
  return { intent: "excluir", id: String(id), previa: assinaturaDaExclusao(plano, aMao) };
};

// O que a tela manda ao soltar: o momento, o vizinho e a marca do dia que ela mostrava.
const soltar = (id: number, depoisDe: number | null) => ({
  intent: "ordenar",
  id: String(id),
  depois_de: depoisDe === null ? "" : String(depoisDe),
  previa: assinaturaDaOrdem(noBanco(), id),
});

describe("o que a página recebe", () => {
  const ler = (edicao = "97-teste") =>
    rota.loader(argumentos(new Request(`${ENDERECO}?dia=${SEXTA}`), edicao));

  test("os momentos de todos os dias, as abas e a hora de Brasília", async () => {
    foto(`${SABADO} 12:00:00`, { momento: ORIGAMI, aMao: true });
    // a que segue o horário não entra na conta
    foto(`${SABADO} 11:10:00`, { momento: ORIGAMI });
    const lido = await ler();
    expect(lido).toMatchObject({
      titulo: "97 de teste",
      dias: DIAS,
      aMao: { [ORIGAMI]: { fotos: 1, videos: 0, dias: ["Dia 2"] } },
    });
    expect(semRetiro(lido.momentos)).toEqual(retiro());
    expect(lido.agora).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  });

  test("a edição que não existe é 404", async () => {
    await expect(ler("96-teste")).rejects.toMatchObject({ status: 404 });
  });
});

describe("editar", () => {
  test("grava, leva o dia junto, e a resposta traz o aviso e o cronograma de agora", async () => {
    const { resposta, status } = await enviar(ORIGAMI_ATE_1135);
    expect(status).toBe(200);
    expect(resposta).toMatchObject({
      tipo: "gravou",
      aviso: "17 momentos andaram 10 min.",
      adicionado: null,
      aMao: {},
    });
    expect(doBanco(ORIGAMI)).toMatchObject({
      nome: "Origami",
      inicio: `${SABADO} 11:05:00`,
      fim: `${SABADO} 11:35:00`,
    });
    expect(doBanco(CACA)?.inicio).toBe(`${SABADO} 11:35:00`);
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    expect(semRetiro(resposta.momentos)).toEqual(noBanco());
    expect(resposta.desfazer).toEqual(expect.any(String));
  });

  test("dada Horta com só o nome mexido, quando o dia andou em outra aba, então Horta fica com a hora nova", async () => {
    await enviar(ORIGAMI_ATE_1135);
    const { resposta } = await enviar({ intent: "editar", id: "29", nome: "Horta grande" });
    expect(resposta).toMatchObject({ tipo: "gravou" });
    expect(doBanco(HORTA)).toMatchObject({
      nome: "Horta grande",
      inicio: `${SABADO} 13:50:00`,
      fim: `${SABADO} 14:20:00`,
    });
  });

  test("o campo que não veio fica como está no banco, qualquer que seja", async () => {
    // Karaokê, das 18:35 às 19:15, com música
    const era = doBanco(36);
    const mandar = async (campo: string, valor: string) => {
      db = bancoDeTeste();
      await enviar({ intent: "editar", id: "36", [campo]: valor });
      return doBanco(36);
    };
    expect(await mandar("nome", "Roda de viola")).toEqual({ ...era, nome: "Roda de viola" });
    expect(await mandar("hora_inicio", "18:45")).toEqual({
      ...era,
      inicio: `${SABADO} 18:45:00`,
    });
    expect(await mandar("hora_fim", "19:20")).toEqual({ ...era, fim: `${SABADO} 19:20:00` });
    expect(await mandar("musica", " Outra canção ")).toEqual({
      ...era,
      musica: "Outra canção",
    });
    expect(await mandar("musica", " ")).toEqual({ ...era, musica: null });
  });

  test("o nome em branco e a hora que não é hora são recusados, e a recusa também traz o cronograma de agora", async () => {
    for (const [campo, valor] of [["nome", " "], ["hora_inicio", "25:00"], ["hora_fim", ""]]) {
      const pedido = { intent: "editar", id: "26", [campo]: valor };
      const { resposta, status } = await enviar(pedido);
      expect(status).toBe(400);
      expect(resposta).toMatchObject({
        tipo: "recusa",
        erro: "Nada foi salvo. Preencha nome, hora de início e hora de fim (HH:MM).",
        aMao: {},
      });
      if (resposta.tipo !== "recusa") throw new Error("não recusou");
      expect(semRetiro(resposta.momentos)).toEqual(retiro());
    }
    expect(noBanco()).toEqual(retiro());
  });

  test("dado um momento que não existe mais, então a recusa diz isso, com qualquer campo no pedido", async () => {
    await enviar(excluir(ORIGAMI));
    for (const [campo, valor] of [["nome", "Origami grande"], ["hora_fim", "11:35"]]) {
      const { resposta } = await enviar({ intent: "editar", id: "26", [campo]: valor });
      expect(resposta).toMatchObject({ tipo: "recusa", erro: ERRO_MOMENTO_SUMIU });
    }
  });
});

describe("editar com a tela aberta desde antes", () => {
  // outra pessoa pôs Origami até 11:35, e o dia andou 10 min; a tela ainda mostrava Caça ao tesouro
  // das 11:25 às 12:25
  const naTelaVelha = (campos: Record<string, string>) =>
    enviar({ intent: "editar", id: String(CACA), ...campos });
  beforeEach(async () => {
    await enviar(ORIGAMI_ATE_1135);
  });

  test("dada a hora que já é outra, então nada é gravado, a tela pergunta, e salvar de novo confirma", async () => {
    const antes = noBanco();
    const { resposta, status } = await naTelaVelha({ era_hora_fim: "12:25", hora_fim: "12:30" });
    expect(status).toBe(400);
    expect(resposta).toMatchObject({
      tipo: "recusa",
      erro: "Nada foi salvo. Caça ao tesouro agora vai das 11:35 às 12:35. Para terminar às 12:30, salve de novo.",
      disseOQueMudou: true,
    });
    expect(noBanco()).toEqual(antes);
    if (resposta.tipo !== "recusa") throw new Error("não recusou");
    expect(semRetiro(resposta.momentos)).toEqual(antes);

    const denovo = await naTelaVelha({ era_hora_fim: "12:35", hora_fim: "12:30" });
    expect(denovo.resposta).toMatchObject({ tipo: "gravou" });
    expect(doBanco(CACA)).toMatchObject({
      inicio: `${SABADO} 11:35:00`,
      fim: `${SABADO} 12:30:00`,
    });
  });

  test("dado outro campo, então a mudança entra, e a hora nova fica", async () => {
    const { resposta } = await naTelaVelha({ era_nome: "Caça ao tesouro", nome: "Caça" });
    expect(resposta).toMatchObject({ tipo: "gravou" });
    expect(doBanco(CACA)).toMatchObject({ nome: "Caça", inicio: `${SABADO} 11:35:00` });
  });

  // o site apara o espaço, e o campo fica igual ao que a tela mostrava
  test("dado o campo que só ganhou um espaço, então ele não foi mexido, e fica o que a outra pôs", async () => {
    await enviar({ intent: "editar", id: String(CACA), nome: "Caça às pistas" });
    await naTelaVelha({
      era_nome: "Caça ao tesouro", nome: "Caça ao tesouro ", era_musica: "", musica: "Canção nova",
    });
    expect(doBanco(CACA)).toMatchObject({ nome: "Caça às pistas", musica: "Canção nova" });
  });

  test("dado o mesmo valor nas duas, então não há o que perguntar", async () => {
    const { resposta } = await naTelaVelha({ era_hora_inicio: "11:25", hora_inicio: "11:35" });
    expect(resposta).toMatchObject({ tipo: "gravou" });
  });

  test("dada a edição que sumiu do endereço, então a tela diz isso, e não lê de novo", async () => {
    db.exec("UPDATE retiros SET slug = '97-novo'");
    const { resposta, status } = await naTelaVelha({ era_nome: "Caça ao tesouro", nome: "Caça" });
    expect(status).toBe(400);
    expect(resposta).toEqual({
      tipo: "recusa",
      erro: edicaoSumiu("Nada foi salvo."),
      edicaoSumiu: true,
      momentos: null,
      aMao: null,
    });
    const pagina = new URL(ENDERECO);
    const leDeNovo = (actionResult: unknown) =>
      rota.shouldRevalidate({ currentUrl: pagina, nextUrl: pagina, actionResult } as never);
    expect(leDeNovo(resposta)).toBe(false);
    expect(leDeNovo({ tipo: "recusa", erro: "x", momentos: null, aMao: null })).toBe(true);
  });
});

describe("adicionar", () => {
  test("no horário vago, entra sem pergunta, e a resposta diz quem entrou", async () => {
    const { resposta } = await enviar(CIRANDA);
    expect(resposta).toMatchObject({ tipo: "gravou", aviso: "Ciranda entrou no cronograma." });
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    expect(doBanco(resposta.adicionado ?? 0)).toMatchObject({
      nome: "Ciranda",
      dia: SABADO,
      inicio: `${SABADO} 16:10:00`,
      fim: `${SABADO} 16:25:00`,
      musica: null,
    });
    expect(semRetiro(resposta.momentos)).toEqual(noBanco());
  });

  test("no horário de outro, só pergunta, e grava com a resposta e a marca da janela", async () => {
    const noHorario = { ...CIRANDA, hora_inicio: "15:50", hora_fim: "16:20" };
    const { resposta, status } = await enviar(noHorario);
    expect(status).toBe(200);
    expect(noBanco()).toEqual(retiro());
    if (resposta.tipo !== "choque") throw new Error("não perguntou");
    expect(resposta.choque.textos.titulo).toBe(
      "Ciranda (15:50 a 16:20) cai no horário de Cabo de guerra (15:45 a 16:05).",
    );
    expect(semRetiro(resposta.momentos)).toEqual(retiro());

    const { previa } = resposta.choque;
    const confirmou = await enviar({ ...noHorario, resposta: "sequencia", previa });
    expect(confirmou.resposta).toMatchObject({ tipo: "gravou" });
    expect(doBanco(CABO)?.fim).toBe(`${SABADO} 15:50:00`);
  });

  test("se o choque sumiu em outra aba, a confirmação da janela não grava", async () => {
    const noHorario = { ...CIRANDA, hora_inicio: "15:50", hora_fim: "16:10" };
    const { resposta } = await enviar(noHorario);
    if (resposta.tipo !== "choque") throw new Error("não perguntou");
    const { previa } = resposta.choque;
    // Cabo de guerra encurta, e Pintura em tecido vem para 16:15
    await enviar({ intent: "editar", id: "32", hora_fim: "15:50" });
    const antes = noBanco();
    const confirmou = await enviar({ ...noHorario, resposta: "sequencia", previa });
    expect(confirmou.resposta).toMatchObject({ tipo: "recusa", erro: ERRO_CONFIRMACAO_VELHA });
    expect(noBanco()).toEqual(antes);
  });
});

describe("excluir e desfazer", () => {
  test("a exclusão devolve o tempo aos seguintes, e o Desfazer traz o dia de volta", async () => {
    const { resposta } = await enviar(excluir(ORIGAMI));
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    expect(resposta.aviso).toBe("Origami saiu do cronograma. 17 momentos voltaram 20 min.");
    expect(doBanco(CACA)?.inicio).toBe(`${SABADO} 11:05:00`);

    const volta = await enviar({ intent: "desfazer", desfazer: resposta.desfazer ?? "" });
    // sem Desfazer do Desfazer
    expect(volta.resposta).toMatchObject({ tipo: "gravou", desfazer: null, adicionado: null });
    const semId = (momentos: MomentoGravado[]) => momentos.map((m) => ({ ...m, id: 0 }));
    expect(semId(noBanco())).toEqual(semId(retiro()));
  });

  test("dada uma foto à mão que a janela não contou, então nada é excluído", async () => {
    const daJanela = excluir(ORIGAMI);
    const id = foto(`${SABADO} 12:00:00`, { momento: ORIGAMI, aMao: true });
    const { resposta } = await enviar(daJanela);
    expect(resposta).toMatchObject({
      tipo: "recusa",
      erro: ERRO_CONFIRMACAO_VELHA,
      aMao: { [ORIGAMI]: { fotos: 1 } },
    });
    expect(noBanco()).toEqual(retiro());

    const contada = { fotos: 1, videos: 0, dias: ["Dia 2"] };
    expect((await enviar(excluir(ORIGAMI, contada))).resposta.tipo).toBe("gravou");
    expect(momentoDaFoto(id)).toBeNull();
  });

  test("o momento novo que já recebeu foto à mão não sai pelo Desfazer", async () => {
    const { resposta } = await enviar(CIRANDA);
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    foto(`${SABADO} 12:00:00`, { momento: resposta.adicionado, aMao: true });
    const volta = await enviar({ intent: "desfazer", desfazer: resposta.desfazer ?? "" });
    if (volta.resposta.tipo !== "recusa") throw new Error("não recusou");
    expect(volta.resposta.erro).toContain("Para tirar Ciranda, use Excluir");
    expect(doBanco(resposta.adicionado ?? 0)?.nome).toBe("Ciranda");
  });
});

describe("arrastar", () => {
  test("grava a ordem nova, e a resposta traz o aviso, o Desfazer e o cronograma de agora", async () => {
    const { resposta, status } = await enviar(soltar(FUTEBOL, PIQUENIQUE));
    expect(status).toBe(200);
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    expect(resposta.aviso).toBe("Futebol ficou das 13:40 às 14:20. 2 momentos andaram 40 min.");
    expect(resposta.adicionado).toBeNull();
    expect(semRetiro(resposta.momentos)).toEqual(noBanco());
    expect(doBanco(FUTEBOL)).toMatchObject({
      inicio: `${SABADO} 13:40:00`,
      fim: `${SABADO} 14:20:00`,
    });
    expect(doBanco(HORTA)?.inicio).toBe(`${SABADO} 14:20:00`);
    expect(doBanco(CABO)).toEqual(retiro().find((m) => m.id === CABO));

    const volta = await enviar({ intent: "desfazer", desfazer: resposta.desfazer ?? "" });
    expect(volta.resposta).toMatchObject({
      tipo: "gravou",
      aviso: "Futebol ficou das 15:05 às 15:45. 2 momentos voltaram 40 min.",
    });
    expect(noBanco()).toEqual(retiro());
  });

  test("para o começo do dia", async () => {
    expect((await enviar(soltar(HORTA, null))).resposta.tipo).toBe("gravou");
    expect(doBanco(HORTA)?.inicio).toBe(`${SABADO} 08:00:00`);
  });

  test("no mesmo lugar, nada é gravado, e não há aviso nem o que desfazer", async () => {
    const { resposta } = await enviar(soltar(HORTA, PIQUENIQUE));
    expect(resposta).toMatchObject({ tipo: "gravou", aviso: null, desfazer: null });
    expect(noBanco()).toEqual(retiro());
  });

  test("dado o dia mudado em outra aba, então nada é gravado, e a lista vem com o de agora", async () => {
    const daTela = soltar(FUTEBOL, PIQUENIQUE);
    // longe do caminho, mas no mesmo dia
    await enviar({ intent: "editar", id: "43", nome: "Chá" });
    const mudado = noBanco();
    const { resposta, status } = await enviar(daTela);
    expect(status).toBe(400);
    expect(resposta).toMatchObject({ tipo: "recusa", erro: ERRO_ORDEM_VELHA });
    if (resposta.tipo !== "recusa") throw new Error("não recusou");
    expect(semRetiro(resposta.momentos)).toEqual(mudado);
    expect(noBanco()).toEqual(mudado);
  });

  test("dado o momento excluído em outra aba, a frase é a mesma", async () => {
    const daTela = soltar(FUTEBOL, PIQUENIQUE);
    await enviar(excluir(FUTEBOL));
    expect((await enviar(daTela)).resposta).toMatchObject({ erro: ERRO_ORDEM_VELHA });
  });

  test("sem a marca do que a tela mostrava, nada é gravado", async () => {
    const { previa: _, ...semMarca } = soltar(FUTEBOL, PIQUENIQUE);
    expect((await enviar(semMarca)).resposta).toMatchObject({ erro: ERRO_ORDEM_VELHA });
    expect(noBanco()).toEqual(retiro());
  });

  test("um vizinho que não é do dia, ou que não é um número: recusa", async () => {
    for (const depois_de of ["11", "999", "Horta"]) {
      const { resposta } = await enviar({ ...soltar(FUTEBOL, PIQUENIQUE), depois_de });
      expect(resposta).toMatchObject({ tipo: "recusa", erro: ERRO_MOMENTO_SUMIU });
    }
    expect(noBanco()).toEqual(retiro());
  });
});

describe("as fotos depois de gravar", () => {
  test("a que segue o horário muda de momento, e a colocada à mão fica", async () => {
    const segue = foto(`${SABADO} 11:30:00`, { momento: CACA });
    const aMao = foto(`${SABADO} 11:30:00`, { momento: CACA, aMao: true });
    const { resposta } = await enviar(ORIGAMI_ATE_1135);
    expect(momentoDaFoto(segue)).toBe(ORIGAMI);
    expect(momentoDaFoto(aMao)).toBe(CACA);
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    await enviar({ intent: "desfazer", desfazer: resposta.desfazer ?? "" });
    expect(momentoDaFoto(segue)).toBe(CACA);
  });

  test("também ao arrastar: a foto do horário vai para quem passou a ocupá-lo", async () => {
    const segue = foto(`${SABADO} 14:00:00`, { momento: HORTA });
    const aMao = foto(`${SABADO} 14:00:00`, { momento: HORTA, aMao: true });
    await enviar(soltar(FUTEBOL, PIQUENIQUE));
    expect(momentoDaFoto(segue)).toBe(FUTEBOL);
    expect(momentoDaFoto(aMao)).toBe(HORTA);
  });

  test("também ao excluir e ao adicionar", async () => {
    const deOrigami = foto(`${SABADO} 11:10:00`, { momento: ORIGAMI });
    await enviar(excluir(ORIGAMI));
    expect(momentoDaFoto(deOrigami)).toBe(CACA);

    db = bancoDeTeste();
    const noVago = foto(`${SABADO} 16:15:00`, { momento: null });
    const { resposta } = await enviar(CIRANDA);
    if (resposta.tipo !== "gravou") throw new Error("não gravou");
    expect(momentoDaFoto(noVago)).toBe(resposta.adicionado);
  });
});

describe("o mesmo pedido de novo, com a primeira resposta perdida: o banco fica igual", () => {
  // manda duas vezes, e devolve a segunda resposta
  const deNovo = async (campos: Record<string, string>) => {
    const primeira = (await enviar(campos)).resposta;
    expect(primeira.tipo).toBe("gravou");
    const depois = noBanco();
    const { resposta } = await enviar(campos);
    expect(noBanco()).toEqual(depois);
    return resposta;
  };

  test("editar: ninguém anda de novo", async () => {
    expect(await deNovo(ORIGAMI_ATE_1135)).toMatchObject({ tipo: "gravou", aviso: null });
  });

  test("adicionar: a janela abre com o próprio momento", async () => {
    const resposta = await deNovo(CIRANDA);
    if (resposta.tipo !== "choque") throw new Error("não perguntou");
    expect(resposta.choque.textos.titulo).toBe(
      "Ciranda (16:10 a 16:25) cai no horário de Ciranda (16:10 a 16:25).",
    );
  });

  test("adicionar um depois do outro: a janela reabre com os fatos de agora", async () => {
    const noHorario = { ...CIRANDA, hora_inicio: "15:50", hora_fim: "16:20" };
    const { resposta } = await enviar(noHorario);
    if (resposta.tipo !== "choque") throw new Error("não perguntou");
    const { previa } = resposta.choque;
    const segunda = await deNovo({ ...noHorario, resposta: "sequencia", previa });
    expect(segunda.tipo).toBe("choque");
  });

  test("excluir: responde que o momento não está mais no cronograma", async () => {
    expect(await deNovo(excluir(ORIGAMI))).toMatchObject({
      tipo: "recusa",
      erro: ERRO_MOMENTO_SUMIU,
    });
  });

  test("arrastar: a lista já é outra, e ninguém anda de novo", async () => {
    expect(await deNovo(soltar(FUTEBOL, PIQUENIQUE))).toMatchObject({
      tipo: "recusa",
      erro: ERRO_ORDEM_VELHA,
    });
  });

  test("desfazer uma edição, uma exclusão, um momento novo e um arraste", async () => {
    const acoes = [ORIGAMI_ATE_1135, excluir(ORIGAMI), CIRANDA, soltar(FUTEBOL, PIQUENIQUE)];
    for (const acao of acoes) {
      db = bancoDeTeste();
      const { resposta } = await enviar(acao);
      if (resposta.tipo !== "gravou") throw new Error("não gravou");
      const desfazer = resposta.desfazer ?? "";
      expect(await deNovo({ intent: "desfazer", desfazer })).toMatchObject({
        tipo: "recusa",
        erro: ERRO_DESFAZER,
      });
    }
  });

  test("com Pebolim do lado: editar a fila ou Pebolim, excluir, arrastar e o Desfazer de cada um", async () => {
    const acoes = [
      () => ({ intent: "editar", id: String(TRILHA), hora_fim: "18:45" }),
      () => ({ intent: "editar", id: String(PEBOLIM), hora_inicio: "18:55" }),
      () => ({ intent: "editar", id: String(PEBOLIM), recebe_fotos: "1" }),
      () => excluir(TRILHA),
      () => excluir(PEBOLIM),
      () => soltar(KARAOKE, 34),
    ];
    for (const acao of acoes) {
      db = bancoDoRetiro([...retiro(), pebolim()]);
      await deNovo(acao());

      db = bancoDoRetiro([...retiro(), pebolim()]);
      const antes = noBanco();
      const { desfazer } = await gravar(acao());
      await deNovo({ intent: "desfazer", desfazer: desfazer ?? "" });
      expect(semIds(noBanco())).toEqual(semIds(antes));
    }
  });
});

describe("o banco falhou no meio", () => {
  test("nada fica gravado pela metade, e a recusa vem sem o cronograma", async () => {
    db.exec(`CREATE TRIGGER falha BEFORE UPDATE ON momentos WHEN NEW.id = 43
             BEGIN SELECT RAISE(ABORT, 'sem banco'); END;`);
    const { resposta, status } = await enviar(ORIGAMI_ATE_1135);
    expect(status).toBe(400);
    expect(resposta).toMatchObject({ tipo: "recusa", momentos: null, aMao: null });
    if (resposta.tipo !== "recusa") throw new Error("não recusou");
    expect(resposta.erro).toContain("Erro do banco: ");
    expect(noBanco()).toEqual(retiro());
  });

  test("se a leitura depois de gravar ou de recusar falha, a resposta ainda é uma recusa", async () => {
    for (const pedido of [ORIGAMI_ATE_1135, { ...ORIGAMI_ATE_1135, nome: " " }, CIRANDA]) {
      leiturasQueFaltam = 0;
      expect((await enviar(pedido)).resposta).toMatchObject({
        tipo: "recusa",
        erro: "Erro do banco: Error: sem banco",
        momentos: null,
      });
    }
  });

  test("um pedido que a rota não conhece também é recusado", async () => {
    const { resposta } = await enviar({ intent: "embaralhar", id: "26" });
    expect(resposta).toMatchObject({ tipo: "recusa", erro: "Ação desconhecida." });
    expect(noBanco()).toEqual(retiro());
  });
});

describe("no navegador, com a rede que falha", () => {
  const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
  const doServidor = () => rota.loader(argumentos(new Request(ENDERECO), "97-teste"));
  const ler = (serverLoader: () => Promise<unknown>, edicao = "97-teste") =>
    rota.clientLoader({ params: { edicao }, serverLoader } as never);
  const agir = (serverAction: () => Promise<unknown>) =>
    rota.clientAction({ params: { edicao: "97-teste" }, serverAction } as never);

  test("o pedido sem rede vira uma resposta, e o erro do servidor continua subindo", async () => {
    expect(await agir(semRede)).toEqual({ tipo: "sem-resposta" });
    const falha = new Error("Unexpected Server Error");
    await expect(agir(() => Promise.reject(falha))).rejects.toBe(falha);
  });

  test("a resposta que passa de 20 segundos conta como o site que não respondeu", async () => {
    vi.useFakeTimers();
    const demorada = agir(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await demorada).toEqual({ tipo: "sem-resposta" });
  });

  test("a leitura que veio com a página também fica guardada", () => {
    expect(rota.clientLoader.hydrate).toBe(true);
  });

  test("gravou e só a leitura falhou: a página fica com o cronograma da resposta", async () => {
    await ler(doServidor);
    await agir(async () => (await enviar(ORIGAMI_ATE_1135)).resposta);
    const lido = await ler(semRede);
    expect(lido.titulo).toBe("97 de teste");
    expect(semRetiro(lido.momentos)).toEqual(noBanco());
    expect(lido.momentos.find((m) => m.id === CACA)?.inicio).toBe(`${SABADO} 11:35:00`);
  });

  test("a recusa também atualiza o que a página guarda, menos quando vem sem o cronograma", async () => {
    await ler(doServidor);
    await enviar(ORIGAMI_ATE_1135);
    await agir(async () => (await enviar({ intent: "embaralhar" })).resposta);
    expect(semRetiro((await ler(semRede)).momentos)).toEqual(noBanco());
    await agir(async () => ({ tipo: "recusa", erro: "x", momentos: null, aMao: null }));
    expect(semRetiro((await ler(semRede)).momentos)).toEqual(noBanco());
  });

  test("a edição que ainda não foi lida não tem o que mostrar", async () => {
    await expect(ler(semRede, "96-teste")).rejects.toThrow("Failed to fetch");
  });

  test("trocar de dia não lê nada, e depois de uma ação a página lê de novo", () => {
    const precisa = (de: string, para: string) =>
      rota.shouldRevalidate({
        currentUrl: new URL(`${ENDERECO}${de}`),
        nextUrl: new URL(`${ENDERECO}${para}`),
        defaultShouldRevalidate: true,
      } as never);
    expect(precisa(`?dia=${SEXTA}`, `?dia=${SABADO}`)).toBe(false);
    expect(precisa(`?dia=${SABADO}`, `?dia=${SABADO}`)).toBe(true);
  });
});

// Pebolim acontece ao mesmo tempo que Karaokê e Fantoches, das 18:50 às 19:30.
const PEBOLIM = 60;
const KARAOKE = 36;
const FANTOCHES = 37;
const TRILHA = 35;

const NOVO_PEBOLIM = {
  intent: "adicionar",
  dia: SABADO,
  nome: "Pebolim",
  hora_inicio: "18:50",
  hora_fim: "19:30",
  musica: "",
};

// O que a janela mostra ao momento novo, com a marca que a confirmação devolve.
async function perguntar(campos: Record<string, string>) {
  const { resposta } = await enviar(campos);
  if (resposta.tipo !== "choque") throw new Error("não perguntou");
  return resposta.choque;
}

async function gravar(campos: Record<string, string>) {
  const { resposta } = await enviar(campos);
  if (resposta.tipo !== "gravou") {
    throw new Error(resposta.tipo === "recusa" ? resposta.erro : resposta.tipo);
  }
  return resposta;
}

// O caminho inteiro da janela, com "Ao mesmo tempo" e quem recebe as fotos.
async function porDoLado(recebe: "0" | "1", campos = NOVO_PEBOLIM) {
  const { previa } = await perguntar(campos);
  return gravar({ ...campos, resposta: "ao-mesmo-tempo", recebe_fotos: recebe, previa });
}

describe("adicionar ao mesmo tempo", () => {
  test("grava do lado, com a escolha das fotos, e ninguém da fila muda", async () => {
    for (const recebe of ["0", "1"] as const) {
      db = bancoDeTeste();
      const { adicionado, aviso } = await porDoLado(recebe);
      expect(aviso).toBe("Pebolim entrou no cronograma.");
      expect(doBanco(adicionado ?? 0)).toEqual({
        ...pebolim(recebe === "1" ? 1 : 0),
        id: adicionado,
      });
      expect(noBanco().filter((m) => m.id !== adicionado)).toEqual(retiro());
    }
  });

  test("a foto do horário vai para quem a pessoa escolheu", async () => {
    for (const [recebe, dono] of [["0", KARAOKE], ["1", null]] as const) {
      db = bancoDeTeste();
      const segue = foto(`${SABADO} 19:00:00`, { momento: KARAOKE });
      const { adicionado } = await porDoLado(recebe);
      expect(momentoDaFoto(segue)).toBe(dono ?? adicionado);
    }
  });

  test("sem dizer quem recebe as fotos, ou com um valor que não existe, o site pergunta de novo", async () => {
    const { previa, textos } = await perguntar(NOVO_PEBOLIM);
    const respondido = { ...NOVO_PEBOLIM, resposta: "ao-mesmo-tempo", previa };
    for (const campos of [respondido, { ...respondido, recebe_fotos: "2" }]) {
      expect(await perguntar(campos)).toEqual({ previa, textos });
    }
    expect(noBanco()).toEqual(retiro());
  });

  test("dado o cronograma mudado em outra aba, então a janela volta com os fatos de agora", async () => {
    const { previa } = await perguntar(NOVO_PEBOLIM);
    // Truco entra do lado, longe de Pebolim: a fila não muda
    const truco = { ...NOVO_PEBOLIM, nome: "Truco", hora_inicio: "09:00", hora_fim: "09:30" };
    await porDoLado("0", truco);
    const antes = noBanco();
    const campos = { resposta: "ao-mesmo-tempo", recebe_fotos: "0", previa };
    const deNovo = await perguntar({ ...NOVO_PEBOLIM, ...campos });
    expect(deNovo.previa).not.toBe(previa);
    expect(noBanco()).toEqual(antes);
  });

  test("dado o momento da fila que mudou de hora em outra aba, então Ao mesmo tempo não grava", async () => {
    const noHorario = { ...NOVO_PEBOLIM, hora_inicio: "15:50", hora_fim: "16:10" };
    const { previa } = await perguntar(noHorario);
    await enviar({ intent: "editar", id: "32", hora_fim: "15:50" });
    const antes = noBanco();
    const campos = { resposta: "ao-mesmo-tempo", recebe_fotos: "0", previa };
    const { resposta } = await enviar({ ...noHorario, ...campos });
    expect(resposta).toMatchObject({ tipo: "recusa", erro: ERRO_CONFIRMACAO_VELHA });
    expect(noBanco()).toEqual(antes);
  });

  test("quem só cai no horário de alguém do lado entra na fila, sem pergunta", async () => {
    // Pebolim sozinho no horário vago, das 16:05 às 16:30
    const sozinho = doLado(PEBOLIM, "Pebolim", SABADO, "16:05", "16:30");
    db = bancoDoRetiro([...retiro(), sozinho]);
    const { adicionado } = await gravar(CIRANDA);
    expect(doBanco(adicionado ?? 0)).toMatchObject({ ao_mesmo_tempo: 0, recebe_fotos: 1 });
    expect(doBanco(PEBOLIM)).toEqual(sozinho);
  });

  test("a resposta só vale para quem cai no horário de alguém: fora disso, entra na fila", async () => {
    const campos = { resposta: "ao-mesmo-tempo", recebe_fotos: "0" };
    const { adicionado } = await gravar({ ...CIRANDA, ...campos });
    expect(doBanco(adicionado ?? 0)).toMatchObject({ ao_mesmo_tempo: 0, recebe_fotos: 1 });
  });

  test("em Um depois do outro, quem está do lado vai para a hora que a janela disse", async () => {
    db = bancoDoRetiro([...retiro(), pebolim()]);
    const noHorario = { ...CIRANDA, hora_inicio: "18:00", hora_fim: "18:50" };
    const { previa, textos } = await perguntar(noHorario);
    expect(textos.umDepoisDoOutro.at(-1)).toBe("Pebolim vai para 19:05, junto com Karaokê.");
    const { aviso } = await gravar({ ...noHorario, resposta: "sequencia", previa });
    expect(aviso).toContain("Pebolim foi para 19:05, junto com Karaokê.");
    expect(doBanco(KARAOKE)?.inicio).toBe(`${SABADO} 18:50:00`);
    expect(doBanco(PEBOLIM)).toEqual({
      ...pebolim(),
      inicio: `${SABADO} 19:05:00`,
      fim: `${SABADO} 19:45:00`,
    });
  });

  test("em Um depois do outro, se outra aba mudou quem anda junto, então a janela volta com os fatos de agora", async () => {
    // Truco começa antes de todos, e por isso está preso a Alongamento, o primeiro da fila
    db = bancoDoRetiro([...retiro(), doLado(61, "Truco", SABADO, "07:50", "08:20")]);
    const noPrimeiro = { ...CIRANDA, hora_inicio: "08:00", hora_fim: "08:10" };
    const { previa, textos } = await perguntar(noPrimeiro);
    expect(textos.umDepoisDoOutro.at(-1)).toBe("Truco vai para 08:00, junto com Alongamento.");
    // Seresta entra antes dos dois: ninguém muda de hora, e Truco passa a estar preso a Seresta
    await gravar({ ...CIRANDA, nome: "Seresta", hora_inicio: "07:00", hora_fim: "07:30" });
    const antes = noBanco();
    const { resposta } = await enviar({ ...noPrimeiro, resposta: "sequencia", previa });
    expect(resposta.tipo).toBe("choque");
    expect(noBanco()).toEqual(antes);
  });
});

describe("Ao mesmo tempo, com a primeira resposta perdida: fica um Pebolim só", () => {
  const JA_ESTA = "Nada foi salvo. Pebolim já está no cronograma, das 18:50 às 19:30.";

  test("o mesmo pedido de novo", async () => {
    const { previa } = await perguntar(NOVO_PEBOLIM);
    const pedido = { ...NOVO_PEBOLIM, resposta: "ao-mesmo-tempo", recebe_fotos: "0", previa };
    await gravar(pedido);
    const depois = noBanco();
    expect((await enviar(pedido)).resposta).toMatchObject({ tipo: "recusa", erro: JA_ESTA });
    expect(noBanco()).toEqual(depois);
  });

  test("os campos salvos de novo, para refazer o caminho da janela", async () => {
    await porDoLado("0");
    const depois = noBanco();
    const { resposta } = await enviar(NOVO_PEBOLIM);
    expect(resposta).toMatchObject({ tipo: "recusa", erro: JA_ESTA });
    expect(noBanco()).toEqual(depois);
  });
});

describe("quem está do lado anda junto com o momento em que começa", () => {
  beforeEach(() => {
    db = bancoDoRetiro([...retiro(), pebolim()]);
  });
  const as = (inicio: string, fim: string) => ({
    ...pebolim(),
    inicio: `${SABADO} ${inicio}:00`,
    fim: `${SABADO} ${fim}:00`,
  });

  test("ao editar: Trilha curta termina 10 min depois, e Pebolim anda 10", async () => {
    const { aviso } = await gravar({ intent: "editar", id: String(TRILHA), hora_fim: "18:45" });
    expect(aviso).toBe("8 momentos andaram 10 min. Pebolim foi para 19:00, junto com Karaokê.");
    expect(doBanco(KARAOKE)?.inicio).toBe(`${SABADO} 18:45:00`);
    expect(doBanco(PEBOLIM)).toEqual(as("19:00", "19:40"));
  });

  test("ao editar só o fim de Karaokê, Pebolim fica", async () => {
    await gravar({ intent: "editar", id: String(KARAOKE), hora_fim: "19:25" });
    expect(doBanco(FANTOCHES)?.inicio).toBe(`${SABADO} 19:25:00`);
    expect(doBanco(PEBOLIM)).toEqual(pebolim());
  });

  test("ao excluir: Pebolim vai para a hora que a janela disse", async () => {
    // Trilha curta tem 45 min
    const { aviso } = await gravar(excluir(TRILHA));
    expect(aviso).toContain("Pebolim foi para 18:05, junto com Karaokê.");
    expect(doBanco(PEBOLIM)).toEqual(as("18:05", "18:45"));
  });

  test("ao arrastar: Karaokê vai para antes de Trilha curta, e Pebolim vai junto", async () => {
    const { aviso } = await gravar(soltar(KARAOKE, 34));
    expect(aviso).toBe(
      "Karaokê ficou das 17:50 às 18:30. 1 momento andou 40 min. " +
        "Pebolim foi para 18:05, junto com Karaokê.",
    );
    expect(doBanco(PEBOLIM)).toEqual(as("18:05", "18:45"));
  });

  test("e volta junto no Desfazer de cada uma", async () => {
    const acoes = [
      { intent: "editar", id: String(TRILHA), hora_fim: "18:45" },
      soltar(KARAOKE, 34),
    ];
    for (const acao of acoes) {
      const antes = noBanco();
      const { desfazer } = await gravar(acao);
      expect(noBanco()).not.toEqual(antes);
      const volta = await gravar({ intent: "desfazer", desfazer: desfazer ?? "" });
      expect(volta.aviso).toContain("Pebolim voltou para 18:50, junto com Karaokê.");
      expect(noBanco()).toEqual(antes);
    }
  });

  test("dado quem sairia das travas ao ir junto, então nada é gravado, com o nome na recusa", async () => {
    // Seresta tem mais de 12 h, o que só vale enquanto não vira o dia
    db = bancoDoRetiro([...retiro(), doLado(61, "Seresta", SABADO, "+00:10", "+12:30")]);
    const antes = noBanco();
    const { resposta } = await enviar({ intent: "editar", id: "42", hora_fim: "23:40" });
    if (resposta.tipo !== "recusa") throw new Error("não recusou");
    expect(resposta.erro).toContain("Seresta");
    expect(noBanco()).toEqual(antes);
  });

  test("a janela de excluir que não mostrava Pebolim na hora de agora não vale mais", async () => {
    const daJanela = excluir(TRILHA);
    await gravar({ intent: "editar", id: String(PEBOLIM), hora_inicio: "18:55" });
    const antes = noBanco();
    expect((await enviar(daJanela)).resposta).toMatchObject({ erro: ERRO_CONFIRMACAO_VELHA });
    expect(noBanco()).toEqual(antes);
  });

  test("soltar por cima de um Pebolim que a lista não mostrava não grava", async () => {
    db = bancoDeTeste();
    const daTela = soltar(KARAOKE, 34);
    await porDoLado("0");
    const antes = noBanco();
    expect((await enviar(daTela)).resposta).toMatchObject({ erro: ERRO_ORDEM_VELHA });
    expect(noBanco()).toEqual(antes);
  });
});

describe("editar quem está do lado", () => {
  const editar = (campos: Record<string, string>, id = PEBOLIM) =>
    gravar({ intent: "editar", id: String(id), ...campos });

  test("mudar a hora não mexe na fila", async () => {
    db = bancoDoRetiro([...retiro(), pebolim()]);
    const { aviso } = await editar({ hora_inicio: "19:00", hora_fim: "19:40" });
    expect(aviso).toBe("Pebolim ficou das 19:00 às 19:40.");
    expect(doBanco(PEBOLIM)).toEqual({
      ...pebolim(),
      inicio: `${SABADO} 19:00:00`,
      fim: `${SABADO} 19:40:00`,
    });
    expect(noBanco().filter((m) => m.id !== PEBOLIM)).toEqual(retiro());
  });

  test("a escolha das fotos grava, o aviso a conta, as fotos mudam de lugar, e o Desfazer volta", async () => {
    db = bancoDoRetiro([...retiro(), pebolim()]);
    const segue = foto(`${SABADO} 19:00:00`, { momento: KARAOKE });
    const aMao = foto(`${SABADO} 19:00:00`, { momento: KARAOKE, aMao: true });
    const { aviso, desfazer } = await editar({ recebe_fotos: "1" });
    expect(aviso).toBe("As fotos tiradas entre 18:50 e 19:30 vão para Pebolim.");
    expect(doBanco(PEBOLIM)).toEqual(pebolim(1));
    expect(momentoDaFoto(segue)).toBe(PEBOLIM);
    expect(momentoDaFoto(aMao)).toBe(KARAOKE);

    const volta = await gravar({ intent: "desfazer", desfazer: desfazer ?? "" });
    expect(volta.aviso).toBe(
      "As fotos tiradas entre 18:50 e 19:30 vão para Karaokê e Fantoches.",
    );
    expect(doBanco(PEBOLIM)).toEqual(pebolim());
    expect(momentoDaFoto(segue)).toBe(KARAOKE);
  });

  test("qualquer campo editado: quem está do lado continua do lado, com a mesma escolha", async () => {
    const campos: Record<string, string>[] = [
      { nome: "Pebolim em dupla" },
      { hora_inicio: "18:55" },
      { hora_fim: "19:20" },
      { musica: "Outra canção" },
      // sozinho, sem cruzar com ninguém
      { hora_inicio: "16:05", hora_fim: "16:30" },
    ];
    for (const recebe of [0, 1] as const) {
      for (const mexido of campos) {
        db = bancoDoRetiro([...retiro(), pebolim(recebe)]);
        await editar(mexido);
        expect(doBanco(PEBOLIM)).toMatchObject({ ao_mesmo_tempo: 1, recebe_fotos: recebe });
        expect(noBanco().filter((m) => m.id !== PEBOLIM)).toEqual(retiro());
      }
    }
  });

  test("qualquer campo editado: quem está na fila continua na fila, e recebe as fotos", async () => {
    const campos: Record<string, string>[] = [
      { nome: "Karaokê em dupla" },
      { hora_inicio: "18:40" },
      { hora_fim: "19:20" },
      { musica: "Outra canção" },
      // a tela não manda isto para quem é da fila
      { recebe_fotos: "0" },
      { nome: "Karaokê em dupla", recebe_fotos: "0" },
    ];
    for (const mexido of campos) {
      db = bancoDoRetiro([...retiro(), pebolim()]);
      await editar(mexido, KARAOKE);
      const daFila = noBanco().filter((m) => m.id !== PEBOLIM);
      expect(daFila.every((m) => m.ao_mesmo_tempo === 0 && m.recebe_fotos === 1)).toBe(true);
      expect(doBanco(PEBOLIM)?.ao_mesmo_tempo).toBe(1);
    }
  });

  test("um valor que não existe na escolha das fotos fica como não mexido", async () => {
    db = bancoDoRetiro([...retiro(), pebolim()]);
    await editar({ nome: "Pebolim em dupla", recebe_fotos: "2" });
    expect(doBanco(PEBOLIM)).toEqual({ ...pebolim(), nome: "Pebolim em dupla" });
  });
});

// O momento que volta de uma exclusão tem outro id, e dois que começam juntos podem trocar de
// ordem por causa disso.
const semIds = (momentos: MomentoGravado[]) =>
  momentos.map((m) => JSON.stringify({ ...m, id: 0 })).sort();

describe("excluir com gente do lado", () => {
  test("Pebolim excluído: a fila não anda, e o Desfazer devolve do lado, com a mesma escolha", async () => {
    for (const recebe of [0, 1] as const) {
      db = bancoDoRetiro([...retiro(), pebolim(recebe)]);
      const antes = noBanco();
      const { aviso, desfazer } = await gravar(excluir(PEBOLIM));
      expect(aviso).toBe("Pebolim saiu do cronograma.");
      expect(noBanco()).toEqual(retiro());
      await gravar({ intent: "desfazer", desfazer: desfazer ?? "" });
      expect(semIds(noBanco())).toEqual(semIds(antes));
    }
  });

  test("Karaokê excluído: Pebolim fica na hora em que estava", async () => {
    db = bancoDoRetiro([...retiro(), pebolim()]);
    await gravar(excluir(KARAOKE));
    expect(doBanco(PEBOLIM)).toEqual(pebolim());
  });
});

// Um dia com um da fila só, e três do lado: Dama cruza com Truco, e Piada só cruza com Dama.
describe("o último da fila excluído, com gente do lado", () => {
  const VARAL = 71;
  const doDia = () => [
    momento(VARAL, "Varal de bilhetes", SABADO, "10:00", "11:00"),
    doLado(72, "Truco", SABADO, "10:10", "10:40"),
    doLado(73, "Dama", SABADO, "10:30", "10:50", 1),
    doLado(74, "Piada", SABADO, "10:45", "11:05"),
  ];
  const outrosDias = () => retiro().filter((m) => m.dia !== SABADO);
  beforeEach(() => {
    db = bancoDoRetiro([...outrosDias(), ...doDia()]);
  });
  const lado = (id: number) => {
    const { ao_mesmo_tempo, recebe_fotos } = doBanco(id)!;
    return [ao_mesmo_tempo, recebe_fotos];
  };

  test("vira fila quem começa primeiro e quem não cruza com ele, ninguém muda de hora, e o Desfazer devolve tudo", async () => {
    const antes = noBanco();
    const { aviso, desfazer } = await gravar(excluir(VARAL));
    expect(aviso).toBe("Varal de bilhetes saiu do cronograma.");
    expect([lado(72), lado(73), lado(74)]).toEqual([[0, 1], [1, 1], [0, 1]]);
    const horas = (momentos: MomentoGravado[]) =>
      momentos.map(({ id, inicio, fim }) => ({ id, inicio, fim }));
    expect(horas(noBanco())).toEqual(horas(antes.filter((m) => m.id !== VARAL)));

    await gravar({ intent: "desfazer", desfazer: desfazer ?? "" });
    expect(semIds(noBanco())).toEqual(semIds(antes));
    expect(noBanco().filter((m) => m.id !== VARAL && m.nome !== "Varal de bilhetes")).toEqual(
      antes.filter((m) => m.id !== VARAL),
    );
  });

  test("quem entra na fila passa a receber as fotos do horário", async () => {
    const segue = foto(`${SABADO} 10:20:00`, { momento: VARAL });
    const { desfazer } = await gravar(excluir(VARAL));
    expect(momentoDaFoto(segue)).toBe(72);
    await gravar({ intent: "desfazer", desfazer: desfazer ?? "" });
    const volta = noBanco().find((m) => m.nome === "Varal de bilhetes");
    expect(momentoDaFoto(segue)).toBe(volta?.id);
  });

  // Ciranda, das 08:00 às 09:00, entra na fila sem mexer na hora de ninguém.
  const CIRANDA_CEDO = { ...CIRANDA, hora_inicio: "08:00", hora_fim: "09:00" };
  const naoVale = async (daJanela: Record<string, string>) => {
    const antes = noBanco();
    expect((await enviar(daJanela)).resposta).toMatchObject({ erro: ERRO_CONFIRMACAO_VELHA });
    expect(noBanco()).toEqual(antes);
  };

  test("dado outro momento que entrou na fila em outra aba, então ninguém mais viraria fila, e a janela não vale", async () => {
    const daJanela = excluir(VARAL);
    await gravar(CIRANDA_CEDO);
    await naoVale(daJanela);
  });

  test("dado o outro da fila que saiu em outra aba, então agora alguém viraria fila, e a janela não vale", async () => {
    const { desfazer } = await gravar(CIRANDA_CEDO);
    const daJanela = excluir(VARAL);
    await gravar({ intent: "desfazer", desfazer: desfazer ?? "" });
    await naoVale(daJanela);
  });
});

// Sorteio com semente: a mesma sequência toda vez.
function sorteio(semente: number) {
  let estado = semente;
  return (ate: number) => {
    estado = (Math.imul(estado, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((estado / 0x80000000) * ate);
  };
}

describe("qualquer sequência de ações, com gente do lado", () => {
  // Uma ação ao acaso, com a janela respondida quando ela aparece.
  async function agir(ate: (n: number) => number) {
    const um = <T,>(lista: T[]) => lista[ate(lista.length)];
    const hora = (de: number, horas: number) => {
      const minutos = de * 60 + ate(horas * 12) * 5;
      return [Math.floor(minutos / 60), minutos % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
    };
    const mandar = async (pedido: Record<string, string>) => ({
      pedido,
      resposta: (await enviar(pedido)).resposta,
    });
    const doDia = noBanco();
    const daFila = doDia.filter((m) => m.ao_mesmo_tempo === 0);
    const acao = um(["adicionar", "adicionar", "editar", "excluir", "excluir", "ordenar"]);
    if (acao === "adicionar" || doDia.length === 0) {
      const nome = um(["Pebolim", "Truco", "Dama", "Piada", "Ciranda"]);
      const horas = { hora_inicio: hora(9, 5), hora_fim: hora(10, 5) };
      const novo = { ...CIRANDA, nome, ...horas };
      const feito = await mandar(novo);
      if (feito.resposta.tipo !== "choque") return feito;
      const { previa } = feito.resposta.choque;
      return mandar(
        um<Record<string, string>>([
          { ...novo, previa, resposta: "sequencia" },
          { ...novo, previa, resposta: "ao-mesmo-tempo", recebe_fotos: um(["0", "1"]) },
        ]),
      );
    }
    const { id } = um(acao === "ordenar" ? daFila : doDia);
    if (acao === "excluir") return mandar(excluir(id));
    if (acao === "ordenar") {
      const outros = daFila.filter((m) => m.id !== id).map((m) => m.id);
      return mandar(soltar(id, um([null, ...outros])));
    }
    const mexido = um(["hora_inicio", "hora_fim", "recebe_fotos"]);
    const valor = mexido === "recebe_fotos" ? um(["0", "1"]) : hora(9, 6);
    return mandar({ intent: "editar", id: String(id), [mexido]: valor });
  }

  test("nenhum dia fica só com gente do lado, e cada Desfazer devolve o dia como estava", async () => {
    const desfeitas: Record<string, number> = {};
    for (let semente = 1; semente <= 12; semente++) {
      const ate = sorteio(semente);
      // um dia pequeno, que esvazia e enche muitas vezes
      db = bancoDoRetiro([
        momento(71, "Varal de bilhetes", SABADO, "10:00", "11:00"),
        doLado(72, "Truco", SABADO, "10:10", "10:40"),
        doLado(73, "Dama", SABADO, "10:30", "10:50", 1),
      ]);
      for (let i = 0; i < 60; i++) {
        const antes = noBanco();
        const { pedido, resposta } = await agir(ate);
        const depois = noBanco();
        const comFila = depois.length === 0 || depois.some((m) => m.ao_mesmo_tempo === 0);
        expect(comFila, JSON.stringify(pedido)).toBe(true);
        if (resposta.tipo !== "gravou") {
          expect(depois).toEqual(antes);
          continue;
        }
        // na metade das vezes a ação fica, para o dia mudar
        if (resposta.desfazer === null || ate(2) === 0) continue;
        await gravar({ intent: "desfazer", desfazer: resposta.desfazer });
        expect(semIds(noBanco()), JSON.stringify(pedido)).toEqual(semIds(antes));
        const qual = pedido.resposta ?? pedido.intent;
        desfeitas[qual] = (desfeitas[qual] ?? 0) + 1;
      }
    }
    // o sorteio desfez muitas de cada
    const cada = ["adicionar", "sequencia", "ao-mesmo-tempo", "editar", "excluir", "ordenar"];
    expect(Object.keys(desfeitas).sort()).toEqual([...cada].sort());
    for (const qual of cada) expect(desfeitas[qual], qual).toBeGreaterThan(9);
  });
});
