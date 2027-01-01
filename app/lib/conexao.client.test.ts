import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  causaDaQueda,
  conferirConexao,
  esperarAsFotos,
  esperarOSite,
  LoginVencido,
  pedirAoSite,
  perguntarAteResponder,
  venceuOLogin,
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

  test("dado o login vencido, então quem pediu fica sabendo que o pedido nem chegou ao site; com as outras faltas de resposta, não", async () => {
    for (const vencido of [redirecionou, Response.json({ erro: "?" }, { status: 401 })]) {
      buscar.mockResolvedValue(vencido);
      await expect(pedirAoSite(ACAO, {})).rejects.toBeInstanceOf(LoginVencido);
    }
    for (const outra of [semRede, async () => new Response("", { status: 403 })]) {
      buscar.mockImplementation(outra);
      await expect(pedirAoSite(ACAO, {})).rejects.not.toBeInstanceOf(LoginVencido);
    }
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

describe("venceuOLogin", () => {
  test("dado o 401 ou o redirecionamento, então sim; com o site no ar, fora do ar ou sem rede, não", async () => {
    for (const resposta of [redirecionou, new Response(null, { status: 401 })]) {
      buscar.mockResolvedValue(resposta);
      await expect(venceuOLogin(ACAO)).resolves.toBe(true);
    }
    buscar.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(venceuOLogin(ACAO)).resolves.toBe(false);
    buscar.mockImplementation(semRede);
    await expect(venceuOLogin(ACAO)).resolves.toBe(false);
  });

  test("dada a rede muda, então em 3 segundos ela desiste: há uma frase à espera da resposta", async () => {
    vi.useFakeTimers();
    buscar.mockImplementation(() => new Promise(() => {}));
    const soube = vi.fn();
    void venceuOLogin(ACAO).then(soube);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(soube).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(soube).toHaveBeenCalledExactlyOnceWith(false);
  });

  test("a que acabou não deixa relógio ligado", async () => {
    vi.useFakeTimers();
    buscar.mockResolvedValue(new Response(null, { status: 401 }));
    await venceuOLogin(ACAO);
    expect(vi.getTimerCount()).toBe(0);
  });
});

// os avisos do navegador, e a aba do site à vista ou escondida
const avisos = new EventTarget();
const pagina = { hidden: false };
const comNavegador = () => {
  vi.useFakeTimers();
  pagina.hidden = false;
  vi.stubGlobal("document", pagina);
  vi.stubGlobal("addEventListener", avisos.addEventListener.bind(avisos));
  vi.stubGlobal("removeEventListener", avisos.removeEventListener.bind(avisos));
};
const responde = (status: number) =>
  buscar.mockImplementation(async () => new Response(null, { status }));
// as perguntas ficam no ar até alguém responder, na ordem que quiser
function semResponderAinda() {
  const respostas: ((status: number) => Promise<unknown>)[] = [];
  buscar.mockImplementation(
    () =>
      new Promise((responder) => {
        respostas.push((status) => {
          responder(new Response(null, { status }));
          return vi.advanceTimersByTimeAsync(0);
        });
      }),
  );
  return respostas;
}
const voltarParaAAba = () => avisos.dispatchEvent(new Event("visibilitychange"));

describe("esperarOSite", () => {
  beforeEach(comNavegador);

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

  test("dada a pessoa que volta para esta aba, então pergunta na hora: ela pode ter acabado de entrar de novo na outra", async () => {
    const voltou = vi.fn();
    responde(204);
    esperarOSite(ACAO, voltou);
    pagina.hidden = true;
    avisos.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(buscar).not.toHaveBeenCalled();
    pagina.hidden = false;
    avisos.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(voltou).toHaveBeenCalledTimes(1);
    avisos.dispatchEvent(new Event("visibilitychange"));
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  test("dada a internet que volta com o login já vencido, então quem espera ouve cada causa", async () => {
    const voltou = vi.fn();
    const aindaNao = vi.fn();
    buscar.mockImplementation(semRede);
    esperarOSite(ACAO, voltou, aindaNao);
    await vi.advanceTimersByTimeAsync(5_000);
    responde(401);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(aindaNao.mock.calls).toEqual([["site"], ["login"]]);
    responde(204);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(voltou).toHaveBeenCalledTimes(1);
    expect(aindaNao).toHaveBeenCalledTimes(2);
  });

  test("dada a pergunta sem resposta, então espera por ela antes de fazer outra", async () => {
    buscar.mockImplementation(() => new Promise(() => {}));
    const parar = esperarOSite(ACAO, () => {});
    await vi.advanceTimersByTimeAsync(14_000);
    expect(buscar).toHaveBeenCalledTimes(1);
    parar();
  });

  test("dada a pergunta sem resposta, quando a pessoa volta para esta aba, então sai outra na hora, e a resposta atrasada da primeira não conta", async () => {
    const voltou = vi.fn();
    const aindaNao = vi.fn();
    const respostas = semResponderAinda();
    esperarOSite(ACAO, voltou, aindaNao);
    await vi.advanceTimersByTimeAsync(5_000);
    voltarParaAAba();
    expect(buscar).toHaveBeenCalledTimes(2);
    // a de antes saiu com o login ainda vencido
    await respostas[0](401);
    expect(aindaNao).not.toHaveBeenCalled();
    // pela nova, o relógio espera
    await vi.advanceTimersByTimeAsync(5_000);
    expect(buscar).toHaveBeenCalledTimes(2);
    await respostas[1](204);
    expect(voltou).toHaveBeenCalledTimes(1);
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

describe("esperarAsFotos", () => {
  beforeEach(comNavegador);
  const FOTOS = "https://midia.teste";

  test("dado o endereço das fotos no ar, então a primeira pergunta já responde, sem queda; a recusa também serve", async () => {
    const respondeu = vi.fn();
    responde(404);
    esperarAsFotos(FOTOS, respondeu);
    await vi.advanceTimersByTimeAsync(0);
    expect(respondeu).toHaveBeenCalledExactlyOnceWith(false);
    expect(buscar).toHaveBeenCalledExactlyOnceWith(
      FOTOS,
      expect.objectContaining({ method: "HEAD", mode: "no-cors", cache: "no-store" }),
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  test("dada a queda, então avisa uma vez só, quando ele volta, e diz que ela houve", async () => {
    const respondeu = vi.fn();
    buscar.mockImplementation(semRede);
    esperarAsFotos(FOTOS, respondeu);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(respondeu).not.toHaveBeenCalled();
    responde(200);
    avisos.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(respondeu).toHaveBeenCalledExactlyOnceWith(true);
  });

  test("dada a pergunta que não volta, quando a pessoa volta para esta aba e a seguinte responde, então houve queda", async () => {
    const respondeu = vi.fn();
    const respostas = semResponderAinda();
    esperarAsFotos(FOTOS, respondeu);
    voltarParaAAba();
    expect(respostas).toHaveLength(2);
    await respostas[1](200);
    expect(respondeu).toHaveBeenCalledExactlyOnceWith(true);
  });

  test("dadas duas perguntas no ar, quando as duas respondem, então não houve queda nenhuma", async () => {
    const respondeu = vi.fn();
    const respostas = semResponderAinda();
    esperarAsFotos(FOTOS, respondeu);
    voltarParaAAba();
    expect(respostas).toHaveLength(2);
    await respostas[0](200);
    await respostas[1](200);
    expect(respondeu).toHaveBeenCalledExactlyOnceWith(false);
  });

  test("dada a tela que saiu, então ninguém é avisado", async () => {
    const respondeu = vi.fn();
    responde(200);
    esperarAsFotos(FOTOS, respondeu)();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(respondeu).not.toHaveBeenCalled();
  });
});

describe("perguntarAteResponder", () => {
  beforeEach(comNavegador);
  // a conferência do site é um GET, e a pergunta, um POST
  const perguntas = () => buscar.mock.calls.filter(([, o]) => o?.method === "POST").length;
  const noAr = () =>
    buscar.mockImplementation(async (_, opcoes) =>
      opcoes?.method === "POST"
        ? Response.json({ restam: [2] })
        : new Response(null, { status: 204 }),
    );

  test("dado o site no ar, então a resposta vem na primeira pergunta", async () => {
    const respondeu = vi.fn();
    noAr();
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
    noAr();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(respondeu).toHaveBeenCalledTimes(1);
    expect(perguntas()).toBe(2);
  });

  test("dado o login vencido, então quem espera ouve a causa já na primeira pergunta, e cada uma que vier depois", async () => {
    const respondeu = vi.fn();
    const aindaNao = vi.fn();
    responde(401);
    perguntarAteResponder(ACAO, { intent: "restam" }, respondeu, aindaNao);
    await vi.advanceTimersByTimeAsync(0);
    expect(aindaNao).toHaveBeenCalledExactlyOnceWith("login");
    buscar.mockImplementation(semRede);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(aindaNao).toHaveBeenLastCalledWith("site");
    noAr();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(respondeu).toHaveBeenCalledTimes(1);
  });

  test("dada a pergunta sem resposta, quando a pessoa volta para esta aba, então sai outra na hora", async () => {
    const respondeu = vi.fn();
    buscar.mockImplementation(() => new Promise(() => {}));
    perguntarAteResponder(ACAO, { intent: "restam" }, respondeu);
    noAr();
    voltarParaAAba();
    await vi.advanceTimersByTimeAsync(0);
    expect(respondeu).toHaveBeenCalledExactlyOnceWith({ restam: [2] });
  });

  test("dado quem parou de esperar, então ninguém é avisado, no meio da pergunta ou da espera", async () => {
    const respondeu = vi.fn();
    noAr();
    perguntarAteResponder(ACAO, {}, respondeu)();
    await vi.advanceTimersByTimeAsync(0);
    buscar.mockImplementation(semRede);
    const parar = perguntarAteResponder(ACAO, {}, respondeu);
    await vi.advanceTimersByTimeAsync(1_000);
    noAr();
    parar();
    const pedidos = buscar.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(respondeu).not.toHaveBeenCalled();
    expect(buscar).toHaveBeenCalledTimes(pedidos);
  });
});
