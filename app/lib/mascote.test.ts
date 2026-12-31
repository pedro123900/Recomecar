import { describe, expect, it } from "vitest";
import {
  alvoDoMascote,
  avancar,
  estadoInicial,
  mascoteVisivel,
  poseParada,
  VELOCIDADE_BASE,
  type EstadoDoMascote,
} from "./mascote";

describe("alvoDoMascote", () => {
  it("fração 0 põe o mascote no começo da barra", () => {
    expect(alvoDoMascote(0, 576)).toBe(0);
  });

  it("fração 0,5 põe o pé da frente no meio da barra", () => {
    expect(alvoDoMascote(0.5, 576)).toBe(288 - 66);
  });

  it("fração 1 para na ponta, sem passar da barra", () => {
    expect(alvoDoMascote(1, 576)).toBe(576 - 96);
  });

  it("barra mais estreita que o mascote deixa o alvo em 0", () => {
    expect(alvoDoMascote(0, 60)).toBe(0);
    expect(alvoDoMascote(0.5, 60)).toBe(0);
    expect(alvoDoMascote(1, 60)).toBe(0);
  });
});

// --- apoio dos testes --------------------------------------------------
//
// O relógio perfeito: pula exatamente para o fim de cada quadro, para os
// tempos saírem cheios. O relógio miúdo anda de tique em tique, para os casos
// em que o que importa é o que NÃO aconteceu entre dois quadros.

type Entrada = Parameters<typeof avancar>[1];

function relogioPerfeito(
  inicial: EstadoDoMascote,
  entradaDe: (t: number) => Omit<Entrada, "agora">,
  quantos: number,
) {
  let e = inicial;
  const saida: {
    ms: number;
    tira: string;
    quadro: number;
    fase: string;
    x: number;
  }[] = [];
  for (let i = 0; i < quantos; i++) {
    if (e.duracao === null) break;
    const ms = e.duracao;
    const t = e.desde + ms;
    e = avancar(e, { agora: t, ...entradaDe(t) });
    saida.push({ ms, tira: e.tira, quadro: e.quadro, fase: e.fase, x: e.x });
  }
  return { estado: e, saida };
}

function relogioMiudo(
  inicial: EstadoDoMascote,
  entradaDe: (t: number) => Omit<Entrada, "agora">,
  duracao: number,
  tique = 10,
) {
  let e = inicial;
  const fases = new Set<string>([e.fase]);
  for (let t = inicial.desde + tique; t <= inicial.desde + duracao; t += tique) {
    e = avancar(e, { agora: t, ...entradaDe(t) });
    fases.add(e.fase);
  }
  return { estado: e, fases };
}

// A barra destes testes está parada: o limite físico dela nunca aperta,
// porque o mascote nunca passa do alvo. Quem mede o limite é o teste da
// barra que encolhe, que o manda explicitamente.
const parado = (alvo: number) => () => ({
  alvo,
  limite: alvo,
  terminou: false,
  temFalha: false,
});

