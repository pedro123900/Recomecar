import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  AO_MESMO_TEMPO,
  criarFila,
  PRAZO_MS,
  SemResposta,
  Travou,
  type Causa,
  type Passo,
} from "./fila-do-envio";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2099-01-02T14:32:00"));
});
afterEach(() => vi.useRealTimers());

const passar = (segundos: number) => vi.advanceTimersByTimeAsync(segundos * 1000);

// Cada pedido pela rede fica aberto até o teste responder por ele.
interface Pedido {
  item: string;
  andou: () => void;
  responder: () => void;
  falhar: () => void;
  largado: boolean;
}

function montar(
  itens: string[],
  passos: (item: string, passo: Passo, pela: (passo: Passo, item: string) => Promise<string>) => Promise<string> =
    (item, passo, pela) => pela(passo, item),
) {
  const pedidos: Pedido[] = [];
  const eventos: string[] = [];
  const rede = { causa: null as Causa | null };
  const sondar = vi.fn(async () => rede.causa);
  const pela = (passo: Passo, item: string) =>
    passo.pelaRede<string>(
      (sinal, andou) =>
        new Promise((resolver, recusar) => {
          const pedido: Pedido = {
            item,
            andou,
            responder: () => resolver("enviado"),
            falhar: () => recusar(new SemResposta({ tipo: "servidor" })),
            largado: false,
          };
          sinal.addEventListener("abort", () => {
            pedido.largado = true;
          });
          pedidos.push(pedido);
        }),
    );
  const fila = criarFila<string, string>({
    enviar: (item, passo) => passos(item, passo, pela),
    desistir: async (_, erro) =>
      erro instanceof SemResposta || erro instanceof Travou
        ? `falhou, ${erro.falha.tipo}`
        : "falhou, página",
    sondar,
    naoDivide: (item) => item.startsWith("vídeo"),
    empatam: (a, b) => a.startsWith("sem data") && b.startsWith("sem data"),
    aoDevolver: (item) => eventos.push(`${item} de volta à fila`),
    aoTerminar: (item, resultado) => eventos.push(`${item} ${resultado}`),
    aoPausar: ({ causa, desde }) =>
      eventos.push(`pausa: ${causa}, ${new Date(desde).toTimeString().slice(0, 8)}`),
    aoContinuar: () => eventos.push("continua"),
  });
  const envio = { sobraram: null as string[] | null };
  const rodada = fila.rodar(itens).then((sobraram) => {
    envio.sobraram = sobraram;
  });
  const abertos = () => pedidos.filter((p) => !p.largado).map((p) => p.item);
  const ultimo = (item: string) => pedidos.filter((p) => p.item === item).at(-1)!;
  // quem está enviando bem dá sinal o tempo todo
  const andando = async (segundos: number, itensQueAndam: string[]) => {
    for (let i = 0; i < segundos; i++) {
      for (const item of itensQueAndam) ultimo(item).andou();
      await passar(1);
    }
  };
  return { fila, pedidos, eventos, rede, sondar, envio, rodada, abertos, ultimo, andando };
}

// sobe e, na vez dele, grava
const subirEGravar = async (
  item: string,
  passo: Passo,
  pela: (passo: Passo, item: string) => Promise<string>,
) => {
  await pela(passo, `${item}: sobe`);
  await passo.minhaVez(() => {});
  return pela(passo, `${item}: grava`);
};

describe("três ao mesmo tempo", () => {
  test("dado um lote de cinco, então vão três, e cada um que termina abre lugar para o seguinte", async () => {
    const { pedidos, ultimo, envio } = montar(["a", "b", "c", "d", "e"]);
    await passar(0);
    expect(pedidos.map((p) => p.item)).toEqual(["a", "b", "c"]);
    expect(AO_MESMO_TEMPO).toBe(3);
    ultimo("b").responder();
    await passar(0);
    expect(pedidos.map((p) => p.item)).toEqual(["a", "b", "c", "d"]);
    for (const item of ["a", "c", "d"]) ultimo(item).responder();
    await passar(0);
    ultimo("e").responder();
    await passar(0);
    expect(envio.sobraram).toEqual([]);
  });

  test("dados três vídeos na frente, então vai um por vez, na ordem, e as fotos passam pelos outros dois lugares", async () => {
    const lote = ["vídeo 1", "vídeo 2", "vídeo 3", "a", "b", "c"];
    const { pedidos, ultimo, abertos, envio } = montar(lote);
    const comecaram = () => pedidos.map((p) => p.item);
    await passar(0);
    expect(comecaram()).toEqual(["vídeo 1", "a", "b"]);
    ultimo("a").responder();
    await passar(0);
    expect(comecaram()).toEqual(["vídeo 1", "a", "b", "c"]);
    ultimo("b").responder();
    ultimo("c").responder();
    await passar(0);
    // só há vídeo na fila, e um está no meio
    expect(comecaram()).toHaveLength(4);
    ultimo("vídeo 1").responder();
    await passar(0);
    expect(abertos().at(-1)).toBe("vídeo 2");
    ultimo("vídeo 2").responder();
    await passar(0);
    ultimo("vídeo 3").responder();
    await passar(0);
    expect(envio.sobraram).toEqual([]);
  });

  test("dado o vídeo que trava, então o seguinte entra no lugar dele, e ele tenta de novo no fim", async () => {
    const { pedidos, ultimo, andando, eventos } = montar(["vídeo 1", "vídeo 2", "a"]);
    await passar(0);
    await andando(61, ["a"]);
    expect(eventos).toEqual(["vídeo 1 de volta à fila"]);
    expect(pedidos.map((p) => p.item)).toEqual(["vídeo 1", "a", "vídeo 2"]);
    ultimo("vídeo 2").responder();
    await passar(0);
    expect(pedidos.at(-1)?.item).toBe("vídeo 1");
  });

  test("dado o que se faz no navegador, então é um arquivo por vez, na ordem do lote", async () => {
    const abertos: string[] = [];
    const soltar = new Map<string, () => void>();
    montar(["a", "b", "c"], (item, passo) =>
      passo.umPorVez(
        () =>
          new Promise<string>((resolver) => {
            abertos.push(item);
            soltar.set(item, () => resolver("aberto"));
          }),
      ),
    );
    await passar(0);
    expect(abertos).toEqual(["a"]);
    soltar.get("a")!();
    await passar(0);
    expect(abertos).toEqual(["a", "b"]);
  });

  test("dado um erro que não é de conexão, então o pedido não é repetido", async () => {
    let vezes = 0;
    const { eventos, sondar } = montar(["a"], (_, passo) =>
      passo.pelaRede(() => {
        vezes++;
        return Promise.reject(new Error("recusado"));
      }),
    );
    await passar(60);
    expect(eventos).toEqual(["a falhou, página"]);
    expect(vezes).toBe(1);
    expect(sondar).not.toHaveBeenCalled();
  });

  test("dado um erro que ninguém previu, então só aquele arquivo falha", async () => {
    const { eventos, ultimo, envio } = montar(["a", "b"], (item, passo, pela) =>
      item === "a" ? Promise.reject(new Error("defeito")) : pela(passo, item),
    );
    await passar(0);
    ultimo("b").responder();
    await passar(0);
    expect(eventos).toEqual(["a falhou, página", "b enviado"]);
    expect(envio.sobraram).toEqual([]);
  });
});

