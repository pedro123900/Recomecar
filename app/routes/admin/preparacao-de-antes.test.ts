// A Preparação aberta desde antes de outra pessoa mexer, com a rota de verdade contra um SQLite em
// memória montado pelas migrations. A tela manda o que a pessoa pôs e o que ela mostrava.

import { beforeEach, describe, expect, test } from "vitest";
import { bancoDoRetiro, comoD1 } from "~/lib/banco-de-teste";
import { camposDoEvento, marcaDoEvento } from "~/lib/eventos";
import { edicaoSumiu } from "~/lib/outra-pessoa";
import { action } from "./preparacao";

let banco: ReturnType<typeof bancoDoRetiro>;
beforeEach(() => {
  banco = bancoDoRetiro([]);
  banco.exec(`INSERT INTO eventos (id, retiro_id, nome, data, horario) VALUES
    (1, 1, 'Evento Alfa', '2099-02-10', NULL), (2, 1, 'Evento Beta', '2099-03-10', '09:00:00')`);
});

const enviar = async (campos: Record<string, string>) => {
  const veio = (await action({
    request: new Request("https://site.teste/x", { method: "POST", body: new URLSearchParams(campos) }),
    params: { edicao: "97-teste" },
    context: { get: () => ({ env: { DB: comoD1(banco) } }) },
  } as never)) as { data?: unknown };
  return "data" in veio ? veio.data : veio;
};
const evento = (id: number) =>
  banco.prepare("SELECT nome, data, horario FROM eventos WHERE id = ?").get(id) as never as
    | { nome: string; data: string; horario: string | null }
    | undefined;
const salvar = (id: number, era: ReturnType<typeof camposDoEvento>, digitou: Partial<typeof era>) =>
  enviar({
    intent: "editar",
    id: String(id),
    ...era,
    ...digitou,
    ...Object.fromEntries(Object.entries(era).map(([c, v]) => [`era_${c}`, v])),
  });
const naTela = (id: number) => camposDoEvento(evento(id)!);
const outra = (sql: string) => banco.exec(sql);

describe("salvar com a página aberta desde antes", () => {
  test("dada a data que a outra mudou, então corrigir o nome não a devolve", async () => {
    const era = naTela(1);
    outra("UPDATE eventos SET data = '2099-02-11' WHERE id = 1");
    expect(await salvar(1, era, { nome: "Evento Alfa novo" })).toMatchObject({
      ok: true,
      id: 1,
      salvo: "Salvo. Outra pessoa mudou a data para 11/02/2099, e a mudança dela ficou.",
    });
    expect(evento(1)).toMatchObject({ nome: "Evento Alfa novo", data: "2099-02-11" });
  });

  test("dado o mesmo campo, então nada é salvo, e a tela recebe o que a outra pôs", async () => {
    const era = naTela(2);
    outra("UPDATE eventos SET horario = '11:00:00' WHERE id = 2");
    expect(await salvar(2, era, { horario: "10:00" })).toEqual({
      erro: "Nada foi salvo. Outra pessoa mudou o horário para 11:00. Para trocar pelo que está no campo, salve de novo.",
      id: 2,
      reler: false,
      ficou: { horario: "11:00" },
      sumiu: null,
    });
    await salvar(2, naTela(2), { horario: "10:00" });
    expect(evento(2)?.horario).toBe("10:00:00");
  });

  test("dado o evento excluído, então diz qual era", async () => {
    const era = naTela(1);
    outra("DELETE FROM eventos WHERE id = 1");
    expect(await salvar(1, era, { nome: "x" })).toMatchObject({
      erro: "Nada foi salvo. Outra pessoa excluiu o evento Evento Alfa.",
      reler: false,
      sumiu: "isto",
    });
  });

  // o banco dá ao evento novo o número do último excluído
  test("dado outro evento com o número do excluído, então ele não vira o antigo", async () => {
    const era = naTela(2);
    outra(`DELETE FROM eventos WHERE id = 2;
           INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento Gama', '2099-04-04')`);
    expect(await salvar(2, era, { horario: "10:00" })).toMatchObject({ id: 2, reler: true });
    expect(evento(2)).toEqual({ nome: "Evento Gama", data: "2099-04-04", horario: null });
  });
});

describe("excluir só o que a pergunta mostrou", () => {
  const excluir = (id: number, previa: string, nome = "Evento Beta") =>
    enviar({ intent: "excluir", id: String(id), nome, previa });
  const marca = (id: number) => marcaDoEvento(evento(id)!);

  test("dado que ninguém mexeu, então sai", async () => {
    expect(await excluir(2, marca(2))).toMatchObject({ ok: true, salvo: null });
    expect(evento(2)).toBeUndefined();
  });

  test.each([
    ["a outra mudou a data", "UPDATE eventos SET data = '2099-03-11' WHERE id = 2"],
    ["outro ficou com o número dele", "DELETE FROM eventos WHERE id = 2; INSERT INTO eventos (retiro_id, nome, data) VALUES (1, 'Evento Gama', '2099-04-04')"],
  ])("dado que %s, então nada sai, e a pergunta volta", async (_, sql) => {
    const previa = marca(2);
    outra(sql);
    expect(await excluir(2, previa)).toMatchObject({
      erro: "Nada foi excluído. Outra pessoa mudou este evento. A janela mostra como ele está agora.",
      reler: true,
    });
    expect(evento(2)).toBeDefined();
  });

  // num envio para esta data, a pergunta voltaria a cada clique
  test("dada a foto que entrou nele, então a confirmação passa, e a foto fica no site", async () => {
    const previa = marca(2);
    outra(`INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em, largura, altura, evento_id)
           VALUES (1, 'f1', 'foto', '2099-03-10 10:00:00', 4, 3, 2)`);
    expect(await excluir(2, previa)).toMatchObject({ ok: true });
    expect(banco.prepare("SELECT evento_id AS e FROM fotos").all()).toEqual([{ e: null }]);
  });

  test("dado o que a outra já excluiu, então era o que a pessoa queria", async () => {
    const previa = marca(2);
    outra("DELETE FROM eventos WHERE id = 2");
    expect(await excluir(2, previa)).toMatchObject({
      ok: true,
      salvo: "Outra pessoa já tinha excluído Evento Beta.",
    });
  });
});

test("dada a edição que sumiu do endereço, então a tela não vira página de erro", async () => {
  const era = naTela(1);
  outra("UPDATE retiros SET slug = '97-novo'");
  expect(await salvar(1, era, { nome: "x" })).toMatchObject({
    erro: edicaoSumiu("Nada foi salvo."),
    sumiu: "edicao",
    reler: false,
    id: 1,
  });
  expect(await enviar({ intent: "excluir", id: "1" })).toMatchObject({
    erro: edicaoSumiu("Nada foi excluído."),
  });
});
