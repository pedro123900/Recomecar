import { describe, expect, test } from "vitest";
import {
  andarMola,
  clareia,
  type Coluna,
  impulso,
  type Lugar,
  lugarMaisPerto,
  type Mao,
  mapear,
  type Mola,
  moverMao,
  ondeAbre,
  quantoAnda,
  rapidezDoPouso,
  rapidezNaBorda,
} from "./arrastar";
import type { Turno } from "./turnos";

const QUADRO = 1 / 60;

describe("a mola", () => {
  const andar = (mola: Mola, alvo: number, rapidez: number, quadros: number): number[] => {
    const passou = [mola.x];
    let ela = mola;
    for (let i = 0; i < quadros; i++) {
      ela = andarMola(ela, alvo, QUADRO, rapidez);
      passou.push(ela.x);
    }
    return passou;
  };

  test("sai na hora, freia no fim, e nunca passa do ponto", () => {
    const xs = andar({ x: 46, v: 0 }, 0, 24, 40);
    xs.slice(1).forEach((x, i) => expect(x).toBeLessThan(xs[i]));
    expect(xs.every((x) => x >= 0)).toBe(true);
    // em 0,3 segundo já chegou
    expect(xs[18]).toBeLessThan(1);
  });

  test("a linha que abre o lugar anda menos de 7px por quadro", () => {
    const xs = andar({ x: 46, v: 0 }, 0, 24, 40);
    const passos = xs.slice(1).map((x, i) => xs[i] - x);
    expect(Math.max(...passos)).toBeLessThan(7);
    expect(Math.max(...passos)).toBeGreaterThan(6);
  });

  test("o caminho é o mesmo num aparelho de 60 quadros por segundo e num de 120", () => {
    const mola = { x: 46, v: -300 };
    const metade = andarMola(mola, 10, QUADRO / 2, 24);
    const duasVezes = andarMola(metade, 10, QUADRO / 2, 24);
    const umaVez = andarMola(mola, 10, QUADRO, 24);
    expect(duasVezes.x).toBeCloseTo(umaVez.x, 9);
    expect(duasVezes.v).toBeCloseTo(umaVez.v, 9);
  });

  test("o cartão solto em movimento ainda vai um pouco para onde a mão ia, e volta", () => {
    const xs = andar({ x: 40, v: 500 }, 0, 18, 60);
    expect(xs[1]).toBeGreaterThan(40);
    expect(xs.at(-1)).toBeCloseTo(0, 1);
  });
});

const CABO = 32;
const PINTURA = 33;
const BINGO = 34;
const TRILHA = 35;
const KARAOKE = 36;
const FANTOCHES = 37;
const VAGO = null;

// Os turnos como a tela os mede: a primeira linha começa a 100px do alto do turno, e cada
// uma tem 46px, ou a altura que vier junto.
type Medida = number | null | [number | null, number];
const turno = (nome: Turno, n: number, ...linhas: Medida[]): Coluna => {
  let y = 100;
  const medidas = linhas.map((linha) => {
    const [id, altura] = Array.isArray(linha) ? linha : [linha, 46];
    y += altura;
    return { id, altura, y: y - altura };
  });
  return { turno: nome, x: n * 350, y: 0, largura: 350, altura: 700, linhas: medidas };
};
const LADO_A_LADO = [
  turno("tarde", 0, CABO, [VAGO, 50], PINTURA, BINGO, TRILHA),
  turno("noite", 1, KARAOKE, FANTOCHES),
];