test("dado um erro ao desistir de um arquivo, então ele volta para o lote, e a janela não fica presa", async () => {
  const fila = criarFila<string, string>({
    enviar: async (item) => {
      if (item === "a") throw new Error("defeito");
      return "enviado";
    },
    desistir: () => Promise.reject(new Error("outro defeito")),
    sondar: async () => null,
    naoDivide: () => false,
    empatam: () => false,
    aoDevolver() {},
    aoTerminar() {},
    aoPausar() {},
    aoContinuar() {},
  });
  await expect(fila.rodar(["a", "b"])).resolves.toEqual(["a"]);
});

describe("a ordem de quem empata na data", () => {
  test("dados três sem data, quando o último termina de subir primeiro, então ele espera, e o registro segue a ordem do lote", async () => {
    const { pedidos, ultimo } = montar(["sem data 1", "sem data 2", "sem data 3"], subirEGravar);
    const gravando = () => pedidos.map((p) => p.item).filter((i) => i.endsWith("grava"));
    await passar(0);
    ultimo("sem data 3: sobe").responder();
    ultimo("sem data 2: sobe").responder();
    await passar(5);
    expect(gravando()).toEqual([]);
    ultimo("sem data 1: sobe").responder();
    await passar(0);
    expect(gravando()).toEqual(["sem data 1: grava"]);
    ultimo("sem data 1: grava").responder();
    await passar(0);
    ultimo("sem data 2: grava").responder();
    await passar(0);
    expect(gravando()).toEqual(["sem data 1: grava", "sem data 2: grava", "sem data 3: grava"]);
  });

  test("dado quem não empata com ninguém, então ele não espera", async () => {
    const { pedidos, ultimo } = montar(["sem data 1", "a"], subirEGravar);
    await passar(0);
    ultimo("a: sobe").responder();
    await passar(0);
    expect(pedidos.at(-1)?.item).toBe("a: grava");
  });

  test("dado o da frente que trava, então quem espera por ele segue quando ele larga o lugar", async () => {
    const { pedidos, ultimo, eventos } = montar(["sem data 1", "sem data 2"], subirEGravar);
    await passar(0);
    ultimo("sem data 2: sobe").responder();
    await passar(59);
    expect(pedidos.at(-1)?.item).toBe("sem data 2: sobe");
    await passar(2);
    expect(eventos).toEqual(["sem data 1 de volta à fila"]);
    expect(pedidos.map((p) => p.item)).toContain("sem data 2: grava");
  });

  test("dados muitos à espera do primeiro, então continuam subindo três, também depois que ele termina e todos gravam", async () => {
    const lote = Array.from({ length: 16 }, (_, i) => `sem data ${i + 1}`);
    const { pedidos, ultimo } = montar(lote, subirEGravar);
    const respondidos = new Set<Pedido>();
    const responder = async (item: string) => {
      respondidos.add(ultimo(item));
      ultimo(item).responder();
      await passar(0);
    };
    const subindo = () =>
      pedidos.filter((p) => p.item.endsWith("sobe") && !respondidos.has(p)).map((p) => p.item);
    await passar(0);
    for (let i = 2; i <= 10; i++) {
      expect(subindo()).toHaveLength(3);
      await responder(`sem data ${i}: sobe`);
    }
    expect(subindo()).toEqual(["sem data 1: sobe", "sem data 11: sobe", "sem data 12: sobe"]);
    await responder("sem data 1: sobe");
    for (let i = 1; i <= 10; i++) await responder(`sem data ${i}: grava`);
    expect(subindo()).toEqual(["sem data 11: sobe", "sem data 12: sobe", "sem data 13: sobe"]);
  });

  test("dado quem precisa esperar, então a tela fica sabendo; quem não precisa não avisa", async () => {
    const avisos: string[] = [];
    const { ultimo } = montar(["sem data 1", "sem data 2", "a"], async (item, passo, pela) => {
      await pela(passo, item);
      await passo.minhaVez(() => avisos.push(item));
      return "enviado";
    });
    await passar(0);
    for (const item of ["a", "sem data 2", "sem data 1"]) {
      ultimo(item).responder();
      await passar(0);
    }
    expect(avisos).toEqual(["sem data 2"]);
  });

  test("dado quem espera a vez, quando a pessoa para, então ele para também", async () => {
    const { ultimo, fila, envio } = montar(["sem data 1", "sem data 2"], subirEGravar);
    await passar(0);
    ultimo("sem data 2: sobe").responder();
    await passar(0);
    fila.parar();
    await passar(0);
    expect(envio.sobraram).toEqual(["sem data 1", "sem data 2"]);
  });
});

