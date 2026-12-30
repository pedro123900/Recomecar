import { describe, expect, test } from "vitest";
import { aoAbrir, horaDoAparelho, quantoRolar } from "./agora-no-cronograma";
import {
  DIA_DOMINGO,
  DIA_PRE,
  DIA_SABADO,
  DIA_SEXTA,
  DIAS,
  domingo,
  DOMINGO,
  momento,
  retiro,
  sabado,
  SABADO,
  SEXTA,
} from "./retiro-de-teste";

describe("horaDoAparelho", () => {
  test("é a hora de parede de quem abriu, no formato do banco", () => {
    expect(horaDoAparelho(new Date(2099, 4, 9, 7, 5, 3))).toBe("2099-05-09 07:05:03");
    expect(horaDoAparelho(new Date(2099, 10, 30, 23, 59, 59))).toBe("2099-11-30 23:59:59");
  });
});

describe("o dia em que a tela abre", () => {
  const abre = (agora: string, pedido: string | null = null, momentos = retiro()) =>
    aoAbrir(pedido, DIAS, momentos, agora);

  test("durante o retiro, abre no dia de hoje, rolada até o momento de agora", () => {
    expect(abre(`${SABADO} 14:30:00`)).toEqual({ dia: DIA_SABADO, rolarAte: 30 });
    expect(abre(`${SEXTA} 19:00:00`)).toEqual({ dia: DIA_SEXTA, rolarAte: 11 });
  });

  test("às 00:30 de domingo, com um momento do sábado acontecendo, abre no sábado", () => {
    expect(abre(`${DOMINGO} 00:30:00`)).toEqual({ dia: DIA_SABADO, rolarAte: 43 });
  });

  test("se nada está acontecendo, abre no dia de hoje, sem rolar", () => {
    // o fim de Cabo de guerra, onde começa o horário vago; depois do último do sábado; e
    // antes do primeiro da sexta
    expect(abre(`${SABADO} 16:05:00`)).toEqual({ dia: DIA_SABADO, rolarAte: null });
    expect(abre(`${DOMINGO} 02:00:00`)).toEqual({ dia: DIA_DOMINGO, rolarAte: null });
    expect(abre(`${SEXTA} 09:00:00`)).toEqual({ dia: DIA_SEXTA, rolarAte: null });
  });

  test("fora do retiro, abre no primeiro dia", () => {
    expect(abre("2099-03-01 10:00:00")).toEqual({ dia: DIA_PRE, rolarAte: null });
    // a semana entre o pré-retiro e a sexta
    expect(abre("2099-05-05 14:30:00")).toEqual({ dia: DIA_PRE, rolarAte: null });
  });

  test("dado o dia no endereço, vale o endereço, e a página não rola", () => {
    expect(abre(`${SABADO} 14:30:00`, SEXTA)).toEqual({ dia: DIA_SEXTA, rolarAte: null });
    expect(abre(`${SABADO} 14:30:00`, SABADO)).toEqual({ dia: DIA_SABADO, rolarAte: null });
  });

  test("dada no endereço uma data que não é do retiro, então vale o dia padrão", () => {
    expect(abre(`${SABADO} 14:30:00`, "2099-05-20")).toEqual({
      dia: DIA_SABADO,
      rolarAte: 30,
    });
    expect(abre("2099-03-01 10:00:00", "sabado").dia).toBe(DIA_PRE);
  });

  test("o momento de um dia que saiu do retiro não conta", () => {
    const comOutro = [momento(9, "Seresta", "2099-05-01", "10:00", "11:00"), ...retiro()];
    expect(abre("2099-05-01 10:30:00", null, comOutro)).toEqual({
      dia: DIA_PRE,
      rolarAte: null,
    });
  });

  test("dado um momento de um dia que saiu do retiro, que começou antes, então vale o do retiro", () => {
    // 00:30 de segunda, que já foi dia do retiro, e o domingo ainda não acabou
    const queSaiu = momento(9, "Ciranda", "2099-05-11", "00:10", "01:00");
    const doDomingo = momento(56, "Seresta", DOMINGO, "+00:20", "+01:00");
    expect(abre("2099-05-11 00:30:00", null, [...retiro(), queSaiu, doDomingo])).toEqual({
      dia: DIA_DOMINGO,
      rolarAte: 56,
    });
  });

  test("com um do sábado e um do domingo acontecendo, vale o de hoje", () => {
    const ateDeManha = [
      ...sabado(),
      momento(44, "Seresta", SABADO, "+00:45", "+08:15"),
      ...domingo(),
    ];
    expect(abre(`${DOMINGO} 08:10:00`, null, ateDeManha)).toEqual({
      dia: DIA_DOMINGO,
      rolarAte: 51,
    });
    expect(abre(`${DOMINGO} 07:00:00`, null, ateDeManha)).toEqual({
      dia: DIA_SABADO,
      rolarAte: 44,
    });
  });
});

describe("quanto a página rola", () => {
  const PC = { altura: 768, pe: 0 };
  const CEL = { altura: 844, pe: 244 };
  const linha = (topo: number, altura = 46) => ({ topo, base: topo + altura });

  test("a linha aberta no celular fica a 14px do alto, e a de agora, 100px mais embaixo", () => {
    expect(quantoRolar(linha(500), CEL, "alto")).toBe(486);
    expect(quantoRolar(linha(-90), CEL, "alto")).toBe(-104);
    expect(quantoRolar(linha(500), PC, "agora")).toBe(386);
  });

  test("a linha à vista não faz a página rolar", () => {
    expect(quantoRolar(linha(0), PC, "se-precisar")).toBe(0);
    expect(quantoRolar(linha(722), PC, "se-precisar")).toBe(0);
    expect(quantoRolar(linha(554), CEL, "se-precisar")).toBe(0);
  });

  test("a que está fora da vista vai para um terço da altura que sobra em cima da barra", () => {
    // 768 / 3 = 256 e (844 - 244) / 3 = 200
    expect(quantoRolar(linha(723), PC, "se-precisar")).toBe(467);
    expect(quantoRolar(linha(-1), PC, "se-precisar")).toBe(-257);
    expect(quantoRolar(linha(555), CEL, "se-precisar")).toBe(355);
  });

  test("o link do resumo leva a linha para um terço da altura, também quando ela já está à vista", () => {
    expect(quantoRolar(linha(600), PC, "link")).toBe(344);
    expect(quantoRolar(linha(600), CEL, "link")).toBe(400);
  });
});