describe("caminhada e parada", () => {
  it("alvo a menos de um ciclo de distância deixa ele na espera, no primeiro item", () => {
    const { estado, fases } = relogioMiudo(estadoInicial(0), parado(14), 3000);
    expect(fases.has("andando")).toBe(false);
    expect(estado.x).toBe(0);
    expect(estado.tira).toBe("espera");
  });

  it("alvo um ciclo à frente faz ele andar: quadros 1 a 5 em ciclo, 110 ms, 3 px", () => {
    const inicio = avancar(estadoInicial(0), {
      agora: 1,
      alvo: 15,
      limite: 15,
      terminou: false,
      temFalha: false,
    });
    expect(inicio.fase).toBe("andando");
    expect(inicio.tira).toBe("caminhada");
    expect(inicio.quadro).toBe(1);

    const { saida } = relogioPerfeito(inicio, parado(15), 5);
    expect(saida.map((q) => q.ms)).toEqual([110, 110, 110, 110, 110]);
    expect(saida.map((q) => q.quadro)).toEqual([2, 3, 4, 5, 1]);
    saida.forEach((q, i) => expect(q.x).toBeCloseTo(3 * (i + 1), 6));
    // o quinto quadro fecha o ciclo e o alvo chega junto: ele para
    expect(saida.slice(0, 4).map((q) => q.tira)).toEqual([
      "caminhada",
      "caminhada",
      "caminhada",
      "caminhada",
    ]);
    expect(saida[4].tira).toBe("espera");
  });

  it("ao chegar no alvo ele para e volta para a espera", () => {
    // 2 s depois da parada a espera já andou: que ela recomeça do primeiro
    // item é o teste "cada parada recomeça a espera do primeiro item".
    const { estado } = relogioMiudo(estadoInicial(0), parado(15), 2000);
    expect(estado.x).toBeCloseTo(15, 6);
    expect(estado.fase).toBe("esperando");
    expect(estado.tira).toBe("espera");
  });

  it("alvo de mais de um ciclo faz o quadro voltar ao 1 sem sair da caminhada", () => {
    const inicio = avancar(estadoInicial(0), {
      agora: 1,
      alvo: 30,
      limite: 30,
      terminou: false,
      temFalha: false,
    });
    const { saida } = relogioPerfeito(inicio, parado(30), 9);
    // dois ciclos: depois do quadro 5 vem o 1 de novo, ainda na caminhada
    expect(saida.map((q) => q.quadro)).toEqual([2, 3, 4, 5, 1, 2, 3, 4, 5]);
    saida.forEach((q) => expect(q.tira).toBe("caminhada"));
  });

  it("distância intermediária encurta a cadência mantendo o passo de 3 px", () => {
    const inicio = avancar(estadoInicial(0), {
      agora: 1,
      alvo: 50,
      limite: 50,
      terminou: false,
      temFalha: false,
    });
    const { saida } = relogioPerfeito(inicio, parado(50), 5);
    // 50 px em 1 s dá 0,05 px/ms: 3 px a cada 60 ms, entre os 110 do passo
    // base e o piso de 45
    expect(saida.map((q) => q.ms)).toEqual([60, 60, 60, 60, 60]);
    saida.forEach((q, i) => expect(q.x).toBeCloseTo(3 * (i + 1), 6));
  });

  it("barra que anda 1 px por segundo nunca o faz andar no lugar", () => {
    const dezSegundos = (t: number) => ({
      alvo: t / 1000,
      limite: 480,
      terminou: false,
      temFalha: false,
    });
    const { estado, fases } = relogioMiudo(estadoInicial(0), dezSegundos, 10_000);
    expect(fases.has("andando")).toBe(false);
    expect(estado.x).toBe(0);
  });

  it("salto de 160 px é alcançado em cerca de 1 s, correndo, sem pular de uma vez", () => {
    const inicio = avancar(estadoInicial(0), {
      agora: 1,
      alvo: 160,
      limite: 160,
      terminou: false,
      temFalha: false,
    });
    const { saida, estado } = relogioPerfeito(inicio, parado(160), 40);
    const correndo = saida.filter((q) => q.fase === "andando");
    correndo.forEach((q) => expect(q.ms).toBe(45));

    const chegada = saida.findIndex((q) => q.x >= 160);
    expect(chegada).toBeGreaterThan(0);
    const tempo = saida.slice(0, chegada + 1).reduce((soma, q) => soma + q.ms, 0);
    expect(tempo).toBeGreaterThanOrEqual(950);
    expect(tempo).toBeLessThanOrEqual(1100);

    const passos = saida
      .slice(0, chegada + 1)
      .map((q, i) => q.x - (i === 0 ? 0 : saida[i - 1].x));
    expect(Math.max(...passos)).toBeCloseTo(7.2, 6);
    expect(estado.x).toBeCloseTo(160, 6);
  });

  it("correndo com o alvo parado, a velocidade não diminui no meio da corrida", () => {
    let e = estadoInicial(0);
    const vistas: number[] = [];
    for (let i = 0; i < 25; i++) {
      if (e.duracao === null) break;
      e = avancar(e, { agora: e.desde + e.duracao, alvo: 160, limite: 160, terminou: false, temFalha: false });
      if (e.fase === "andando") vistas.push(e.velocidade);
    }
    vistas.forEach((v, i) => {
      if (i > 0) expect(v).toBeGreaterThanOrEqual(vistas[i - 1]);
    });
  });

  it("depois de correr e parar, a caminhada seguinte volta ao passo base", () => {
    let e = estadoInicial(0);
    for (let i = 0; i < 40 && e.duracao !== null; i++) {
      e = avancar(e, { agora: e.desde + e.duracao, alvo: 160, limite: 160, terminou: false, temFalha: false });
    }
    expect(e.fase).toBe("esperando");
    expect(e.velocidade).toBeCloseTo(VELOCIDADE_BASE, 9);
    const depois = avancar(e, { agora: e.desde + 1, alvo: 175, limite: 175, terminou: false, temFalha: false });
    expect(depois.fase).toBe("andando");
    expect(depois.duracao).toBe(110);
  });
});

