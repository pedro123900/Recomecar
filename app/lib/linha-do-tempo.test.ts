import { describe, expect, test } from "vitest";
import { diasDoRetiro, razaoNaGrade, type ItemGaleria } from "./galeria";
import {
  arranjar,
  COLUNA,
  montarLinhaDoTempo,
  noAltoDaTela,
  paginasNaGrade,
  TELA,
  type DiaDaLinha,
  type MomentoLido,
} from "./linha-do-tempo";

const PRE = "2099-05-02";
const SEXTA = "2099-05-08";
const SABADO = "2099-05-09";
const DOMINGO = "2099-05-10";
const DIAS = diasDoRetiro({
  data_pre: PRE,
  data_dia1: SEXTA,
  data_dia2: SABADO,
  data_dia3: DOMINGO,
});

const deitada = { largura: 6000, altura: 4000 };
const emPe = { largura: 3000, altura: 4000 };

// um momento do dia, das "de" às "ate", com tantas fotos; "+1" é depois da meia-noite
let proximo = 1;
function momento(
  nome: string,
  dia: string,
  [de, ate]: [string, string],
  total: number,
  mais: Partial<MomentoLido> = {},
): MomentoLido {
  const instante = (hora: string) => {
    if (!hora.endsWith("+1")) return `${dia} ${hora}:00`;
    const seguinte = new Date(Date.parse(`${dia}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
    return `${seguinte} ${hora.slice(0, 5)}:00`;
  };
  return {
    id: proximo++,
    nome,
    dia,
    inicio: instante(de),
    fim: instante(ate),
    musica: null,
    ao_mesmo_tempo: 0,
    total,
    fotos: Array.from({ length: Math.min(total, 3) }, () => ({ ...deitada }) as ItemGaleria),
    paginas: {},
    ...mais,
  };
}
const doLado = { ao_mesmo_tempo: 1 } as const;

const montar = (...momentos: MomentoLido[]) => montarLinhaDoTempo(DIAS, momentos);
// cada bloco de um turno, com os nomes de quem está nele
const nomes = (dia: DiaDaLinha) =>
  dia.turnos.map((t) => t.blocos.map((b) => b.map((m) => m.nome).join(" + ")));
const maiores = (dias: DiaDaLinha[]) =>
  dias.flatMap((d) => d.turnos.flatMap((t) => t.blocos.flat())).filter((m) => m.maior).map((m) => m.nome);

describe("montarLinhaDoTempo: os dias e os turnos", () => {
  test("dados o pré-retiro e os três dias, então eles saem em ordem, com o nome e a data de cada um", () => {
    const dias = montar(
      momento("Bolo de fubá", DOMINGO, ["08:00", "09:00"], 1),
      momento("Origami", PRE, ["14:00", "15:00"], 1),
      momento("Horta", SABADO, ["10:00", "11:00"], 1),
      momento("Ciranda", SEXTA, ["19:00", "20:00"], 1),
    );
    expect(dias.map((d) => [d.ordinal, d.nome, d.data])).toEqual([
      ["pre", "Pré-retiro", "Sábado, 2 de maio de 2099"],
      ["dia-1", "Sexta", "8 de maio de 2099"],
      ["dia-2", "Sábado", "9 de maio de 2099"],
      ["dia-3", "Domingo", "10 de maio de 2099"],
    ]);
  });

  test("dado um dia com foto em três turnos, então cada um sai com o nome dele, em ordem", () => {
    const [sabado] = montar(
      momento("Luau", SABADO, ["22:00", "23:00"], 1),
      momento("Horta", SABADO, ["10:00", "11:00"], 1),
      momento("Futebol", SABADO, ["12:00", "13:00"], 1),
    );
    expect(sabado.turnos.map((t) => [t.turno, t.nome])).toEqual([
      ["manha", "Manhã"],
      ["tarde", "Tarde"],
      ["noite", "Noite"],
    ]);
    expect(nomes(sabado)).toEqual([["Horta"], ["Futebol"], ["Luau"]]);
  });

  test("dado um dia com foto num turno só, então o turno sai sem nome", () => {
    const [sabado] = montar(
      momento("Horta", SABADO, ["10:00", "11:00"], 4),
      momento("Futebol", SABADO, ["12:00", "13:00"], 0),
    );
    expect(sabado.turnos.map((t) => [t.turno, t.nome])).toEqual([["manha", null]]);
  });

  test("dado o dia 1, então ele é todo Noite, a qualquer hora", () => {
    const [sexta] = montar(
      momento("Café na rede", SEXTA, ["10:00", "11:00"], 1),
      momento("Ciranda", SEXTA, ["19:00", "20:00"], 1),
    );
    expect(sexta.turnos.map((t) => t.turno)).toEqual(["noite"]);
    expect(nomes(sexta)).toEqual([["Café na rede", "Ciranda"]]);
  });

  test("dado um momento depois da meia-noite, então ele é o último do dia em que o retiro o pôs", () => {
    const [sabado] = montar(
      momento("Chá da madrugada", SABADO, ["00:30+1", "01:00+1"], 1),
      momento("Luau", SABADO, ["22:00", "00:30+1"], 1),
    );
    expect(nomes(sabado)).toEqual([["Luau", "Chá da madrugada"]]);
  });

  test("dado um momento sem foto, então ele não sai; dado um dia sem foto em nenhum, então o dia não sai", () => {
    const dias = montar(
      momento("Ciranda", SEXTA, ["19:00", "20:00"], 1),
      momento("Surpresa", SEXTA, ["20:00", "21:00"], 0),
      momento("Segredo", SABADO, ["10:00", "11:00"], 0),
    );
    expect(dias.map((d) => d.nome)).toEqual(["Sexta"]);
    expect(JSON.stringify(dias)).not.toMatch(/Surpresa|Segredo/);
    expect(montar()).toEqual([]);
  });

  test("dado um momento num dia que saiu das datas do retiro, então ele não sai", () => {
    const semPre = diasDoRetiro({
      data_pre: null,
      data_dia1: SEXTA,
      data_dia2: SABADO,
      data_dia3: DOMINGO,
    });
    const dias = montarLinhaDoTempo(semPre, [
      momento("Ciranda", SEXTA, ["19:00", "20:00"], 1),
      momento("Bingo", PRE, ["20:00", "21:00"], 5),
      momento("Peteca", "2099-05-11", ["10:00", "11:00"], 1),
    ]);
    expect(dias.map((d) => d.nome)).toEqual(["Sexta"]);
    expect(JSON.stringify(dias)).not.toMatch(/Bingo|Peteca/);
  });
});

describe("montarLinhaDoTempo: o que tem mais fotos aparece maior", () => {
  test("dados três momentos num turno, então é maior só o que tem mais fotos, um por turno", () => {
    const dias = montar(
      momento("Horta", SABADO, ["08:00", "09:00"], 12),
      momento("Futebol", SABADO, ["09:00", "10:00"], 40),
      momento("Peteca", SABADO, ["10:00", "11:00"], 39),
      momento("Bingo", SABADO, ["15:00", "16:00"], 4),
    );
    expect(maiores(dias)).toEqual(["Futebol", "Bingo"]);
  });

  test("dado um empate, então é maior o primeiro", () => {
    const dias = montar(
      momento("Horta", SABADO, ["08:00", "09:00"], 3),
      momento("Futebol", SABADO, ["09:00", "10:00"], 9),
      momento("Peteca", SABADO, ["10:00", "11:00"], 9),
    );
    expect(maiores(dias)).toEqual(["Futebol"]);
  });

  test("dado um turno em que ninguém tem três fotos, então nenhum é maior", () => {
    const dias = montar(
      momento("Horta", SABADO, ["08:00", "09:00"], 1),
      momento("Futebol", SABADO, ["09:00", "10:00"], 2),
    );
    expect(maiores(dias)).toEqual([]);
  });

  test("dados dois ao mesmo tempo com mais fotos que todos, então eles não entram na conta", () => {
    const dias = montar(
      momento("Karaokê", SABADO, ["18:00", "19:00"], 90),
      momento("Pebolim", SABADO, ["18:30", "19:30"], 80, doLado),
      momento("Fantoches", SABADO, ["19:00", "20:00"], 5),
    );
    expect(maiores(dias)).toEqual(["Fantoches"]);
  });

  test("dado quem tem três fotos e não é o maior, então as dele vão numa fileira só", () => {
    const [sabado] = montar(
      momento("Horta", SABADO, ["08:00", "09:00"], 40),
      momento("Futebol", SABADO, ["09:00", "10:00"], 39),
    );
    expect(sabado.turnos[0].blocos.flat().map((m) => m.arranjo.forma)).toEqual(["esquerda", "fileira"]);
  });
});

describe("montarLinhaDoTempo: quem acontece ao mesmo tempo", () => {
  test("dado quem está do lado, então ele vai no bloco do momento da fila em que começa, depois dele", () => {
    const [sabado] = montar(
      momento("Dominó", SABADO, ["18:40", "19:20"], 5, doLado),
      momento("Fantoches", SABADO, ["19:00", "20:00"], 5),
      momento("Truco", SABADO, ["19:00", "19:20"], 5, doLado),
      momento("Pebolim", SABADO, ["18:00", "19:30"], 5, doLado),
      momento("Karaokê", SABADO, ["18:00", "19:00"], 5),
    );
    expect(nomes(sabado)).toEqual([["Karaokê + Pebolim + Dominó", "Fantoches + Truco"]]);
  });

  test("dado quem começa à tarde do lado de um da manhã, então ele aparece na manhã, junto dele", () => {
    const [sabado] = montar(
      momento("Horta", SABADO, ["11:30", "12:30"], 5),
      momento("Pebolim", SABADO, ["12:10", "12:40"], 5, doLado),
      momento("Futebol", SABADO, ["12:30", "13:30"], 5),
    );
    expect(sabado.turnos.map((t) => t.turno)).toEqual(["manha", "tarde"]);
    expect(nomes(sabado)).toEqual([["Horta + Pebolim"], ["Futebol"]]);
  });

  test("dadas as mesmas três fotos, então elas se arrumam de um jeito na tela toda e de outro na coluna estreita", () => {
    const fotos = [deitada, emPe, deitada].map((f) => ({ ...f }) as ItemGaleria);
    const horta = momento("Horta", SABADO, ["18:00", "19:00"], 3, { fotos });
    const pebolim = momento("Pebolim", SABADO, ["18:10", "18:40"], 3, { ...doLado, fotos });
    const formas = (dias: DiaDaLinha[]) => dias[0].turnos[0].blocos[0].map((m) => m.arranjo.forma);
    expect(formas(montar(horta))).toEqual(["esquerda"]);
    expect(formas(montar(horta, pebolim))).toEqual(["cima", "cima"]);
  });

  test("dado o da fila sem foto, então quem está do lado aparece sozinho, e o nome do outro não sai", () => {
    const dias = montar(
      momento("Surpresa", SABADO, ["18:00", "19:00"], 0),
      momento("Pebolim", SABADO, ["18:10", "18:30"], 5, doLado),
      momento("Truco", SABADO, ["18:20", "18:40"], 2, doLado),
    );
    expect(nomes(dias[0])).toEqual([["Pebolim", "Truco"]]);
    expect(maiores(dias)).toEqual(["Pebolim"]);
    expect(JSON.stringify(dias)).not.toContain("Surpresa");
  });

  test("dado quem está do lado sem foto, então o da fila aparece sozinho", () => {
    const dias = montar(
      momento("Karaokê", SABADO, ["18:00", "19:00"], 5),
      momento("Surpresa", SABADO, ["18:10", "18:30"], 0, doLado),
    );
    expect(nomes(dias[0])).toEqual([["Karaokê"]]);
    expect(maiores(dias)).toEqual(["Karaokê"]);
  });

  test("dado quem está do lado e não começa durante nenhum da fila, então ele aparece sozinho, no turno dele", () => {
    const [sabado] = montar(
      momento("Origami", SABADO, ["07:00", "07:30"], 5, doLado), // antes do primeiro
      momento("Horta", SABADO, ["08:00", "09:00"], 5),
      momento("Truco", SABADO, ["09:30", "10:00"], 5, doLado), // num horário vago
      momento("Futebol", SABADO, ["10:00", "11:00"], 5),
      momento("Dominó", SABADO, ["11:00", "13:00"], 5, doLado), // depois do último
      momento("Pebolim", SABADO, ["15:00", "16:00"], 5, doLado),
    );
    expect(nomes(sabado)).toEqual([["Origami", "Horta", "Truco", "Futebol", "Dominó"], ["Pebolim"]]);
  });
});

describe("arranjar: as fotos de um momento no celular", () => {
  const foto = {
    d32: [6000, 4000],
    d43: [4000, 3000],
    p34: [3000, 4000],
    p23: [4000, 6000],
    w169: [16, 9],
    story: [1080, 1920],
    panorama: [8000, 2000],
  };
  const fotos = (nomesDelas: string) =>
    nomesDelas.split(" ").map((n) => {
      const [largura, altura] = foto[n as keyof typeof foto];
      return { largura, altura };
    });

  test("dadas uma ou duas fotos, então elas ficam na altura delas; sem ser o maior, as três vão numa fileira", () => {
    expect(arranjar(fotos("d32"), TELA, 0)).toEqual({ forma: "poucas" });
    expect(arranjar(fotos("d32 p23"), COLUNA, 0)).toEqual({ forma: "poucas" });
    expect(arranjar(fotos("d32 d43 p34"), null, 0)).toEqual({ forma: "fileira" });
  });

  // as do quadro do desenho
  test.each([
    ["w169 w169 d43", "direita", "calc((100% - 4px) * 0.40000 - 2.133px)"],
    ["w169 d32 d43", "direita", "calc((100% - 4px) * 0.37895 - 2.021px)"],
    ["d43 d32 w169", "esquerda", "calc((100% - 4px) * 0.37895 - 2.021px)"],
    ["p34 d43 d32", "direita", "calc((100% - 4px) * 0.24242 - 1.455px)"],
    ["p34 p23 p34", "fileira", undefined],
    ["p23 p34 p34", "fileira", undefined],
    // e as que ficam no limite: com 203px pedidos em vez de 205, ou com 211, a forma já é outra
    ["p34 w169 w169", "esquerda", "calc((100% - 4px) * 0.54237 - 1.627px)"],
    ["p34 d32 w169", "direita", "calc((100% - 4px) * 0.21951 - 1.561px)"],
    ["p23 d43 w169", "direita", "calc((100% - 4px) * 0.20000 - 1.422px)"],
  ])("dadas %s no momento com mais fotos, então a forma é %s", (quais, forma, menores) => {
    expect(arranjar(fotos(quais), TELA, 0)).toEqual(menores ? { forma, menores } : { forma });
    expect(arranjar(fotos(quais), TELA, 1).forma).toBe(forma);
  });

  test("dadas a primeira e a terceira quase iguais, então o lado da grande alterna pela posição no dia", () => {
    const lado = (posicao: number) => arranjar(fotos("d32 p34 d43"), TELA, posicao);
    expect([0, 1, 2, 3].map((p) => lado(p).forma)).toEqual(["esquerda", "direita", "esquerda", "direita"]);
    expect(lado(0).menores).toBe("calc((100% - 4px) * 0.24242 - 1.455px)");
    expect(lado(1).menores).toBe("calc((100% - 4px) * 0.27273 - 1.455px)");
  });

  test.each([
    ["d32 p23 d43", "cima"],
    ["p23 d32 d32", "esquerda"],
    ["d43 p34 p23", "direita"],
    // no limite: com 188px pedidos em vez de 190, ou com 196, a forma já é outra
    ["w169 p34 p34", "cima"],
    ["w169 p23 p34", "direita"],
  ])("dadas %s ao mesmo tempo que outro, então a forma é %s, na coluna estreita", (quais, forma) => {
    expect(arranjar(fotos(quais), COLUNA, 0).forma).toBe(forma);
  });

  test("dadas a foto de story e a panorâmica, que a grade apara, então a conta usa a proporção com que elas aparecem", () => {
    expect(arranjar(fotos("story d32 d32"), TELA, 0)).toEqual(arranjar(fotos("p23 d32 d32"), TELA, 0));
    expect(arranjar(fotos("d43 d32 panorama"), TELA, 0)).toEqual(arranjar(fotos("d43 d32 w169"), TELA, 0));
  });

  test("dada a grande de lado, então em qualquer largura de celular ela tem a altura das duas menores juntas", () => {
    const tipos = ["d32", "d43", "p34", "p23", "w169"];
    let vistas = 0;
    for (const a of tipos) for (const b of tipos) for (const c of tipos) for (const posicao of [0, 1]) {
      const tres = fotos(`${a} ${b} ${c}`);
      const { forma, menores } = arranjar(tres, TELA, posicao);
      if (!menores) continue;
      const [parte, tira] = menores.match(/[\d.]+(?= -|px\)$)/g)!.map(Number);
      const razoes = tres.map((f) => razaoNaGrade(f.largura, f.altura));
      const [grande, x, y] = forma === "esquerda" ? razoes : [razoes[2], razoes[0], razoes[1]];
      for (const largura of [320, 390, 767]) {
        const coluna = (largura - 4) * parte - tira;
        expect((largura - 4 - coluna) / grande).toBeCloseTo(coluna / x + 4 + coluna / y, 1);
      }
      vistas++;
    }
    expect(vistas).toBeGreaterThan(100);
  });

  test("dado um retiro, então dois ao mesmo tempo contam como um só na ordem do dia", () => {
    const tres = [deitada, emPe, deitada].map((f) => ({ ...f }) as ItemGaleria);
    const doSabado = (...antes: MomentoLido[]) =>
      montar(...antes, momento("Mímica", SABADO, ["21:00", "22:00"], 50, { fotos: tres }))[0]
        .turnos.at(-1)!
        .blocos.at(-1)![0].arranjo.forma;
    const horta = momento("Horta", SABADO, ["10:00", "11:00"], 1);
    const karaoke = momento("Karaokê", SABADO, ["18:00", "19:00"], 1);
    const pebolim = momento("Pebolim", SABADO, ["18:30", "19:30"], 1, doLado);
    expect(doSabado()).toBe("esquerda");
    expect(doSabado(horta)).toBe("direita");
    expect(doSabado(horta, karaoke)).toBe("esquerda");
    expect(doSabado(horta, karaoke, pebolim)).toBe("esquerda");
  });
});

describe("paginasNaGrade: a página da grade em que está cada foto que aparece aqui", () => {
  test("dada a foto 121 do momento, então o endereço dela leva a segunda página; na 120, não leva nenhuma", () => {
    const ids = Array.from({ length: 241 }, (_, i) => 1001 + i);
    const asDasPosicoes = (...posicoes: number[]) => posicoes.map((n) => ({ id: ids[n - 1] }));
    expect(paginasNaGrade(ids, asDasPosicoes(1, 120, 121))).toEqual({ 1121: "2" });
    expect(paginasNaGrade(ids, asDasPosicoes(240, 241))).toEqual({ 1240: "2", 1241: "3" });
  });
});

describe("noAltoDaTela: a aba ligada e a cor dela", () => {
  // as faixas da página, uma embaixo da outra, e o céu no fim, com a rolagem dada; as abas vão até 52
  const faixas = (rolagem: number) => [
    { dia: "dia-1", turno: "noite", topo: 200 - rolagem },
    { dia: "dia-2", turno: "manha", topo: 1200 - rolagem },
    { dia: "dia-2", turno: "tarde", topo: 2200 - rolagem },
    { dia: "dia-3", turno: "manha", topo: 4200 - rolagem },
    { dia: "dia-3", turno: "tarde", topo: 4500 - rolagem },
  ];
  const em = (rolagem: number, noFim = false) =>
    noAltoDaTela(faixas(rolagem), { peDasAbas: 52, topoDoCeu: 5200 - rolagem, noFim });

  test("dada a página no alto, então vale a primeira faixa, mesmo com as abas ainda acima dela", () => {
    expect(em(0)).toEqual({ dia: "dia-1", turno: "noite" });
  });

  test("dada a rolagem, então vale a última faixa que chegou embaixo das abas", () => {
    expect(em(1100)).toEqual({ dia: "dia-1", turno: "noite" });
    expect(em(1148)).toEqual({ dia: "dia-2", turno: "manha" });
    expect(em(2147)).toEqual({ dia: "dia-2", turno: "tarde" }); // falta 1px: a rolagem para em fração
    expect(em(2146)).toEqual({ dia: "dia-2", turno: "manha" });
  });

  test("dado o fim da página, então fica ligada a do último dia, com a cor da faixa que está embaixo dela", () => {
    expect(em(3900, true)).toEqual({ dia: "dia-3", turno: "tarde" }); // a tarde do dia 2
    expect(em(4300, true)).toEqual({ dia: "dia-3", turno: "manha" });
  });

  test("dado o céu embaixo das abas, como em janela baixa, então a aba não tem a cor de turno nenhum", () => {
    expect(em(5146, true)).toEqual({ dia: "dia-3", turno: "tarde" }); // ainda se vê a última faixa
    expect(em(5147, true)).toEqual({ dia: "dia-3", turno: null });
    expect(em(5147)).toEqual({ dia: "dia-3", turno: null }); // antes do fim da página também
  });
});
