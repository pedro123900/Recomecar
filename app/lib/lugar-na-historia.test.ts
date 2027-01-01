import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { guardarOLugar, lerOLugar } from "./lugar-na-historia";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const UPLOAD = "/admin/retiros/99-teste/upload";

// A história do navegador, com a posição que o roteador grava em cada página. A pessoa pode ter
// pedido para sair, `antes`, com o envio ainda por começar.
function montar(idx: number | null = 3, antes?: { ir: number | null }) {
  const navegador = {
    history: { state: idx === null ? null : { idx }, go: vi.fn<(passos?: number) => void>() },
    location: { href: UPLOAD },
  };
  const { go } = navegador.history;
  function ir(posicao: number | null, href = "/admin/retiros") {
    navegador.history.state = posicao === null ? null : { idx: posicao };
    navegador.location.href = href;
  }
  const lugar = lerOLugar(navegador);
  if (antes) ir(antes.ir);
  const guarda = guardarOLugar(lugar, navegador);
  return { go, guarda, ir, conferidas: (n: number) => vi.advanceTimersByTime(500 * n) };
}

describe("o endereço fora do lugar, no meio do envio", () => {
  test("dada uma conferida só fora do lugar, então nada se corrige: o roteador pode estar desfazendo o passo", () => {
    const { ir, conferidas, go } = montar();
    ir(2);
    conferidas(1);
    ir(3, UPLOAD);
    conferidas(1);
    ir(2);
    conferidas(1);
    expect(go).not.toHaveBeenCalled();
    conferidas(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  test.each([
    { fora: 1, passos: 2 },
    { fora: 2, passos: 1 },
    { fora: 4, passos: -1 },
    { fora: 5, passos: -2 },
  ])("dada a posição $fora, e esta página na 3, então anda $passos de uma vez", ({ fora, passos }) => {
    const { ir, conferidas, go } = montar();
    ir(fora);
    conferidas(2);
    expect(go).toHaveBeenCalledExactlyOnceWith(passos);
  });

  test("dado o filtro que termina no meio do envio, então o endereço novo é desta mesma página", () => {
    const { ir, conferidas, go } = montar();
    ir(3, `${UPLOAD}?aba=enviar&dia=dia-2`);
    conferidas(4);
    expect(go).not.toHaveBeenCalled();
  });

  test("dada a posição que não vem, então vale o endereço, e a correção é um passo para a frente", () => {
    for (const daqui of [null, 3]) {
      const { ir, conferidas, go, guarda } = montar(daqui);
      ir(null);
      conferidas(2);
      expect(go).toHaveBeenCalledExactlyOnceWith(1);
      ir(daqui, UPLOAD);
      conferidas(4);
      expect(go).toHaveBeenCalledTimes(1);
      guarda.largar();
    }
  });
});

describe("o envio que começa com o Voltar já pedido", () => {
  test.each([
    { como: "o Voltar", fora: 2, passos: 1 },
    { como: "o Avançar", fora: 4, passos: -1 },
    { como: "o Voltar, sem a posição", fora: null, passos: 1 },
  ])("por $como, então o endereço volta na hora: a outra página levaria esta embora", ({ fora, passos }) => {
    const { ir, conferidas, go } = montar(fora === null ? null : 3, { ir: fora });
    expect(go).toHaveBeenCalledExactlyOnceWith(passos);
    ir(fora === null ? null : 3, UPLOAD);
    conferidas(4);
    expect(go).toHaveBeenCalledTimes(1);
  });

  test("dado o navegador que larga essa volta, então as conferidas a repetem", () => {
    const { conferidas, go } = montar(3, { ir: 2 });
    conferidas(1);
    expect(go).toHaveBeenCalledTimes(1);
    conferidas(1);
    expect(go).toHaveBeenCalledTimes(2);
  });
});

describe("o envio que termina", () => {
  test("com o endereço fora do lugar, então a conferida continua até ele voltar, e aí acaba", () => {
    const { ir, conferidas, go, guarda } = montar();
    ir(1);
    guarda.terminar();
    conferidas(2);
    expect(go).toHaveBeenCalledExactlyOnceWith(2);
    ir(3, UPLOAD);
    conferidas(1);
    ir(2);
    conferidas(4);
    expect(go).toHaveBeenCalledTimes(1);
  });

  test("com o endereço no lugar, então ela acaba na hora: o Voltar de depois é de quem quer sair", () => {
    const { ir, conferidas, go, guarda } = montar();
    conferidas(1);
    guarda.terminar();
    ir(2);
    conferidas(4);
    expect(go).not.toHaveBeenCalled();
  });

  test("com a tela que saiu, então ela acaba também fora do lugar", () => {
    const { ir, conferidas, go, guarda } = montar();
    ir(1);
    guarda.terminar();
    guarda.largar();
    conferidas(4);
    expect(go).not.toHaveBeenCalled();
  });
});