const noFim = (alvo: number, temFalha: boolean) => () => ({
  alvo,
  limite: alvo,
  terminou: true,
  temFalha,
});

describe("espera", () => {
  it("a sequência sai na ordem e nos tempos da arte", () => {
    const { saida } = relogioPerfeito(estadoInicial(0), parado(0), 10);
    expect(saida.map((q) => q.ms)).toEqual([
      1000, 500, 900, 120, 700, 500, 600, 1100, 700, 500,
    ]);
    expect(saida.map((q) => q.quadro)).toEqual([2, 1, 3, 1, 2, 1, 4, 1, 2, 1]);
    saida.forEach((q) => expect(q.tira).toBe("espera"));
  });

  it("terminada a sequência, ela recomeça do primeiro item", () => {
    const { estado } = relogioPerfeito(estadoInicial(0), parado(0), 10);
    expect(estado.item).toBe(0);
    expect(estado.quadro).toBe(1);
    expect(estado.duracao).toBe(1000);
  });

  it("a espera é interrompida na hora quando o alvo abre um ciclo", () => {
    const comecou = avancar(estadoInicial(0), {
      agora: 300,
      alvo: 15,
      limite: 15,
      terminou: false,
      temFalha: false,
    });
    expect(comecou.fase).toBe("andando");
    expect(comecou.desde).toBe(300);
    expect(comecou.quadro).toBe(1);
  });

  it("cada parada recomeça a espera do primeiro item, e não de onde ficou", () => {
    // para, anda um ciclo, para de novo
    let e = estadoInicial(0);
    const { estado: primeira } = relogioPerfeito(e, parado(0), 3);
    expect(primeira.item).toBe(3);

    e = avancar(primeira, {
      agora: primeira.desde + 1,
      alvo: primeira.x + 15,
      limite: primeira.x + 15,
      terminou: false,
      temFalha: false,
    });
    const alvoFixo = e.x + 15;
    // o instante da parada: o ciclo tem 5 quadros de 3 px, e o alvo chega no 5º
    const { estado: segunda } = relogioPerfeito(e, parado(alvoFixo), 5);
    expect(segunda.fase).toBe("esperando");
    expect(segunda.item).toBe(0);
    expect(segunda.quadro).toBe(1);
    expect(segunda.duracao).toBe(1000);
  });
});