describe("o prazo de um arquivo", () => {
  test("dado um arquivo parado há 1 minuto e os outros andando, então ele larga o lugar, vai para o fim da fila e tenta mais uma vez", async () => {
    const { pedidos, eventos, ultimo, andando, sondar } = montar(["a", "b", "c", "d", "e"]);
    await passar(0);
    await andando(58, ["b", "c"]);
    expect(ultimo("a").largado).toBe(false);
    await andando(3, ["b", "c"]);
    expect(ultimo("a").largado).toBe(true);
    expect(eventos).toEqual(["a de volta à fila"]);
    // o lugar dele é de quem estava esperando, e ele vem depois de todos
    expect(pedidos.map((p) => p.item)).toEqual(["a", "b", "c", "d"]);
    ultimo("b").responder();
    ultimo("c").responder();
    await passar(0);
    expect(pedidos.map((p) => p.item)).toEqual(["a", "b", "c", "d", "e", "a"]);
    // com os outros andando, não há por que conferir a conexão
    expect(sondar).not.toHaveBeenCalled();
    ultimo("a").responder();
    await passar(0);
    expect(eventos.at(-1)).toBe("a enviado");
  });

  test("dado o arquivo que trava nas duas vezes, então ele falha, e o lote termina", async () => {
    const { eventos, envio, ultimo } = montar(["a", "b"]);
    await passar(0);
    ultimo("b").responder();
    await passar(130);
    expect(eventos).toEqual(["b enviado", "a de volta à fila", "a falhou, parado"]);
    expect(envio.sobraram).toEqual([]);
  });

  test("dado um arquivo que dá sinal a cada 50 segundos, então ele nunca vence", async () => {
    const { ultimo, eventos } = montar(["a"]);
    await passar(0);
    for (let i = 0; i < 20; i++) {
      await passar(50);
      ultimo("a").andou();
    }
    expect(ultimo("a").largado).toBe(false);
    expect(eventos).toEqual([]);
  });

  test("dado um arquivo que o navegador não termina de abrir, então ele passa a vez depois de 1 minuto", async () => {
    const abertos: string[] = [];
    const { eventos, envio } = montar(["a", "b"], (item, passo) =>
      passo.umPorVez(() => {
        abertos.push(item);
        return item === "a" ? new Promise<string>(() => {}) : Promise.resolve("aberto");
      }),
    );
    await passar(59);
    expect(abertos).toEqual(["a"]);
    await passar(2);
    expect(abertos).toEqual(["a", "b", "a"]);
    await passar(61);
    expect(eventos).toEqual(["a de volta à fila", "b aberto", "a falhou, parado-abrindo"]);
    expect(envio.sobraram).toEqual([]);
  });

  test("dado o arquivo parado, quando a conexão morre pouco antes do prazo, então ele espera a conferência, que é lenta, e não vence", async () => {
    const { ultimo, eventos, sondar } = montar(["a"]);
    await passar(55);
    sondar.mockImplementation(
      () => new Promise((resolver) => setTimeout(() => resolver("internet"), 15_000)),
    );
    await passar(15);
    expect(ultimo("a").largado).toBe(false);
    await passar(10);
    expect(eventos).toEqual([expect.stringMatching(/^pausa: internet/)]);
  });

  test("dado o computador que dormiu 3 horas, quando ele acorda, então ninguém vence por causa disso", async () => {
    const { ultimo, eventos } = montar(["a", "b"]);
    await passar(5);
    vi.setSystemTime(Date.now() + 3 * 3_600_000);
    await passar(3);
    expect(ultimo("a").largado).toBe(false);
    expect(ultimo("b").largado).toBe(false);
    expect(eventos).toEqual([]);
  });

  describe("com a aba escondida, em que o navegador bate o relógio uma vez por minuto", () => {
    beforeEach(() => {
      const bater = setInterval;
      vi.stubGlobal("setInterval", (fazer: () => void) => bater(fazer, 60_000));
    });
    afterEach(() => vi.unstubAllGlobals());

    test("dado um arquivo que trava e os outros andando, então ele larga o lugar", async () => {
      const { ultimo, eventos, andando } = montar(["a", "b", "c", "d"]);
      await passar(0);
      await andando(3 * 60, ["b", "c"]);
      expect(ultimo("a").largado).toBe(true);
      expect(eventos).toEqual(["a de volta à fila"]);
    });

    test("dado o último arquivo, que trava nas duas vezes, então o lote termina", async () => {
      const { eventos, envio } = montar(["a"]);
      await passar(6 * 60);
      expect(eventos).toEqual(["a de volta à fila", "a falhou, parado"]);
      expect(envio.sobraram).toEqual([]);
    });

    test("dados os três andando por 10 minutos, então ninguém larga o lugar", async () => {
      const { pedidos, eventos, andando } = montar(["a", "b", "c"]);
      await passar(0);
      await andando(10 * 60, ["a", "b", "c"]);
      expect(pedidos.map((p) => p.largado)).toEqual([false, false, false]);
      expect(eventos).toEqual([]);
    });

    test("dada a conexão que volta logo antes de o relógio bater, então o pedido que estava aberto tem os 20 segundos dele", async () => {
      const { pedidos, eventos, rede, fila } = montar(["a"]);
      rede.causa = "internet";
      await passar(175);
      rede.causa = null;
      fila.conferir();
      await passar(10);
      expect(eventos.at(-1)).toBe("continua");
      expect(pedidos).toHaveLength(1);
      await passar(60);
      expect(pedidos).toHaveLength(2);
      expect(eventos.at(-1)).toBe("continua");
    });
  });
});

