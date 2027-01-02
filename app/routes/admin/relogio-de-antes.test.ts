// O ajuste de relógio com a prévia aberta desde antes, com as rotas de verdade contra um SQLite em
// memória montado pelas migrations: a tela lê a prévia, alguém mexe, e ela confirma.

import { beforeEach, describe, expect, test } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { edicaoSumiu } from "~/lib/outra-pessoa";
import { retiro, SABADO } from "~/lib/retiro-de-teste";
import * as confirmar from "./relogio-acao";
import * as relogio from "./relogio";

let banco: ReturnType<typeof bancoDoRetiro>;
beforeEach(() => {
  banco = bancoDoRetiro(retiro());
  for (const n of [1, 2, 3]) chegou(n);
});

// a câmera está uma hora adiantada
function chegou(n: number, hora = "12:10:00") {
  banco
    .prepare(
      `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, capturada_em_arquivo,
         aparelho_marca, aparelho_modelo, largura, altura)
       VALUES (1, ?1, 'foto', ?2, ?2, 'Sony', 'A', 400, 300)`,
    )
    .run(`_teste/97-teste/originais/${n}.jpg`, `${SABADO} ${hora}`);
}
const contexto = { get: () => ({ env: { DB: comoD1(banco), MIDIA_URL_PUBLICA: "https://m.teste" } }) };
const params = { edicao: "97-teste" };
const SONY = { marca: "Sony", modelo: "A" };
const FOTO = "_teste/97-teste/originais/1.jpg";
type Campos = Record<string, string>;

// o que a tela mostra, e o formulário de confirmar que ela monta
async function verPrevia(campos: Campos = { acao: "foto", foto: FOTO, data: SABADO, hora: "11:10" }) {
  const endereco = `https://site.teste/x?${new URLSearchParams({ ...SONY, ...campos })}`;
  const { previa } = await relogio.loader({
    request: new Request(endereco), context: contexto, params,
  } as never);
  const { erro, linhas, assinatura, ateFoto } = previa!;
  const form = { ...SONY, intent: campos.acao, ...campos, previa: assinatura, ate_foto: String(ateFoto) };
  return { erro, linhas, form };
}
const confirma = async (form: Campos) => {
  const body = new URLSearchParams(form);
  const request = new Request("https://site.teste/x", { method: "POST", body });
  const veio = await confirmar.action({ request, context: contexto, params } as never);
  return (await veio.json()) as { erro?: string; linhas?: string[] };
};
const horas = () =>
  banco.prepare("SELECT DISTINCT substr(capturada_em, 12, 5) AS h FROM fotos ORDER BY h").all().map((l) => l.h);
const VELHA =
  "Nada foi ajustado. O acervo não está mais como a prévia mostrou. A prévia acima é a de agora.";

describe("fotos da mesma câmera chegando", () => {
  test("dadas duas fotos depois da prévia, então o ajuste vale para elas, e o Pronto conta com elas", async () => {
    const { linhas, form } = await verPrevia();
    expect(linhas[0]).toBe("3 fotos de Sony A andam 1 h para trás.");
    chegou(4);
    chegou(5, "13:00:00");
    const { linhas: pronto } = await confirma(form);
    expect(pronto?.[0]).toBe("Pronto: 5 fotos de Sony A andaram 1 h para trás.");
    expect(horas()).toEqual(["11:10", "12:00"]);
  });

  test("dado Tirar ajuste de uma câmera sem foto, quando chega uma, então ela volta à hora do arquivo", async () => {
    await confirma((await verPrevia()).form);
    banco.exec("DELETE FROM fotos");
    const { form } = await verPrevia({ acao: "tirar" });
    chegou(1);
    banco.exec("UPDATE fotos SET capturada_em = datetime(capturada_em_arquivo, '-1 hour')");
    expect((await confirma(form)).linhas?.[0]).toBe(
      "Pronto: 1 foto de Sony A voltou à hora do arquivo, 1 h para a frente.",
    );
    expect(banco.prepare("SELECT COUNT(*) AS n FROM ajustes_relogio").get()).toEqual({ n: 0 });
  });
});

describe("o que ainda recusa", () => {
  test.each([
    ["o momento de destino mudou de hora", `UPDATE momentos SET fim = '${SABADO} 11:08:00' WHERE id = 26`],
    [
      "outra pessoa ajustou a câmera",
      `INSERT INTO ajustes_relogio (retiro_id, aparelho_marca, aparelho_modelo, minutos, origem,
         referencia_lida, referencia_certa, criado_em)
       VALUES (1, 'Sony', 'A', 30, 'foto', '${SABADO} 12:10:00', '${SABADO} 12:40:00', '${SABADO} 20:00:00')`,
    ],
    ["uma foto que ela contou foi apagada", "DELETE FROM fotos WHERE id = 2"],
  ])("dado que %s, então nada é gravado, também com foto chegando", async (_, sql) => {
    const { form } = await verPrevia();
    banco.exec(sql);
    chegou(9);
    const antes = horas();
    expect(await confirma(form)).toEqual({ erro: VELHA });
    expect(horas()).toEqual(antes);
  });

  // o banco dá à foto nova o número da última apagada
  test("dada a foto escolhida apagada, com outra no número dela, então a conta não sai da outra", async () => {
    banco.exec("DELETE FROM fotos");
    chegou(1);
    const { form } = await verPrevia();
    banco.exec("DELETE FROM fotos");
    chegou(2, "16:00:00");
    const sumiu = "Nada foi ajustado. A foto escolhida não está mais nesta edição. Escolha outra.";
    expect(await confirma(form)).toEqual({ erro: sumiu });
    expect((await verPrevia()).erro).toBe(sumiu);
    expect(horas()).toEqual(["16:00"]);
  });

  test("dada a edição que sumiu do endereço, então a tela diz isso", async () => {
    const { form } = await verPrevia();
    banco.exec("UPDATE retiros SET slug = '97-novo'");
    expect(await confirma(form)).toEqual({
      erro: edicaoSumiu("Nada foi ajustado."),
      edicaoSumiu: true,
    });
  });
});
