import { describe, expect, test } from "vitest";
import { comecoDoGesto, criarGesto, trocaPeloGesto } from "./gesto";

// um dedo que encosta em (200, 300) e sai depois de andar dx e dy
const arrastar = (dx: number, dy = 0, escala = 1) =>
  trocaPeloGesto(comecoDoGesto([{ x: 200, y: 300 }]), { x: 200 + dx, y: 300 + dy }, escala);

describe("passar de foto com o dedo", () => {
  test("dado um dedo que arrasta 40px ou mais para a esquerda, então abre a próxima; para a direita, a anterior", () => {
    expect(arrastar(-40)).toBe("proxima");
    expect(arrastar(-180, 60)).toBe("proxima");
    expect(arrastar(40)).toBe("anterior");
    expect(arrastar(180, -60)).toBe("anterior");
  });

  test("dado um arrastar de menos de 40px, então nada", () => {
    expect(arrastar(-39)).toBeNull();
    expect(arrastar(39)).toBeNull();
    expect(arrastar(0)).toBeNull();
  });

  test("dado um movimento que não é mais horizontal que vertical, então nada", () => {
    expect(arrastar(-60, 200)).toBeNull();
    expect(arrastar(60, -200)).toBeNull();
    expect(arrastar(-60, 60)).toBeNull();
  });

  test("dados dois dedos, então nada, mesmo que um deles termine longe", () => {
    const comeco = comecoDoGesto([
      { x: 150, y: 300 },
      { x: 250, y: 300 },
    ]);
    expect(trocaPeloGesto(comeco, { x: 20, y: 300 }, 1)).toBeNull();
  });

  test("dado um segundo dedo que encosta no meio do arrastar, então nada, mesmo que o primeiro termine longe", () => {
    // o componente refaz o começo a cada dedo que encosta
    const encostadas = [[{ x: 200, y: 300 }], [{ x: 150, y: 300 }, { x: 320, y: 300 }]];
    let comeco: ReturnType<typeof comecoDoGesto> = null;
    for (const dedos of encostadas) comeco = comecoDoGesto(dedos);
    expect(trocaPeloGesto(comeco, { x: 20, y: 300 }, 1)).toBeNull();
  });

  test("dada a página ampliada, então arrastar passeia pela foto e não troca", () => {
    expect(arrastar(-180, 0, 2)).toBeNull();
    expect(arrastar(180, 0, 1.2)).toBeNull();
  });

  test("dada a página de volta ao tamanho normal com o resto de conta do navegador, então volta a valer", () => {
    expect(arrastar(-180, 0, 1.0000001)).toBe("proxima");
    expect(arrastar(-180, 0, 0.9999999)).toBe("proxima");
  });
});

describe("o arrastar em andamento, como o componente o conta", () => {
  const centro = { x: 200, y: 300 };
  const longe = { x: 20, y: 300 };

  test("dado o vídeo que anda durante o arrastar, então nada: o dedo estava na barra de tempo dele", () => {
    const gesto = criarGesto();
    gesto.encostou([centro]);
    gesto.videoAndou();
    expect(gesto.soltou(longe, 0, 1)).toBeNull();
  });

  test("dado um arrastar na barra de tempo, então o arrastar seguinte, em cima do vídeo, troca de foto", () => {
    const gesto = criarGesto();
    gesto.encostou([centro]);
    gesto.videoAndou();
    gesto.soltou(longe, 0, 1);
    gesto.encostou([centro]);
    expect(gesto.soltou(longe, 0, 1)).toBe("proxima");
  });

  test("dado um dedo que sai com outro ainda na tela, então nada, nem quando o outro sai", () => {
    const gesto = criarGesto();
    gesto.encostou([centro]);
    expect(gesto.soltou(longe, 1, 1)).toBeNull();
    expect(gesto.soltou(longe, 0, 1)).toBeNull();
  });
});