describe("os lugares da lista", () => {
  const lugares = (colunas: Coluna[], id: number) =>
    mapear(colunas, id).lugares.map((l) => [l.coluna, l.depoisDe, l.meio]);

  test("há um lugar antes e um depois de cada momento, e o do cartão é onde ele estava", () => {
    // Cabo de guerra 100, horário vago 146, Pintura 196, Bingo 242 e Trilha curta 288
    expect(lugares(LADO_A_LADO, BINGO).filter(([coluna]) => coluna === 0)).toEqual([
      [0, null, 123],
      [0, CABO, 219],
      [0, PINTURA, 265],
      [0, TRILHA, 311],
    ]);
  });

  test("nas outras colunas, também depois do último", () => {
    expect(lugares(LADO_A_LADO, BINGO).filter(([coluna]) => coluna === 1)).toEqual([
      [1, TRILHA, 123],
      [1, KARAOKE, 169],
      [1, FANTOCHES, 215],
    ]);
    // o fim da Tarde é o mesmo lugar na ordem que o começo da Noite
    expect(lugares(LADO_A_LADO, FANTOCHES)).toContainEqual([0, TRILHA, 357]);
    // o primeiro da Tarde na mão, e a Noite tem os mesmos três lugares
    expect(lugares(LADO_A_LADO, CABO).filter(([coluna]) => coluna === 1)).toEqual([
      [1, TRILHA, 123],
      [1, KARAOKE, 169],
      [1, FANTOCHES, 215],
    ]);
  });

  test("com o último de um turno na mão, o seguinte começa depois do penúltimo", () => {
    expect(lugares(LADO_A_LADO, TRILHA)).toContainEqual([1, BINGO, 123]);
    expect(lugares(LADO_A_LADO, TRILHA)).not.toContainEqual([1, TRILHA, 123]);
  });

  test("descendo, o cartão fica no pé de quem vai subir, seja qual for a altura", () => {
    const comMusica = [turno("tarde", 0, CABO, [PINTURA, 90], BINGO)];
    // Pintura em tecido vai de 146 a 236
    expect(lugares(comMusica, CABO)).toEqual([
      [0, null, 123],
      [0, PINTURA, 213],
      [0, BINGO, 259],
    ]);
  });

  test("num turno embaixo do outro, os de baixo sobem quando o cartão sai do de cima", () => {
    const [tarde, noite] = LADO_A_LADO;
    const linhas = noite.linhas.map((l) => ({ ...l, y: l.y + 700 }));
    const empilhadas = [tarde, { ...noite, x: tarde.x, y: 700, linhas }];
    // Karaokê está em 800, e sobe para 754
    expect(lugares(empilhadas, BINGO).filter(([coluna]) => coluna === 1)).toEqual([
      [1, TRILHA, 777],
      [1, KARAOKE, 823],
      [1, FANTOCHES, 869],
    ]);
    // de baixo para cima, ninguém fecha em cima do lugar
    expect(lugares(empilhadas, FANTOCHES)).toContainEqual([0, TRILHA, 357]);
    expect(lugares(empilhadas, FANTOCHES)).toContainEqual([1, KARAOKE, 869]);
  });
});

