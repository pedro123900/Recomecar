// Para onde vai a foto de um horário com dois momentos, pelos QUATRO caminhos que chamam o
// motor: o re-tag, a prévia do ajuste de relógio, o gravar do upload e o cartão do upload.
// Cada um tem a própria consulta, e o tipo do D1 é só uma promessa: a que não trouxesse
// ao_mesmo_tempo e recebe_fotos passaria no typecheck e mandaria a foto para o lugar errado
// só naquele caminho. Aqui roda o SQL de cada um, num banco montado das migrations.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { selarBilhete } from "~/lib/bilhete";
import { montarPrevia } from "~/lib/relogio.server";
import { aplicarRetag } from "~/lib/retag.server";
import { retiro, SABADO } from "~/lib/retiro-de-teste";
import { lerLugares } from "~/lib/tela-do-lote";
import { avisosDoLote } from "~/lib/upload";
import * as upload from "./upload";
import * as acaoDoUpload from "./upload-acao";

const PEBOLIM = 60;
const SEGREDO = "segredo-de-teste";

let db: DatabaseSync;
beforeEach(() => {
  db = bancoDoRetiro(retiro());
});

const porPebolim = (inicio: string, fim: string, recebe: 0 | 1) =>
  db
    .prepare(
      `INSERT INTO momentos (id, retiro_id, nome, dia, inicio, fim, ao_mesmo_tempo, recebe_fotos)
       VALUES (?, 1, 'Pebolim', ?, ?, ?, 1, ?)`,
    )
    .run(PEBOLIM, SABADO, `${SABADO} ${inicio}:00`, `${SABADO} ${fim}:00`, recebe);

const nomeDoMomento = (id: unknown) =>
  id === null || id === undefined
    ? "Geral"
    : String(db.prepare("SELECT nome FROM momentos WHERE id = ?").get(id as number)?.nome);

let seq = 0;
function plantarFoto(hora: string, modelo: string | null, aMao: number | null = null): number {
  seq += 1;
  return Number(
    db
      .prepare(
        `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo,
           momento_id, manual, dia_manual, aparelho_marca, aparelho_modelo, largura, altura)
         VALUES (1, ?, 'foto', ?, ?, ?, ?, ?, ?, ?, 400, 300)`,
      )
      .run(
        `_teste/97-teste/originais/dois${seq}.jpg`,
        hora,
        hora,
        aMao,
        aMao === null ? 0 : 1,
        aMao === null ? null : "dia-2",
        modelo === null ? null : "MarcaX",
        modelo,
      ).lastInsertRowid,
  );
}

const momentoDaFoto = (id: number) =>
  db.prepare("SELECT momento_id FROM fotos WHERE id = ?").get(id)?.momento_id;

const pedido = (corpo?: unknown) =>
  ({
    request: new Request("https://site.teste/admin/retiros/97-teste/upload", {
      ...(corpo === undefined ? {} : { method: "POST", body: JSON.stringify(corpo) }),
    }),
    params: { edicao: "97-teste" },
    context: { get: () => ({ env: { DB: comoD1(db), R2_SECRET_ACCESS_KEY: SEGREDO }, ctx: {} }) },
  }) as never;

async function gravar(capturadaEm: string, lugar: { momentoId: number; dia: "dia-2" } | null) {
  seq += 1;
  const chave = `_teste/97-teste/originais/dois${seq}.jpg`;
  const bilhete = await selarBilhete(SEGREDO, { chave, retiroId: 1, tipo: "foto", lugar });
  const foto = { capturadaEm, largura: 400, altura: 300 };
  const resposta = await acaoDoUpload.action(pedido({ intent: "gravar", bilhete, foto }));
  const { destino } = (await resposta.json()) as { destino: { tipo: string; nome?: string } };
  const gravada = db.prepare("SELECT momento_id FROM fotos WHERE arquivo_r2 = ?").get(chave);
  const nome = nomeDoMomento(gravada?.momento_id);
  // o que a tela diz é o que ficou no banco
  expect(destino.tipo === "geral" ? "Geral" : destino.nome).toBe(nome);
  return nome;
}

async function cartao(capturadaEm: string, escolha: { momentoId: number } | null = null) {
  const lido = await upload.loader(pedido());
  const exif = { capturadaEm, marca: null, modelo: null, serial: null };
  const arquivo = { id: 1, ehVideo: false, exif, recusa: null, escolha, falha: null };
  return lerLugares([arquivo], escolha !== null, lido)[1].lugar;
}

// Uma hora antes, e a câmera ajustada em uma hora: a prévia lê a hora corrigida.
const umaHoraAntes = (hora: string) =>
  `${SABADO} ${String(Number(hora.slice(0, 2)) - 1).padStart(2, "0")}${hora.slice(2)}`;
const previa = async (modelo: string) => {
  const lida = await montarPrevia(
    comoD1(db),
    1,
    {
      camera: { marca: "MarcaX", modelo, serial: null },
      acao: "camera",
      fotoId: null,
      data: SABADO,
      hora: "10:00",
      referenciaCerta: `${SABADO} 11:00:00`,
    },
    new Date("2099-05-20T12:00:00Z"),
  );
  if (!lida.ok || lida.semFoto) throw new Error("a prévia tinha que sair");
  return lida.previa;
};