describe("fim do lote", () => {
  it("ele anda até a ponta antes de começar a sequência do fim", () => {
    const inicio = avancar(estadoInicial(0), {
      agora: 1,
      alvo: 480,
      limite: 480,
      terminou: true,
      temFalha: false,
    });
    expect(inicio.fase).toBe("andando");

    const { saida } = relogioPerfeito(inicio, noFim(480, false), 40);
    const primeiro = saida.findIndex((q) => q.fase === "fim");
    expect(primeiro).toBeGreaterThan(0);
    expect(saida[primeiro].x).toBeCloseTo(480, 6);
    saida.slice(0, primeiro).forEach((q) => expect(q.tira).toBe("caminhada"));
  });

  it("no fim ele anda mesmo faltando menos de um ciclo para a ponta", () => {
    // durante o envio, menos de 15 px de distância não o tira do lugar; no fim
    // do lote ele anda qualquer distância, para virar na ponta da barra
    const inicio = avancar(
      { ...estadoInicial(0), x: 470 },
      { agora: 1, alvo: 480, limite: 480, terminou: true, temFalha: false },
    );
    expect(inicio.fase).toBe("andando");

    const { saida } = relogioPerfeito(inicio, noFim(480, false), 10);
    const primeiro = saida.findIndex((q) => q.fase === "fim");
    expect(primeiro).toBeGreaterThan(0);
    expect(saida[primeiro].x).toBe(480);
    saida.slice(0, primeiro).forEach((q) => expect(q.tira).toBe("caminhada"));
  });

  it("tudo enviado percorre virar, auréola e joinha, e para no joinha 3", () => {
    const comecou = avancar(
      { ...estadoInicial(0), x: 480 },
      { agora: 1, alvo: 480, limite: 480, terminou: true, temFalha: false },
    );
    expect(comecou.fase).toBe("fim");
    expect(comecou.tira).toBe("espera");
    expect(comecou.quadro).toBe(1);
    expect(comecou.duracao).toBe(160);

    const { saida, estado } = relogioPerfeito(comecou, noFim(480, false), 12);
    expect(saida.map((q) => `${q.tira} ${q.quadro}`)).toEqual([
      "virar 1",
      "virar 2",
      "aureola 1",
      "aureola 2",
      "aureola 3",
      "joinha 1",
      "joinha 2",
      "joinha 3",
    ]);
    expect(saida.map((q) => q.ms)).toEqual([160, 90, 700, 70, 90, 1000, 80, 90]);
    expect(estado.duracao).toBeNull();
  });

  it("no joinha 3 ele fica, mesmo com o relógio correndo", () => {
    const comecou = avancar(
      { ...estadoInicial(0), x: 480 },
      { agora: 1, alvo: 480, limite: 480, terminou: true, temFalha: false },
    );
    const { estado } = relogioPerfeito(comecou, noFim(480, false), 12);
    const depois = avancar(estado, {
      agora: estado.desde + 10_000,
      alvo: 480,
      limite: 480,
      terminou: true,
      temFalha: false,
    });
    expect(depois.tira).toBe("joinha");
    expect(depois.quadro).toBe(3);
  });

  it("na pose do fim, barra que muda de largura leva ele junto para a ponta", () => {
    const comecou = avancar(
      { ...estadoInicial(0), x: 480 },
      { agora: 1, alvo: 480, limite: 480, terminou: true, temFalha: false },
    );
    const { estado } = relogioPerfeito(comecou, noFim(480, false), 12);
    expect(estado.x).toBe(480);

    // janela alargada: 90vw deixa de cortar os 36rem do modal
    const maior = avancar(estado, {
      agora: estado.desde + 50,
      alvo: 600,
      limite: 600,
      terminou: true,
      temFalha: false,
    });
    expect(maior.x).toBe(600);
    expect(maior.tira).toBe("joinha");
    expect(maior.quadro).toBe(3);

    // e janela estreitada o traz de volta
    const menor = avancar(maior, {
      agora: estado.desde + 100,
      alvo: 300,
      limite: 300,
      terminou: true,
      temFalha: false,
    });
    expect(menor.x).toBe(300);
    expect(menor.quadro).toBe(3);
  });

  it("envio parado pela pessoa depois de a barra voltar: ele vira de frente onde está", () => {
    const parou = { alvo: 66, limite: 480, terminou: true, temFalha: true };
    const comecou = avancar({ ...estadoInicial(0), x: 251 }, { agora: 1, ...parou });
    const { estado, saida } = relogioPerfeito(comecou, () => parou, 12);
    expect(estado).toMatchObject({ tira: "virar", quadro: 2, x: 251 });
    expect(saida.every((q) => q.x === 251)).toBe(true);
    // a janela que estreita continua mandando nele
    const estreita = avancar(estado, { agora: estado.desde + 50, ...parou, limite: 200 });
    expect(estreita.x).toBe(200);
  });

  it("com falha ele só vira de frente, sem auréola e sem joinha", () => {
    const comecou = avancar(
      { ...estadoInicial(0), x: 480 },
      { agora: 1, alvo: 480, limite: 480, terminou: true, temFalha: true },
    );
    const { saida, estado } = relogioPerfeito(comecou, noFim(480, true), 12);
    expect(saida.map((q) => `${q.tira} ${q.quadro}`)).toEqual([
      "virar 1",
      "virar 2",
    ]);
    expect(saida.map((q) => q.ms)).toEqual([160, 90]);
    expect(estado.duracao).toBeNull();

    const depois = avancar(estado, {
      agora: estado.desde + 10_000,
      alvo: 480,
      limite: 480,
      terminou: true,
      temFalha: true,
    });
    expect(depois.tira).toBe("virar");
    expect(depois.quadro).toBe(2);
  });
});