describe("o lugar em que o cartão cai", () => {
  // Bingo saiu do lugar com o meio em 265, na Tarde, que vai de 0 a 350 na largura
  const mapa = mapear(LADO_A_LADO, BINGO);
  const cai = (y: number, atual: Lugar | null = null, x = 175) =>
    lugarMaisPerto(mapa, { x, y }, atual);
  const emCasa = cai(265);

  test("é o mais perto da altura do meio do cartão", () => {
    expect(emCasa.depoisDe).toBe(PINTURA);
    expect(cai(290).depoisDe).toBe(TRILHA);
    expect(cai(900).depoisDe).toBe(TRILHA);
    expect(cai(240).depoisDe).toBe(CABO);
    expect(cai(-50).depoisDe).toBeNull();
  });

  test("a divisa tem 6px de folga: quem já abriu o lugar não fica indo e voltando", () => {
    // entre Bingo em casa (265) e depois de Trilha curta (311), a divisa é 288
    const depois = cai(300);
    expect(cai(290, emCasa)).toBe(emCasa);
    expect(cai(292, emCasa)).toBe(depois);
    expect(cai(286, depois)).toBe(depois);
    expect(cai(284, depois)).toBe(emCasa);
  });

  test("com os turnos lado a lado, vale a coluna em que está o meio do cartão", () => {
    expect(cai(265, null, 340)).toMatchObject({ coluna: 0, depoisDe: PINTURA });
    expect(cai(265, null, 360)).toMatchObject({ coluna: 1, depoisDe: FANTOCHES });
    expect(cai(110, emCasa, 360)).toMatchObject({ coluna: 1, depoisDe: TRILHA });
    // fora da lista, a coluna mais perto
    expect(cai(265, null, -200)).toMatchObject({ coluna: 0, depoisDe: PINTURA });
    expect(cai(265, null, 2000)).toMatchObject({ coluna: 1, depoisDe: FANTOCHES });
  });

  test("com a Noite embaixo, na largura toda, vale também a altura", () => {
    // é o arranjo de 1024 a 1199px: Tarde e Noite aqui fazem de Manhã e Tarde
    const [tarde, noite] = LADO_A_LADO;
    const embaixo = { ...turno("noite", 0, 50, 51), y: 700, largura: 700 };
    const linhas = embaixo.linhas.map((l) => ({ ...l, y: l.y + 700 }));
    const mapa = mapear([tarde, noite, { ...embaixo, linhas }], BINGO);
    const cai = (x: number, y: number) => lugarMaisPerto(mapa, { x, y }, null);
    expect(cai(500, 690)).toMatchObject({ coluna: 1, depoisDe: FANTOCHES });
    expect(cai(500, 710)).toMatchObject({ coluna: 2, depoisDe: FANTOCHES });
    expect(cai(100, 900)).toMatchObject({ coluna: 2, depoisDe: 51 });
  });

  test("num turno embaixo do outro, só a altura conta", () => {
    const [tarde, noite] = LADO_A_LADO;
    const linhas = noite.linhas.map((l) => ({ ...l, y: l.y + 700 }));
    const mapa = mapear([tarde, { ...noite, x: 0, y: 700, linhas }], BINGO);
    const cai = (y: number) => lugarMaisPerto(mapa, { x: 175, y }, null);
    // o fim da Tarde (311) e o começo da Noite (777) são o mesmo lugar na ordem
    expect(cai(500)).toMatchObject({ coluna: 0, depoisDe: TRILHA });
    expect(cai(600)).toMatchObject({ coluna: 1, depoisDe: TRILHA });
    expect(cai(805)).toMatchObject({ coluna: 1, depoisDe: KARAOKE });
  });
});