describe("a pausa", () => {
  test("dada a conexão que cai, então nada falha: o lote pausa e, quando ela volta, os pedidos são refeitos sozinhos", async () => {
    const { pedidos, eventos, rede, ultimo, envio, sondar } = montar(["a", "b", "c", "d"]);
    await passar(0);
    rede.causa = "internet";
    for (const item of ["a", "b", "c"]) ultimo(item).falhar();
    await passar(0);
    // três que caem juntos fazem uma pergunta só
    expect(sondar).toHaveBeenCalledTimes(1);
    await passar(4);
    expect(eventos).toEqual(["pausa: internet, 14:32:00"]);
    await passar(1800);
    expect(pedidos).toHaveLength(3);
    rede.causa = null;
    await passar(6);
    expect(eventos).toEqual(["pausa: internet, 14:32:00", "continua"]);
    expect(pedidos.map((p) => p.item)).toEqual(["a", "b", "c", "a", "b", "c"]);
    for (const item of ["a", "b", "c"]) ultimo(item).responder();
    await passar(0);
    ultimo("d").responder();
    await passar(0);
    expect(eventos.slice(2)).toEqual(["a enviado", "b enviado", "c enviado", "d enviado"]);
    expect(envio.sobraram).toEqual([]);
  });

  test("dada uma queda de 2 segundos, então a tela não chega a dizer que pausou", async () => {
    const { eventos, rede, ultimo, fila } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(2);
    rede.causa = null;
    fila.conferir();
    await passar(0);
    ultimo("a").responder();
    await passar(5);
    expect(eventos).toEqual(["a enviado"]);
  });

  test("dados todos calados há 10 segundos com a conexão morta, então é pausa, desde o último sinal, e ninguém vence o prazo", async () => {
    const { pedidos, eventos, rede, ultimo, andando } = montar(["a", "b", "c"]);
    await passar(0);
    // o último sinal é o do começo do quinto segundo
    await andando(5, ["a", "b", "c"]);
    rede.causa = "internet";
    await passar(8);
    expect(eventos).toEqual([]);
    await passar(3);
    expect(eventos).toEqual(["pausa: internet, 14:32:04"]);
    await passar(600);
    // continuam abertos: se a conexão for a mesma, eles seguem de onde estavam
    expect(pedidos.every((p) => !p.largado)).toBe(true);
    rede.causa = null;
    await passar(6);
    for (const item of ["a", "b", "c"]) ultimo(item).responder();
    await passar(0);
    expect(pedidos).toHaveLength(3);
    expect(eventos.slice(1)).toEqual(["continua", "a enviado", "b enviado", "c enviado"]);
  });

  test("dada a rede muda e um arquivo que o navegador acabou de começar a abrir, então ele não esconde o silêncio dos outros", async () => {
    const { sondar, ultimo } = montar(["a", "b", "c"], async (item, passo, pela) => {
      await pela(passo, item);
      return passo.umPorVez(() => new Promise<string>(() => {}));
    });
    await passar(8);
    ultimo("c").responder();
    await passar(3);
    expect(sondar).toHaveBeenCalled();
  });

  test("dados três calados há tempos diferentes, então a pausa é desde o sinal mais novo", async () => {
    const { eventos, rede, ultimo, andando } = montar(["a", "b", "c"]);
    await passar(0);
    // o último sinal do "a" é o do começo do oitavo segundo, e os outros nunca deram
    await andando(8, ["a"]);
    rede.causa = "internet";
    ultimo("c").falhar();
    await passar(4);
    expect(eventos).toEqual(["pausa: internet, 14:32:07"]);
  });

  // o que falhou deu o sinal mais novo, e o outro está calado há 8 segundos
  test("dada uma queda de 1 segundo, com outro arquivo calado há 8, então a tela não chega a dizer que pausou", async () => {
    const { eventos, rede, ultimo, fila, andando } = montar(["a", "b"]);
    await passar(0);
    await andando(8, ["a"]);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(1);
    rede.causa = null;
    fila.conferir();
    await passar(5);
    expect(eventos).toEqual([]);
  });

  test("dada a queda que dura, então a hora é a do sinal mais novo, também quando quem o deu é o que falhou", async () => {
    const { eventos, rede, ultimo, andando } = montar(["a", "b"]);
    await passar(0);
    await andando(8, ["a"]);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(6);
    expect(eventos).toEqual(["pausa: internet, 14:32:07"]);
  });

  test("dados todos calados há 8 segundos, quando um cai por 1 segundo, então a tela não chega a dizer que pausou", async () => {
    const { eventos, rede, ultimo, fila } = montar(["a", "b"]);
    await passar(8);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(1);
    rede.causa = null;
    fila.conferir();
    await passar(5);
    expect(eventos).toEqual([]);
  });

  test("dada a resposta que chegou há 1 segundo, quando o pedido seguinte cai, então a hora é a dela", async () => {
    const { eventos, rede, ultimo } = montar(["a", "b"], (item, passo, pela) =>
      pela(passo, item).then(() => pela(passo, item)),
    );
    await passar(7);
    ultimo("a").responder();
    await passar(1);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(4);
    expect(eventos).toEqual(["pausa: internet, 14:32:07"]);
  });

  test("dados todos calados com a conexão boa, quando ela cai depois, então a hora é a da última conferência boa", async () => {
    const { eventos, rede } = montar(["a"]);
    // conferida aos 10, 20 e 30 segundos
    await passar(35);
    rede.causa = "internet";
    await passar(6);
    expect(eventos).toEqual(["pausa: internet, 14:32:30"]);
  });

  test("dado o arquivo que o navegador acabou de abrir, então isso não é sinal da conexão", async () => {
    let abriu!: () => void;
    const { eventos, rede, ultimo } = montar(["a"], async (item, passo, pela) => {
      await passo.umPorVez(() => new Promise<void>((seguir) => { abriu = seguir; }));
      return pela(passo, item);
    });
    await passar(8);
    rede.causa = "internet";
    abriu();
    await passar(0);
    ultimo("a").falhar();
    await passar(4);
    expect(eventos).toEqual(["pausa: internet, 14:32:00"]);
  });

  test("dada a conferência que leva 4 segundos para falhar, então a pausa aparece com ela: os 3 são os da queda", async () => {
    const { eventos, ultimo, sondar } = montar(["a"]);
    await passar(0);
    sondar.mockImplementation(
      () => new Promise((resolver) => setTimeout(() => resolver("internet"), 4_000)),
    );
    ultimo("a").falhar();
    await passar(4);
    expect(eventos).toEqual(["pausa: internet, 14:32:00"]);
  });

  // o conversor de HEIC vem do site: sem conexão, a foto não termina de abrir
  test("dada a conexão que morre com todos ainda abrindo no navegador, então é pausa, e a culpa não é do arquivo", async () => {
    const { eventos, rede } = montar(["a", "b"], (_, passo) =>
      passo.umPorVez(() => new Promise<string>(() => {})),
    );
    rede.causa = "internet";
    await passar(90);
    expect(eventos).toEqual(["pausa: internet, 14:32:00"]);
  });

  test("dado o arquivo que o navegador ainda abria quando a conexão volta, então o prazo dele é o de sempre", async () => {
    const abrir = vi.fn(() => new Promise<string>(() => {}));
    const { eventos, rede } = montar(["a"], (_, passo) => passo.umPorVez(abrir));
    rede.causa = "internet";
    await passar(15);
    rede.causa = null;
    await passar(6);
    expect(eventos.at(-1)).toBe("continua");
    await passar(50);
    expect(abrir).toHaveBeenCalledTimes(1);
    await passar(15);
    expect(eventos.at(-1)).toBe("a de volta à fila");
  });

  test("dadas várias quedas no mesmo arquivo, então nenhuma gasta a tentativa dele", async () => {
    const { eventos, rede, ultimo, pedidos } = montar(["a"]);
    await passar(0);
    for (let queda = 0; queda < 6; queda++) {
      rede.causa = "internet";
      ultimo("a").falhar();
      await passar(4);
      rede.causa = null;
      await passar(6);
    }
    expect(pedidos).toHaveLength(7);
    expect(eventos).not.toContain("a de volta à fila");
  });

  describe("a segunda queda em cima do mesmo arquivo", () => {
    const cair = async ({ rede, ultimo }: ReturnType<typeof montar>, itens: string[]) => {
      rede.causa = "internet";
      for (const item of itens) ultimo(item).falhar();
      await passar(4);
      rede.causa = null;
      await passar(6);
    };

    test("dados três cortados duas vezes, com outros na fila, então os outros passam na frente, e eles voltam no fim, na ordem do lote", async () => {
      const tudo = montar(["a", "b", "c", "d", "e", "f", "g"]);
      const { pedidos, eventos, ultimo } = tudo;
      const comecaram = () => pedidos.map((p) => p.item);
      await passar(0);
      await cair(tudo, ["a", "b", "c"]);
      // na primeira, cada um recomeça no lugar em que estava
      expect(comecaram()).toEqual(["a", "b", "c", "a", "b", "c"]);
      const voltaram = () => eventos.filter((e) => e.endsWith("de volta à fila")).length;
      tudo.rede.causa = "internet";
      for (const item of ["c", "a", "b"]) ultimo(item).falhar();
      await passar(30);
      // na pausa a janela fica parada: eles só saem do lugar quando a conexão volta
      expect(voltaram()).toBe(0);
      tudo.rede.causa = null;
      await passar(6);
      expect(comecaram().slice(6)).toEqual(["d", "e", "f"]);
      expect(voltaram()).toBe(3);
      for (const item of ["d", "e", "f", "g"]) {
        ultimo(item).responder();
        await passar(0);
      }
      expect(comecaram().slice(6)).toEqual(["d", "e", "f", "g", "a", "b", "c"]);
    });

    test("dados mais cortados que lugares, então cada um tem a sua vez: quem volta de novo espera os que voltaram menos", async () => {
      const tudo = montar(["a", "b", "c", "d"]);
      const { pedidos } = tudo;
      const comecaram = () => pedidos.map((p) => p.item);
      await passar(0);
      await cair(tudo, ["a", "b", "c"]);
      await cair(tudo, ["a", "b", "c"]);
      expect(comecaram().slice(-3)).toEqual(["d", "a", "b"]);
      await cair(tudo, ["a", "b"]);
      await cair(tudo, ["a", "b"]);
      // o "c" esperava desde a primeira vez
      expect(comecaram().slice(-2)).toEqual(["c", "a"]);
    });

    test("então ela não gasta a tentativa: depois disso ele ainda pode travar uma vez", async () => {
      const tudo = montar(["a", "b", "c", "d"]);
      const { eventos, ultimo } = tudo;
      const doA = () => eventos.filter((e) => e.startsWith("a "));
      await passar(0);
      await cair(tudo, ["a"]);
      await cair(tudo, ["a"]);
      for (const item of ["b", "c", "d"]) ultimo(item).responder();
      await passar(0);
      expect(doA()).toEqual(["a de volta à fila"]);
      await passar(61);
      expect(doA()).toEqual(["a de volta à fila", "a de volta à fila"]);
      await passar(61);
      expect(doA().at(-1)).toBe("a falhou, parado");
    });

    test("dado o pedido que morreu calado, então ele conta como cortado", async () => {
      const { pedidos, eventos, rede, ultimo } = montar(["a", "b", "c", "d"]);
      for (const item of ["b", "c", "d"]) {
        await passar(0);
        ultimo(item).responder();
      }
      await passar(0);
      // sem ninguém na fila, ele não tem para quem passar a vez
      for (let queda = 1; queda <= 3; queda++) {
        rede.causa = "internet";
        await passar(12);
        rede.causa = null;
        await passar(6 + 21);
        expect(pedidos.filter((p) => p.item === "a")).toHaveLength(1 + queda);
      }
      expect(eventos).not.toContain("a de volta à fila");
    });

    test("dado o pedido que morreu calado duas vezes, com outro na fila, então ele passa a vez", async () => {
      const { pedidos, rede } = montar(["a", "b", "c", "d"]);
      await passar(0);
      for (let queda = 1; queda <= 2; queda++) {
        rede.causa = "internet";
        await passar(12);
        rede.causa = null;
        await passar(6 + 21);
      }
      expect(pedidos.map((p) => p.item).slice(6, 7)).toEqual(["d"]);
    });

    test("dado o que os outros esperam para gravar, com a fila vazia, então eles gravam, e ele recomeça depois", async () => {
      const tudo = montar(["sem data 1", "sem data 2"], subirEGravar);
      const { pedidos, ultimo } = tudo;
      const comecaram = () => pedidos.map((p) => p.item);
      await passar(0);
      ultimo("sem data 2: sobe").responder();
      await passar(0);
      await cair(tudo, ["sem data 1: sobe"]);
      expect(comecaram()).not.toContain("sem data 2: grava");
      await cair(tudo, ["sem data 1: sobe"]);
      expect(comecaram().slice(-2).sort()).toEqual(["sem data 1: sobe", "sem data 2: grava"]);
    });

    test("dado o vídeo comprido, então o vídeo seguinte passa na frente dele", async () => {
      const tudo = montar(["vídeo 1", "vídeo 2"]);
      const { pedidos, abertos } = tudo;
      await passar(0);
      await cair(tudo, ["vídeo 1"]);
      expect(pedidos.map((p) => p.item)).toEqual(["vídeo 1", "vídeo 1"]);
      await cair(tudo, ["vídeo 1"]);
      expect(pedidos.map((p) => p.item)).toEqual(["vídeo 1", "vídeo 1", "vídeo 2"]);
      expect(abertos().at(-1)).toBe("vídeo 2");
    });
  });

  test("dada a causa que muda antes de a pausa aparecer, então a tela só vê a última", async () => {
    const { eventos, rede, ultimo, fila } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(1);
    rede.causa = "login";
    fila.conferir();
    // os 3 segundos são os da pausa, e não os da causa nova
    await passar(2);
    expect(eventos).toEqual(["pausa: login, 14:32:01"]);
  });

  test("dada a conferência que falha por um erro dela, então conta como o site fora", async () => {
    const { eventos, ultimo, sondar } = montar(["a"]);
    sondar.mockRejectedValue(new Error("defeito"));
    await passar(0);
    ultimo("a").falhar();
    await passar(4);
    expect(eventos).toEqual(["pausa: site, 14:32:00"]);
  });

  test("dados todos calados com a conexão boa, então o prazo corre e o lote anda", async () => {
    const { eventos, sondar } = montar(["a"]);
    await passar(45);
    // aos 10, 20, 30 e 40 segundos, e não a cada batida do relógio
    expect(sondar).toHaveBeenCalledTimes(4);
    await passar(16);
    expect(eventos).toEqual(["a de volta à fila"]);
  });

  test("dado o pedido que ficou na conexão velha, quando ela volta e ele não dá sinal em 20 segundos, então começa outro sem gastar a tentativa", async () => {
    const { pedidos, eventos, rede, ultimo } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    await passar(12);
    rede.causa = null;
    await passar(6);
    expect(eventos.at(-1)).toBe("continua");
    await passar(16);
    expect(pedidos).toHaveLength(1);
    await passar(5);
    expect(pedidos).toHaveLength(2);
    expect(pedidos[0].largado).toBe(true);
    expect(eventos).not.toContain("a de volta à fila");
    ultimo("a").responder();
    await passar(0);
    expect(eventos.at(-1)).toBe("a enviado");
  });

  test("dado o pedido que continuou depois da volta, então o prazo dele é o de sempre", async () => {
    const { pedidos, rede, ultimo } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    await passar(12);
    rede.causa = null;
    await passar(6);
    ultimo("a").andou();
    await passar(50);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].largado).toBe(false);
  });

  test("dado o login que vence no meio da pausa, então a causa muda na tela, com a hora em que a nova começou", async () => {
    const { eventos, rede, ultimo } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(4);
    rede.causa = "login";
    await passar(6);
    expect(eventos).toEqual(["pausa: internet, 14:32:00", "pausa: login, 14:32:05"]);
  });

  test("dada a conexão que volta logo depois de a pausa aparecer, então ela fica 2 segundos, e nada recomeça antes disso", async () => {
    const { eventos, rede, ultimo, fila, pedidos } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(3);
    expect(eventos).toEqual(["pausa: internet, 14:32:00"]);
    rede.causa = null;
    fila.conferir();
    await passar(1.9);
    expect(eventos).toHaveLength(1);
    expect(pedidos).toHaveLength(1);
    await passar(1.1);
    expect(eventos.at(-1)).toBe("continua");
    expect(pedidos).toHaveLength(2);
  });

  test("dado o pedido que morre nesses 2 segundos, então a culpa é da queda: ele recomeça junto com a volta", async () => {
    const { rede, ultimo, fila, pedidos, eventos } = montar(["a"]);
    // a rede fica muda: o pedido continua aberto
    rede.causa = "internet";
    await passar(10);
    expect(eventos).toHaveLength(1);
    rede.causa = null;
    fila.conferir();
    await passar(1.5);
    ultimo("a").falhar();
    await passar(0.4);
    expect(pedidos).toHaveLength(1);
    await passar(0.1);
    expect(eventos.at(-1)).toBe("continua");
    expect(pedidos).toHaveLength(2);
  });

  test("dada a conexão que volta e cai de novo dentro desses 2 segundos, então a pausa continua", async () => {
    const { eventos, rede, ultimo, fila, pedidos } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(3);
    rede.causa = null;
    fila.conferir();
    await passar(1);
    rede.causa = "internet";
    fila.conferir();
    await passar(4);
    expect(eventos).toEqual(["pausa: internet, 14:32:00"]);
    expect(pedidos).toHaveLength(1);
  });

  test("dado o aviso do navegador, então a conferência é na hora", async () => {
    const { eventos, rede, ultimo, fila, pedidos } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(6);
    rede.causa = null;
    fila.conferir();
    await passar(0);
    expect(eventos.at(-1)).toBe("continua");
    expect(pedidos).toHaveLength(2);
  });

  test("dado o aviso do navegador com uma pergunta já no ar, quando ela falha, então a tela pergunta de novo na hora", async () => {
    const { eventos, rede, ultimo, sondar, fila } = montar(["a"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(4);
    // esta saiu antes de a internet voltar
    let responder!: (causa: Causa | null) => void;
    sondar.mockImplementationOnce(() => new Promise((resolver) => (responder = resolver)));
    await passar(3);
    rede.causa = null;
    fila.conferir();
    responder("internet");
    await passar(0);
    expect(eventos.at(-1)).toBe("continua");
  });

  test("dada uma pergunta no ar, quando o último arquivo termina e a resposta chega depois, então a janela terminada não fica sabendo", async () => {
    const { eventos, ultimo, sondar, envio } = montar(["a"]);
    let responder!: (causa: Causa) => void;
    sondar.mockImplementation(() => new Promise((resolver) => (responder = resolver)));
    await passar(12);
    ultimo("a").responder();
    await passar(0);
    expect(envio.sobraram).toEqual([]);
    responder("internet");
    await passar(5);
    expect(eventos).toEqual(["a enviado"]);
  });
});