describe("bordas", () => {
  it("relógio que saltou um minuto não roda a animação toda de uma vez", () => {
    const depois = avancar(estadoInicial(0), {
      agora: 60_000,
      alvo: 0,
      limite: 0,
      terminou: false,
      temFalha: false,
    });
    expect(depois.desde).toBe(60_000);
    // e continua respondendo ao relógio seguinte
    const seguinte = avancar(depois, {
      agora: 60_000 + (depois.duracao ?? 0),
      alvo: 0,
      limite: 0,
      terminou: false,
      temFalha: false,
    });
    expect(seguinte.desde).toBe(60_000 + (depois.duracao ?? 0));
  });

  it("barra que encolhe prende a posição ao novo limite", () => {
    const depois = avancar(
      { ...estadoInicial(0), x: 400 },
      { agora: 1, alvo: 104, limite: 104, terminou: false, temFalha: false },
    );
    expect(depois.x).toBe(104);
  });

  it("alvo que recua sem a barra encolher deixa ele parado onde está", () => {
    // o envio de um arquivo que recomeça depois de renovar a URL assinada faz
    // a fração daquele arquivo voltar a zero: a barra recua sem mudar de
    // tamanho. Andar para trás não existe (não há arte dele virado para a
    // esquerda), então ele espera a barra alcançá-lo.
    const depois = avancar(
      { ...estadoInicial(0), x: 300 },
      { agora: 1, alvo: 100, limite: 480, terminou: false, temFalha: false },
    );
    expect(depois.x).toBe(300);
    expect(depois.fase).toBe("esperando");
  });

  it("relógio que saltou durante a caminhada não o manda de uma vez para a ponta", () => {
    // thread principal travada (conversão de HEIC, derivadas de vídeo) ou aba
    // em segundo plano: o rAF não roda e volta com o relógio adiantado.
    const andando = avancar(estadoInicial(0), {
      agora: 1,
      alvo: 480,
      limite: 480,
      terminou: false,
      temFalha: false,
    });
    expect(andando.fase).toBe("andando");

    const depois = avancar(andando, {
      agora: 1101,
      alvo: 480,
      limite: 480,
      terminou: false,
      temFalha: false,
    });
    expect(depois.fase).toBe("andando");
    expect(depois.x).toBeLessThan(100);
    // reancorado no agora: o tempo perdido não vira quadro nenhum
    expect(depois.desde).toBe(1101);
  });

  it("abaixo de 768 px de tela não há mascote", () => {
    expect(mascoteVisivel(767)).toBe(false);
    expect(mascoteVisivel(768)).toBe(true);
    expect(mascoteVisivel(1280)).toBe(true);
  });

  it("em movimento reduzido a pose parada é o último quadro da sequência", () => {
    expect(poseParada(false)).toEqual({ tira: "joinha", quadro: 3 });
    expect(poseParada(true)).toEqual({ tira: "virar", quadro: 2 });
  });
});
