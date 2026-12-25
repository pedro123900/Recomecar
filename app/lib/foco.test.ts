import { afterEach, describe, expect, test, vi } from "vitest";

// O módulo passa a escutar a janela quando é carregado: cada teste tem a sua.
async function pagina() {
  const janela = new EventTarget();
  vi.stubGlobal("window", janela);
  vi.resetModules();
  const { levarOFoco } = await import("./foco");
  return {
    acontece: (evento: string) => janela.dispatchEvent(new Event(evento)),
    // o que o site pede ao navegador quando leva o foco a um elemento
    pedidoDeFoco: () => {
      const focus = vi.fn();
      levarOFoco({ focus } as unknown as HTMLElement);
      return focus.mock.lastCall?.[0];
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("levarOFoco: o anel é de quem usa o teclado", () => {
  test("a última ação foi uma tecla: o foco vai com o anel", async () => {
    const p = await pagina();
    p.acontece("pointerdown");
    p.acontece("keydown");
    expect(p.pedidoDeFoco()).toEqual({ focusVisible: true });
  });

  test("a última ação foi um toque ou um clique: o foco vai sem o anel", async () => {
    const p = await pagina();
    p.acontece("keydown");
    p.acontece("pointerdown");
    expect(p.pedidoDeFoco()).toEqual({ focusVisible: false });
  });

  test("nenhuma ação ainda, foto aberta por endereço direto: sem o anel", async () => {
    const p = await pagina();
    expect(p.pedidoDeFoco()).toEqual({ focusVisible: false });
  });
});