// Cada caminho recebe a hora e devolve o nome do lugar.
const CAMINHOS: [string, (hora: string) => Promise<string>][] = [
  [
    "o re-tag",
    async (hora) => {
      const id = plantarFoto(`${SABADO} ${hora}`, null);
      await aplicarRetag(comoD1(db), 1);
      return nomeDoMomento(momentoDaFoto(id));
    },
  ],
  [
    "a prévia do relógio",
    async (hora) => {
      // uma câmera por foto: a prévia só diz quantas vão para cada lugar
      const modelo = `Modelo ${hora}`;
      plantarFoto(umaHoraAntes(hora), modelo);
      const { entraEmMomento } = await previa(modelo);
      return nomeDoMomento(entraEmMomento[0]?.momentoId);
    },
  ],
  ["o gravar do upload", (hora) => gravar(`${SABADO} ${hora}`, null)],
  [
    "o cartão do upload",
    async (hora) => {
      const lugar = await cartao(`${SABADO} ${hora}`);
      return lugar.replace(/^Pela data: /, "").replace(/, Dia 2$/, "");
    },
  ],
];

describe.each(CAMINHOS)("%s", (_, lugarDaFoto) => {
  const lugares = async (horas: string[]) => {
    const vistos: string[] = [];
    for (const hora of horas) vistos.push(await lugarDaFoto(hora));
    return vistos;
  };

  // As horas das oito primeiras fotos do 97-fotos.sql, com Pebolim das 18:50 às 19:30.
  const HORAS = ["18:40:00", "18:49:59", "18:50:00", "19:10:00", "19:15:00", "19:29:59", "19:30:00", "19:50:00"];

  test("a fila recebe: cada foto fica com quem é da fila", async () => {
    porPebolim("18:50", "19:30", 0);
    expect(await lugares(HORAS)).toEqual([
      "Karaokê", "Karaokê", "Karaokê", "Karaokê", "Fantoches", "Fantoches", "Fantoches", "Peteca",
    ]);
  });

  test("Pebolim recebe: as do horário vão para Pebolim, e as outras ficam", async () => {
    porPebolim("18:50", "19:30", 1);
    expect(await lugares(HORAS)).toEqual([
      "Karaokê", "Karaokê", "Pebolim", "Pebolim", "Pebolim", "Pebolim", "Fantoches", "Peteca",
    ]);
  });

  test("Pebolim sozinho num horário vago: sem receber, Geral; recebendo, Pebolim", async () => {
    porPebolim("16:05", "16:30", 0);
    expect(await lugares(["16:10:00"])).toEqual(["Geral"]);
    db.exec(`UPDATE momentos SET recebe_fotos = 1 WHERE id = ${PEBOLIM}`);
    expect(await lugares(["16:12:00"])).toEqual(["Pebolim"]);
  });
});

// O aviso antes do envio, com as horas das quatro fotos do pacote de referência.
test.each([
  [
    "a fila recebe",
    0,
    "3 fotos caem num horário com dois momentos: 2 vão para Karaokê e 1 para Fantoches.",
  ],
  [
    "Pebolim recebe",
    1,
    "3 fotos caem num horário com dois momentos. Elas vão para Pebolim.",
  ],
] as const)("o aviso do lote, quando %s", async (_, recebe, aviso) => {
  porPebolim("18:50", "19:30", recebe);
  const lido = await upload.loader(pedido());
  const lote = ["18:40:00", "18:55:00", "19:05:00", "19:20:00"].map((hora, id) => ({
    id,
    ehVideo: false,
    exif: { capturadaEm: `${SABADO} ${hora}`, marca: null, modelo: null, serial: null },
    recusa: null,
    escolha: null,
    falha: null,
  }));
  const lugares = lerLugares(lote, false, lido);
  expect(avisosDoLote(lote.map((a) => lugares[a.id].conta), false)).toEqual([aviso]);
});

describe.each([
  ["a fila recebe", 0],
  ["Pebolim recebe", 1],
] as const)("foto colocada à mão em Pebolim, quando %s", (_, recebe) => {
  beforeEach(() => {
    porPebolim("18:50", "19:30", recebe);
  });

  test("não sai de lá: nem pelo re-tag, nem pelo ajuste do relógio", async () => {
    const id = plantarFoto(`${SABADO} 19:20:00`, "Modelo à mão", PEBOLIM);
    await aplicarRetag(comoD1(db), 1);
    expect(momentoDaFoto(id)).toBe(PEBOLIM);
    expect(await previa("Modelo à mão")).toMatchObject({
      aMao: 1,
      trocaDeMomento: [],
      entraEmMomento: [],
      vaiParaGeral: 0,
    });
  });

  test("no upload, a escolha vale em qualquer hora", async () => {
    expect(await gravar(`${SABADO} 11:10:00`, { momentoId: PEBOLIM, dia: "dia-2" })).toBe("Pebolim");
    expect(await cartao(`${SABADO} 11:10:00`, { momentoId: PEBOLIM })).toBe("À mão: Pebolim, Dia 2");
  });
});