describe("onde a lista abre", () => {
  const abre = (id: number, depoisDe: number | null, nome: Turno, colunas = LADO_A_LADO) =>
    ondeAbre(mapear(colunas, id), depoisDe, nome);

  test("subindo, antes do primeiro que vai descer; o horário vago fica em cima", () => {
    expect(abre(BINGO, null, "tarde")).toEqual({ coluna: 0, linha: 0 });
    // 0 Cabo de guerra, 1 horário vago, 2 Pintura em tecido
    expect(abre(BINGO, CABO, "tarde")).toEqual({ coluna: 0, linha: 2 });
  });

  test("descendo, depois do último que vai subir; o horário vago fica embaixo", () => {
    expect(abre(PINTURA, BINGO, "tarde")).toEqual({ coluna: 0, linha: 4 });
    expect(abre(PINTURA, TRILHA, "tarde")).toEqual({ coluna: 0, linha: 5 });
    const outra = [turno("tarde", 0, PINTURA, CABO, VAGO, BINGO)];
    expect(abre(PINTURA, CABO, "tarde", outra)).toEqual({ coluna: 0, linha: 2 });
  });

  test("no lugar de onde saiu, não abre outro", () => {
    expect(abre(BINGO, PINTURA, "tarde")).toBeNull();
    expect(abre(CABO, null, "tarde")).toBeNull();
  });

  test("é no turno da hora nova, seja qual for a coluna em que o cartão está", () => {
    // Karaokê para antes de Trilha curta começa às 17:50; para depois de Bingo, também
    expect(abre(KARAOKE, BINGO, "tarde")).toEqual({ coluna: 0, linha: 4 });
    // Trilha curta para depois de Karaokê começa às 18:30
    expect(abre(TRILHA, KARAOKE, "noite")).toEqual({ coluna: 1, linha: 1 });
    // quem sobe para o fim da Tarde mas começa na Noite abre no alto dela, e o contrário
    expect(abre(FANTOCHES, TRILHA, "noite")).toEqual({ coluna: 1, linha: 0 });
    expect(abre(FANTOCHES, TRILHA, "tarde")).toEqual({ coluna: 0, linha: 5 });
    expect(abre(BINGO, KARAOKE, "tarde")).toEqual({ coluna: 0, linha: 5 });
    expect(abre(CABO, BINGO, "noite")).toEqual({ coluna: 1, linha: 0 });
  });

  test("num turno que a tela ainda não mostra, abre junto de quem está naquele lugar", () => {
    expect(abre(BINGO, CABO, "manha")).toEqual({ coluna: 0, linha: 2 });
    expect(abre(BINGO, KARAOKE, "manha")).toEqual({ coluna: 1, linha: 1 });
    // sem hora nova: a ordem pedida não fica de pé
    expect(ondeAbre(mapear(LADO_A_LADO, BINGO), CABO, null)).toEqual({ coluna: 0, linha: 2 });
  });

  test("a hora nova pode deixar o cartão no lugar em que ele já está na coluna", () => {
    // o último da Tarde passa o primeiro da Noite, e ainda começa na Tarde
    expect(abre(TRILHA, KARAOKE, "tarde")).toBeNull();
    // e o primeiro da Noite passa o último da Tarde, e ainda começa na Noite
    expect(abre(KARAOKE, BINGO, "noite")).toBeNull();
  });
});

describe("quanto cada linha anda", () => {
  const casa = null;

  test("em casa, ninguém anda", () => {
    const mapa = mapear(LADO_A_LADO, PINTURA);
    expect(quantoAnda(mapa, [{ vao: casa, peso: 1 }])).toEqual([
      { turno: 0, linhas: [0, 0, 0, 0, 0] },
      { turno: 0, linhas: [0, 0] },
    ]);
  });

  test("quem estava embaixo do cartão sobe, e quem está depois do lugar novo desce", () => {
    // Pintura em tecido, a linha 2, vai para depois de Bingo, e só Bingo sobe
    const mapa = mapear(LADO_A_LADO, PINTURA);
    const vaos = [{ vao: casa, peso: 0 }, { vao: { coluna: 0, linha: 4 }, peso: 1 }];
    expect(quantoAnda(mapa, vaos)[0].linhas).toEqual([0, 0, 0, -46, 0]);
    // no meio do caminho, metade
    const meio = [{ vao: casa, peso: 0.5 }, { vao: { coluna: 0, linha: 4 }, peso: 0.5 }];
    expect(quantoAnda(mapa, meio)[0].linhas).toEqual([0, 0, 0, -23, 0]);
  });

  test("com os turnos lado a lado, um não mexe com o outro", () => {
    const mapa = mapear(LADO_A_LADO, BINGO);
    const vaos = [{ vao: casa, peso: 0 }, { vao: { coluna: 1, linha: 0 }, peso: 1 }];
    expect(quantoAnda(mapa, vaos)).toEqual([
      { turno: 0, linhas: [0, 0, 0, 0, -46] },
      { turno: 0, linhas: [46, 46] },
    ]);
  });

  test("num turno embaixo do outro, o que encolhe ou cresce leva os de baixo junto", () => {
    const [tarde, noite] = LADO_A_LADO;
    const linhas = noite.linhas.map((l) => ({ ...l, y: l.y + 700 }));
    const mapa = mapear([tarde, { ...noite, x: 0, y: 700, linhas }], BINGO);
    const vaos = [{ vao: casa, peso: 0 }, { vao: { coluna: 1, linha: 1 }, peso: 1 }];
    expect(quantoAnda(mapa, vaos)).toEqual([
      { turno: 0, linhas: [0, 0, 0, 0, -46] },
      { turno: -46, linhas: [-46, 0] },
    ]);
    // de baixo para cima, o de baixo desce
    const subindo = mapear([tarde, { ...noite, x: 0, y: 700, linhas }], KARAOKE);
    const alto = [{ vao: casa, peso: 0 }, { vao: { coluna: 0, linha: 4 }, peso: 1 }];
    expect(quantoAnda(subindo, alto)).toEqual([
      { turno: 0, linhas: [0, 0, 0, 0, 46] },
      { turno: 46, linhas: [46, 0] },
    ]);
  });
});

