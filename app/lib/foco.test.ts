import { afterEach, describe, expect, test, vi } from "vitest";

// O módulo passa a escutar a janela quando é carregado: cada teste tem a sua.
async function pagina() {
  const janela = new EventTarget();
  vi.stubGlobal("window", janela);
  vi.resetModules();
  const { levarOFoco, tirarOAnelDoMouse } = await import("./foco");
  return {
    acontece: (evento: string) => janela.dispatchEvent(new Event(evento)),
    tirarOAnelDoMouse,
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

describe("tirarOAnelDoMouse: numa janela que abre, quem dá o foco é o navegador", () => {
  // o botão que recebeu o foco, e o que acontece com ele
  function botaoComFoco(comAnel: boolean) {
    const passos: string[] = [];
    vi.stubGlobal("document", {
      activeElement: {
        matches: (seletor: string) => seletor === ":focus-visible" && comAnel,
        blur: () => passos.push("perde o foco"),
        focus: (opcoes: FocusOptions & { focusVisible?: boolean }) =>
          passos.push(opcoes.focusVisible ? "recebe com o anel" : "recebe sem o anel"),
      },
    });
    return passos;
  }

  test("aberta com o mouse, e o navegador pôs o anel: o foco sai e volta sem ele", async () => {
    const p = await pagina();
    const passos = botaoComFoco(true);
    p.acontece("keydown");
    p.acontece("pointerdown");
    p.tirarOAnelDoMouse();
    expect(passos).toEqual(["perde o foco", "recebe sem o anel"]);
  });

  test("aberta com o mouse, e o navegador não pôs o anel: ninguém mexe no foco", async () => {
    const p = await pagina();
    const passos = botaoComFoco(false);
    p.acontece("pointerdown");
    p.tirarOAnelDoMouse();
    expect(passos).toEqual([]);
  });

  test("aberta com o teclado: o anel fica", async () => {
    const p = await pagina();
    const passos = botaoComFoco(true);
    p.acontece("pointerdown");
    p.acontece("keydown");
    p.tirarOAnelDoMouse();
    expect(passos).toEqual([]);
  });
});