describe("sem resposta, com a conexão boa", () => {
  test("dado o pedido que falha, então ele é refeito depois de 1, 3 e 10 segundos; depois o arquivo vai para o fim da fila, e na segunda vez falha", async () => {
    const { pedidos, eventos, ultimo, envio } = montar(["a"]);
    await passar(0);
    for (const espera of [1, 3, 10]) {
      ultimo("a").falhar();
      const antes = pedidos.length;
      await passar(espera - 0.1);
      expect(pedidos).toHaveLength(antes);
      await passar(0.2);
      expect(pedidos).toHaveLength(antes + 1);
    }
    ultimo("a").falhar();
    await passar(0);
    expect(eventos).toEqual(["a de volta à fila"]);
    for (const espera of [1, 3, 10]) {
      ultimo("a").falhar();
      await passar(espera);
    }
    ultimo("a").falhar();
    await passar(0);
    expect(eventos).toEqual(["a de volta à fila", "a falhou, servidor"]);
    expect(envio.sobraram).toEqual([]);
  });
});

describe("parar o envio", () => {
  test("dada a pausa, quando a pessoa para, então tudo é largado, e sobra o que não terminou, na ordem do lote", async () => {
    const { eventos, rede, ultimo, fila, envio, pedidos } = montar(["a", "b", "c", "d", "e"]);
    await passar(0);
    ultimo("b").responder();
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(4);
    fila.parar();
    await passar(0);
    expect(envio.sobraram).toEqual(["a", "c", "d", "e"]);
    expect(pedidos.filter((p) => p.item !== "b").every((p) => p.largado)).toBe(true);
    // nada mais anda, nem o relógio
    expect(vi.getTimerCount()).toBe(0);
    rede.causa = null;
    await passar(60);
    expect(pedidos).toHaveLength(4);
    expect(eventos).toEqual(["b enviado", "pausa: internet, 14:32:00"]);
  });

  test("dados três que ainda nem tinham começado, quando a pessoa para, então nenhum começa", async () => {
    const comecaram: string[] = [];
    const { fila, envio } = montar(["a", "b", "c", "d", "e", "f"], (item, passo, pela) => {
      comecaram.push(item);
      return pela(passo, item);
    });
    await passar(0);
    fila.parar();
    await passar(0);
    expect(comecaram).toEqual(["a", "b", "c"]);
    expect(envio.sobraram).toHaveLength(6);
  });

  test("dada a conferência no meio, quando a pessoa para, então a pausa não aparece depois do fim", async () => {
    const { eventos, sondar, fila } = montar(["a"]);
    let responder!: (causa: Causa) => void;
    sondar.mockImplementation(() => new Promise((resolver) => (responder = resolver)));
    await passar(12);
    fila.parar();
    responder("internet");
    await passar(5);
    expect(eventos).toEqual([]);
  });

  test("dada a pausa e uma pergunta no ar, quando a pessoa para e a resposta chega depois, então a janela terminada não fica sabendo", async () => {
    for (const resposta of ["login", null] as const) {
      const { eventos, rede, ultimo, sondar, fila, envio } = montar(["a"]);
      await passar(0);
      rede.causa = "internet";
      ultimo("a").falhar();
      await passar(4);
      let responder!: (causa: Causa | null) => void;
      sondar.mockImplementation(() => new Promise((resolver) => (responder = resolver)));
      await passar(3);
      fila.parar();
      await passar(0);
      expect(envio.sobraram).toEqual(["a"]);
      responder(resposta);
      await passar(1);
      expect(eventos, String(resposta)).toEqual([expect.stringMatching(/^pausa: internet/)]);
    }
  });

  test("dado o pedido que morreu na pausa e espera a pergunta, quando a pessoa para, então o envio acaba na hora", async () => {
    const { rede, ultimo, sondar, fila, envio } = montar(["a", "b"]);
    await passar(0);
    rede.causa = "internet";
    ultimo("a").falhar();
    await passar(4);
    // a rede ficou muda: a pergunta seguinte não tem resposta
    sondar.mockImplementation(() => new Promise(() => {}));
    await passar(3);
    ultimo("b").falhar();
    await passar(1);
    fila.parar();
    await passar(0);
    expect(envio.sobraram).toEqual(["a", "b"]);
  });

  test("dado o aviso do navegador, quando a pessoa já parou, então ninguém pergunta mais nada", async () => {
    const { sondar, fila } = montar(["a"]);
    await passar(0);
    fila.parar();
    fila.conferir();
    await passar(30);
    expect(sondar).not.toHaveBeenCalled();
  });

  test("dado o arquivo que está desistindo, quando a pessoa para, então o pedido dele também é largado", async () => {
    let doArquivo: AbortSignal | undefined;
    const fila = criarFila<string, string>({
      enviar: () => Promise.reject(new Error("defeito")),
      desistir: (_, __, sinal) => {
        doArquivo = sinal;
        return new Promise(() => {});
      },
      sondar: async () => null,
      naoDivide: () => false,
      empatam: () => false,
      aoDevolver() {},
      aoTerminar() {},
      aoPausar() {},
      aoContinuar() {},
    });
    void fila.rodar(["a"]);
    await passar(0);
    expect(doArquivo?.aborted).toBe(false);
    fila.parar();
    expect(doArquivo?.aborted).toBe(true);
  });

  test("dados todos esperando a conexão, quando a pessoa para, então o envio acaba na hora", async () => {
    const { rede, ultimo, fila, envio } = montar(["a", "b", "c", "d"]);
    await passar(0);
    rede.causa = "internet";
    for (const item of ["a", "b", "c"]) ultimo(item).falhar();
    await passar(4);
    fila.parar();
    await passar(0);
    expect(envio.sobraram).toEqual(["a", "b", "c", "d"]);
  });

  test("dado quem espera entre uma repetição e outra, quando a pessoa para, então ele também para na hora", async () => {
    const { ultimo, fila, envio } = montar(["a"]);
    await passar(0);
    ultimo("a").falhar();
    await passar(0);
    fila.parar();
    await passar(0);
    expect(envio.sobraram).toEqual(["a"]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

test("o prazo é de 1 minuto", () => {
  expect(PRAZO_MS).toBe(60_000);
});