describe("a página na borda", () => {
  test("a 64px do alto ou do pé ela rola sozinha, mais depressa quanto mais perto", () => {
    const VISIVEL = 700;
    const rola = (y: number) => rapidezNaBorda(y, VISIVEL);
    expect([64, 350, 636].map(rola)).toEqual([0, 0, 0]);
    // para cima é negativo
    expect([32, 0, -80].map(rola)).toEqual([-225, -900, -900]);
    expect([668, 700, 900].map(rola)).toEqual([225, 900, 900]);
  });
});

describe("o cartão solto", () => {
  test("pousa mais devagar quando vai longe", () => {
    expect(rapidezDoPouso(0)).toBe(22);
    expect(rapidezDoPouso(240)).toBe(18);
    expect([480, 2000].map(rapidezDoPouso)).toEqual([14, 14]);
  });

  test("sai com a velocidade da mão, alisada e até 500px por segundo", () => {
    const parada: Mao = { x: { x: 10, v: 0 }, y: { x: 100, v: 0 }, quando: 1000 };
    // 1px em 10 milésimos, para a direita, e 4 para cima
    const andou = moverMao(parada, 11, 96, 1010);
    expect(andou.x.x).toBe(11);
    expect(andou.y.x).toBe(96);
    expect(impulso(andou, 1010).x).toBeCloseTo(40);
    expect(impulso(andou, 1010).y).toBeCloseTo(-160);
    // no mesmo passo, a velocidade chega na da mão
    const outra = moverMao(andou, 12, 92, 1020);
    expect(impulso(outra, 1020).x).toBeCloseTo(64);
    expect(impulso(moverMao(outra, 92, -900, 1030), 1030)).toEqual({ x: 500, y: -500 });
  });

  test("com a mão parada antes de soltar, não sai com velocidade nenhuma", () => {
    const parada: Mao = { x: { x: 10, v: 0 }, y: { x: 100, v: 0 }, quando: 1000 };
    const andou = moverMao(parada, 11, 96, 1010);
    expect(impulso(andou, 1069).y).toBeCloseTo(-160);
    expect(impulso(andou, 1070)).toEqual({ x: 0, y: 0 });
  });

  test("dois avisos da mão no mesmo instante não viram uma velocidade sem fim", () => {
    const parada: Mao = { x: { x: 10, v: 0 }, y: { x: 100, v: 0 }, quando: 1000 };
    expect(impulso(moverMao(parada, 11, 100, 1000), 1000).x).toBeCloseTo(100);
  });
});

describe("o azul da hora nova", () => {
  const solta = (era: string, azul: boolean, ficou: string) =>
    clareia({ hora: era, azul }, ficou);

  test("a hora que mudou clareia devagar, tenha ficado azul na mão ou não", () => {
    // solto: a lista já mostrava 14:20 em azul
    expect(solta("14:20", true, "14:20")).toBe("devagar");
    // nas setas, no Desfazer e na recusa, a hora troca sem passar pelo azul
    expect(solta("13:40", false, "14:20")).toBe("devagar");
  });

  test("a que só estava azul por causa do cartão, e voltou ao que era, clareia logo", () => {
    expect(solta("14:20", true, "13:40")).toBe("logo");
  });

  test("a que não mudou nem estava azul fica como está", () => {
    expect(solta("13:40", false, "13:40")).toBeNull();
  });
});
