import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  causaDaQueda,
  conferirConexao,
  esperarOSite,
  pedirAoSite,
  perguntarAteResponder,
} from "./conexao.client";
import { SemResposta } from "./fila-do-envio";

const ACAO = "/admin/retiros/99-teste/upload/acao";
const BUCKET = "https://bucket.teste";
const buscar = vi.fn<typeof fetch>();

beforeEach(() => {
  buscar.mockReset();
  vi.stubGlobal("fetch", buscar);
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
// só o navegador faz esta resposta, e o construtor não deixa
const redirecionou = { type: "opaqueredirect", status: 0 } as Response;

describe("causaDaQueda", () => {
  const conta = (site: number | "redirecionou" | null, armazenamento: boolean | null, online = true) =>
    causaDaQueda({ site, armazenamento, online });

  test("os dois respondem: a conexão está boa, diga o navegador o que disser", () => {
    expect(conta(204, true)).toBeNull();
    expect(conta(204, null)).toBeNull();
    expect(conta(204, true, false)).toBeNull();
  });

  test("o login venceu, com a internet boa", () => {
    expect(conta(401, true)).toBe("login");
    expect(conta("redirecionou", true)).toBe("login");
  });

  test("a internet existe, e o site não: ele não respondeu, respondeu com erro, ou é o lugar das fotos que caiu", () => {
    expect(conta(null, true)).toBe("site");
    // o bucket respondeu: há internet, mesmo que o navegador ache que não
    expect(conta(null, true, false)).toBe("site");
    expect(conta(500, true)).toBe("site");
    expect(conta(200, true)).toBe("site");
    expect(conta(204, false)).toBe("site");
    // quem respondeu com erro também prova que há internet
    expect(conta(500, false)).toBe("site");
    expect(conta(500, null, false)).toBe("site");
  });

  test("ninguém responde: é a internet, também com o navegador dizendo que há", () => {
    expect(conta(null, false)).toBe("internet");
    expect(conta(null, false, false)).toBe("internet");
    // no dev, o site responde de dentro do computador
    expect(conta(204, false, false)).toBe("internet");
  });

  test("antes da primeira assinatura, só o navegador sabe da internet", () => {
    expect(conta(null, null, false)).toBe("internet");
    expect(conta(null, null, true)).toBe("site");
  });
});

describe("conferirConexao", () => {
  test("pergunta ao site com o cabeçalho que faz o login vencido responder 401, e ao bucket sem CORS", async () => {
    buscar.mockImplementation(async () => new Response(null, { status: 204 }));
    await expect(conferirConexao(ACAO, BUCKET)).resolves.toBeNull();
    const [[site, noSite], [bucket, noBucket]] = buscar.mock.calls;
    expect(site).toBe(ACAO);
    expect(noSite).toMatchObject({
      headers: { "X-Requested-With": "XMLHttpRequest" },
      redirect: "manual",
      cache: "no-store",
    });
    expect(bucket).toBe(BUCKET);
    expect(noBucket).toMatchObject({ mode: "no-cors", method: "HEAD" });
  });

  test("sem o endereço do bucket, pergunta só ao site", async () => {
    buscar.mockImplementation(async () => redirecionou);
    await expect(conferirConexao(ACAO, null)).resolves.toBe("login");
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  test("a conexão muda não prende a conferência: em 15 segundos ela desiste", async () => {
    vi.useFakeTimers();
    buscar.mockImplementation(
      (_, opcoes) =>
        new Promise((_, recusar) => {
          opcoes!.signal!.addEventListener("abort", () => recusar(new Error("largado")));
        }),
    );
    const conferencia = conferirConexao(ACAO, BUCKET);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(conferencia).resolves.toBe("internet");
  });

  test("a conferência que acabou não deixa relógio ligado", async () => {
    vi.useFakeTimers();
    buscar.mockImplementation(async () => new Response(null, { status: 204 }));
    await conferirConexao(ACAO, BUCKET);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("pedirAoSite", () => {
  test("a resposta do site chega como veio, também a recusa", async () => {
    buscar.mockResolvedValue(Response.json({ erro: "Bilhete inválido." }, { status: 400 }));
    const controle = new AbortController();
    const resposta = pedirAoSite(ACAO, { intent: "renovar" }, controle.signal);
    await expect(resposta).resolves.toEqual({ erro: "Bilhete inválido." });
    const [, opcoes] = buscar.mock.calls[0];
    expect(JSON.parse(opcoes!.body as string)).toEqual({ intent: "renovar" });
    expect(opcoes!.signal).toBe(controle.signal);
    // sem ele, o login vencido pareceria internet que caiu
    expect(opcoes!.headers).toMatchObject({ "X-Requested-With": "XMLHttpRequest" });
  });

  test("sem rede, com erro do servidor, com o login vencido ou com uma página no lugar da resposta, é o site que não respondeu", async () => {
    const respostas = [
      semRede,
      async () => new Response("Unexpected Server Error", { status: 500 }),
      async () => redirecionou,
      async () => new Response("<h1>Entrar</h1>", { status: 200 }),
    ];
    for (const resposta of respostas) {
      buscar.mockImplementation(resposta);
      await expect(pedirAoSite(ACAO, {})).rejects.toBeInstanceOf(SemResposta);
    }
  });

  test("o login vencido é o site que não respondeu, também com JSON no corpo: não se sabe o que o Access manda", async () => {
    buscar.mockResolvedValue(Response.json({ error: "login" }, { status: 401 }));
    await expect(pedirAoSite(ACAO, {})).rejects.toBeInstanceOf(SemResposta);
  });

  test("a recusa com JSON que não é do site também: a dele diz sempre o erro, e as da Cloudflare, não", async () => {
    for (const status of [403, 429, 500, 503]) {
      for (const corpo of [{ error: "rate limited" }, null]) {
        buscar.mockResolvedValue(Response.json(corpo, { status }));
        await expect(pedirAoSite(ACAO, {}), String(status)).rejects.toBeInstanceOf(SemResposta);
      }
    }
  });

  test("o erro que o próprio site explica é resposta, também com 500: é assim que o apagar diz que nada saiu", async () => {
    buscar.mockResolvedValue(Response.json({ erro: "Nada foi apagado." }, { status: 500 }));
    await expect(pedirAoSite(ACAO, {})).resolves.toEqual({ erro: "Nada foi apagado." });
  });

  test("a resposta que não vem em 20 segundos também, e a que começa e não termina", async () => {
    vi.useFakeTimers();
    const semCorpo = { status: 200, json: () => new Promise(() => {}) } as Response;
    for (const pedido of [() => new Promise<Response>(() => {}), async () => semCorpo]) {
      buscar.mockImplementation(pedido);
      const resposta = pedirAoSite(ACAO, {}).catch((erro) => erro);
      await vi.advanceTimersByTimeAsync(20_001);
      await expect(resposta).resolves.toBeInstanceOf(SemResposta);
    }
  });

  test("os 20 segundos são do pedido inteiro: a resposta que só começa no fim deles não ganha outros 20", async () => {
    vi.useFakeTimers();
    const semCorpo = { status: 200, json: () => new Promise(() => {}) } as Response;
    buscar.mockImplementation(
      () => new Promise((responder) => setTimeout(() => responder(semCorpo), 19_000)),
    );
    const desistiu = vi.fn();
    pedirAoSite(ACAO, {}).catch(desistiu);
    await vi.advanceTimersByTimeAsync(20_001);
    expect(desistiu).toHaveBeenCalledExactlyOnceWith(expect.any(SemResposta));
  });
});

describe("esperarOSite", () => {
  const avisos = new EventTarget();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("addEventListener", avisos.addEventListener.bind(avisos));
    vi.stubGlobal("removeEventListener", avisos.removeEventListener.bind(avisos));
  });
  const responde = (status: number) =>
    buscar.mockImplementation(async () => new Response(null, { status }));

  test("dado o site fora, então pergunta de 5 em 5 segundos, e avisa uma vez só quando ele volta", async () => {
    const voltou = vi.fn();
    buscar.mockImplementation(semRede);
    esperarOSite(ACAO, voltou);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(buscar).toHaveBeenCalledTimes(4);
    expect(voltou).not.toHaveBeenCalled();
    responde(204);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(voltou).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("dado o aviso do navegador de que a internet voltou, então pergunta na hora", async () => {
    const voltou = vi.fn();
    responde(204);
    esperarOSite(ACAO, voltou);
    avisos.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(voltou).toHaveBeenCalledTimes(1);
    // já avisou: não pergunta mais
    avisos.dispatchEvent(new Event("online"));
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  test("dada a pergunta sem resposta, então espera por ela antes de fazer outra", async () => {
    buscar.mockImplementation(() => new Promise(() => {}));
    const parar = esperarOSite(ACAO, () => {});
    await vi.advanceTimersByTimeAsync(14_000);
    expect(buscar).toHaveBeenCalledTimes(1);
    parar();
  });

  test("dada a tela que saiu no meio da pergunta, então ninguém é avisado", async () => {
    const voltou = vi.fn();
    responde(204);
    const parar = esperarOSite(ACAO, voltou);
    avisos.dispatchEvent(new Event("online"));
    parar();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(voltou).not.toHaveBeenCalled();
  });
});

describe("perguntarAteResponder", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("addEventListener", () => {});
    vi.stubGlobal("removeEventListener", () => {});
  });
  // a conferência do site é um GET, e a pergunta, um POST
  const perguntas = () => buscar.mock.calls.filter(([, o]) => o?.method === "POST").length;
  const responde = () =>
    buscar.mockImplementation(async (_, opcoes) =>
      opcoes?.method === "POST"
        ? Response.json({ restam: [2] })
        : new Response(null, { status: 204 }),
    );

  test("dado o site no ar, então a resposta vem na primeira pergunta", async () => {
    const respondeu = vi.fn();
    responde();
    perguntarAteResponder(ACAO, { intent: "restam" }, respondeu);
    await vi.advanceTimersByTimeAsync(0);
    expect(respondeu).toHaveBeenCalledExactlyOnceWith({ restam: [2] });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("dado o site fora, então ele espera a volta e pergunta de novo, até ter resposta", async () => {
    const respondeu = vi.fn();
    buscar.mockImplementation(semRede);
    perguntarAteResponder(ACAO, { intent: "restam" }, respondeu);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(perguntas()).toBe(1);
    responde();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(respondeu).toHaveBeenCalledTimes(1);
    expect(perguntas()).toBe(2);
  });

  test("dado quem parou de esperar, então ninguém é avisado, no meio da pergunta ou da espera", async () => {
    const respondeu = vi.fn();
    responde();
    perguntarAteResponder(ACAO, {}, respondeu)();
    await vi.advanceTimersByTimeAsync(0);
    buscar.mockImplementation(semRede);
    const parar = perguntarAteResponder(ACAO, {}, respondeu);
    await vi.advanceTimersByTimeAsync(1_000);
    responde();
    parar();
    const pedidos = buscar.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(respondeu).not.toHaveBeenCalled();
    expect(buscar).toHaveBeenCalledTimes(pedidos);
  });
});
