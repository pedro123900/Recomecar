import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { comPrazo, guardarLeituras, naoRespondeu, PRAZO_MS } from "./resposta-do-site";

// Como o React Router entrega a resposta com erro.
const respostaComErro = (status: number) => ({
  status,
  statusText: "",
  internal: false,
  data: "",
});

const ILEGIVEL = "Unable to decode turbo-stream response";

afterEach(() => vi.useRealTimers());

describe("naoRespondeu", () => {
  test("a rede que falhou, o erro da Cloudflare e a resposta que não dá para ler", () => {
    expect(naoRespondeu(new TypeError("Failed to fetch"))).toBe(true);
    expect(naoRespondeu(respostaComErro(502))).toBe(true);
    expect(naoRespondeu(respostaComErro(500))).toBe(true);
    // o login de um Wi-Fi responde 200 com uma página
    expect(naoRespondeu(new Error(ILEGIVEL))).toBe(true);
  });

  test("o que veio do site não conta: a edição que não existe e o erro do servidor", () => {
    expect(naoRespondeu(respostaComErro(404))).toBe(false);
    expect(naoRespondeu(new Error("Unexpected Server Error"))).toBe(false);
    expect(naoRespondeu(undefined)).toBe(false);
  });

  // O texto é de dentro do React Router: se uma versão nova trocar, este teste avisa.
  test("o texto da resposta ilegível é o do React Router instalado", () => {
    const pasta = "node_modules/react-router/dist/development/lib/dom/ssr";
    expect(readFileSync(`${pasta}/single-fetch.js`, "utf8")).toContain(ILEGIVEL);
  });
});

describe("comPrazo", () => {
  beforeEach(() => vi.useFakeTimers());

  const respondeEm = <T>(ms: number, valor: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(valor), ms));

  test("a resposta que chega em 19 s vale", async () => {
    const pedido = comPrazo(respondeEm(19_000, "chegou"));
    await vi.advanceTimersByTimeAsync(19_000);
    await expect(pedido).resolves.toBe("chegou");
  });

  test("a que passa de 20 s é o site que não respondeu", async () => {
    const pedido = comPrazo(respondeEm(PRAZO_MS + 1, "tarde")).catch((erro) => erro);
    await vi.advanceTimersByTimeAsync(PRAZO_MS + 1);
    expect(naoRespondeu(await pedido)).toBe(true);
  });

  test("a falha sobe como veio, e o relógio não fica para trás", async () => {
    const falha = new Error("Unexpected Server Error");
    await expect(comPrazo(Promise.reject(falha))).rejects.toBe(falha);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("guardarLeituras", () => {
  const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
  const nova = () => guardarLeituras<{ momentos: string[]; aMao: number }>();
  const LIDA = { momentos: ["Origami, 11:05"], aMao: 2 };

  test("sem resposta, volta a última leitura daquela edição", async () => {
    const leituras = nova();
    await expect(leituras.ler("97", async () => LIDA)).resolves.toEqual(LIDA);
    await expect(leituras.ler("97", semRede)).resolves.toEqual(LIDA);
    // a outra edição ainda não foi lida: não há o que mostrar
    await expect(leituras.ler("98", semRede)).rejects.toThrow("Failed to fetch");
  });

  // É como a tela sabe que o roteador terminou de abrir: a leitura que veio com a página
  // tem os mesmos momentos, mas não é a que passou por aqui.
  test("a leitura que veio com a página não é a guardada, mesmo igual", async () => {
    const leituras = nova();
    expect(leituras.guardou(LIDA)).toBe(false);
    const lida = await leituras.ler("97", async () => LIDA);
    expect(lida.momentos).toBe(LIDA.momentos);
    expect(leituras.guardou(LIDA)).toBe(false);
    expect(leituras.guardou(lida)).toBe(true);
    expect(leituras.guardou(await leituras.ler("97", semRede))).toBe(true);
  });

  test("gravou e só a leitura falhou: volta o cronograma da resposta, e não o de antes", async () => {
    const leituras = nova();
    await leituras.ler("97", async () => LIDA);
    leituras.trocar("97", { momentos: ["Origami, 11:15"] });
    await expect(leituras.ler("97", semRede)).resolves.toEqual({
      momentos: ["Origami, 11:15"],
      aMao: 2,
    });
    // sem leitura nenhuma, a resposta sozinha não monta a página
    leituras.trocar("98", { momentos: ["Origami, 11:15"] });
    await expect(leituras.ler("98", semRede)).rejects.toThrow("Failed to fetch");
  });

  test("a leitura que saiu antes da ação e chegou depois da resposta não traz de volta a hora velha", async () => {
    const leituras = nova();
    await leituras.ler("97", async () => LIDA);
    let responder = (_: typeof LIDA) => {};
    const atrasada = leituras.ler("97", () => new Promise((ok) => (responder = ok)));
    leituras.trocar("97", { momentos: ["Origami, 11:15"] });
    responder({ ...LIDA, aMao: 3 });
    const certa = { momentos: ["Origami, 11:15"], aMao: 3 };
    await expect(atrasada).resolves.toEqual(certa);
    // nem quando a seguinte falha; e a que sai depois da resposta vale inteira
    await expect(leituras.ler("97", semRede)).resolves.toEqual(certa);
    await expect(leituras.ler("97", async () => LIDA)).resolves.toEqual(LIDA);
  });

  test("o erro que veio do site sobe, também com uma leitura guardada", async () => {
    const leituras = nova();
    await leituras.ler("97", async () => LIDA);
    const falha = new Error("Unexpected Server Error");
    await expect(leituras.ler("97", () => Promise.reject(falha))).rejects.toBe(falha);
  });

  describe("precisa ler de novo?", () => {
    const url = (resto: string) => new URL(`https://site.teste/admin/retiros/${resto}`);
    const sexta = url("97-teste/cronograma?dia=2099-05-08");
    const sabado = url("97-teste/cronograma?dia=2099-05-09");

    test("trocar de dia não lê; depois de uma ação e em outra edição, lê", () => {
      expect(nova().precisa(sexta, sabado)).toBe(false);
      expect(nova().precisa(url("97-teste/cronograma"), sabado)).toBe(false);
      expect(nova().precisa(sabado, sabado)).toBe(true);
      expect(nova().precisa(sabado, url("96-teste/cronograma?dia=2099-05-09"))).toBe(true);
      expect(nova().precisa(sabado, url("96-teste/cronograma?dia=2099-05-08"))).toBe(true);
    });

    // O roteador cancela a leitura que ficou no meio quando a navegação termina.
    test("com uma leitura no meio, quem lê é a própria troca de dia", async () => {
      const leituras = nova();
      let responder = (_: typeof LIDA) => {};
      const lendo = leituras.ler("97", () => new Promise((ok) => (responder = ok)));
      expect(leituras.precisa(sexta, sabado)).toBe(true);
      responder(LIDA);
      await lendo;
      expect(leituras.precisa(sexta, sabado)).toBe(false);
      await expect(leituras.ler("98", semRede)).rejects.toThrow();
      expect(leituras.precisa(sexta, sabado)).toBe(false);
    });
  });

  test("a leitura que passa do prazo também volta a guardada", async () => {
    vi.useFakeTimers();
    const leituras = nova();
    await leituras.ler("97", async () => LIDA);
    const demorada = leituras.ler("97", () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(PRAZO_MS);
    await expect(demorada).resolves.toEqual(LIDA);
  });
});
