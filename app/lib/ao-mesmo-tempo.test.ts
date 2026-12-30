import { describe, expect, test } from "vitest";
import { filaDe, horarioDividido, quemVaiJunto, quemViraFila } from "./ao-mesmo-tempo";
import {
  type MomentoGravado,
  ordenarDoDia,
  planejarEdicao,
  planejarExclusao,
  planejarOrdem,
} from "./corrente";
import { doLado, momento, pebolim, retiro, SABADO } from "./retiro-de-teste";

// Dados 100% sintéticos (o 97 inventado): Trilha curta vai das 17:50 às 18:35, Karaokê até as
// 19:15, e Fantoches até as 19:50.
const TRILHA = 35;
const KARAOKE = 36;
// Horta vai das 13:40 às 14:10, e Futebol, das 15:05 às 15:45.
const HORTA = 29;
const FUTEBOL = 31;

const sabado = (...lado: MomentoGravado[]) => ordenarDoDia([...retiro(), ...lado], SABADO);

// O que a edição de um momento da fila muda nela, com o próprio momento na frente.
function editar(doDia: MomentoGravado[], id: number, horaInicio: string, horaFim: string) {
  const plano = planejarEdicao(filaDe(doDia), { id, horaInicio, horaFim });
  if (!plano.ok) throw new Error(plano.erro);
  const { inicio, fim, mudancas } = plano;
  return [{ id, nome: doDia.find((m) => m.id === id)!.nome, inicio, fim }, ...mudancas];
}

describe("quemVaiJunto: quem está do lado anda com o começo do momento a que está preso", () => {
  test("Trilha curta atrasa 10 min: Karaokê anda, e Pebolim anda os mesmos 10", () => {
    const doDia = sabado(pebolim());
    expect(quemVaiJunto(doDia, editar(doDia, TRILHA, "17:50", "18:45"))).toEqual([
      {
        id: 60,
        nome: "Pebolim",
        com: "Karaokê",
        inicio: `${SABADO} 19:00:00`,
        fim: `${SABADO} 19:40:00`,
      },
    ]);
  });

  test("só o fim de Karaokê muda: Pebolim não anda", () => {
    const doDia = sabado(pebolim());
    expect(quemVaiJunto(doDia, editar(doDia, KARAOKE, "18:35", "19:25"))).toEqual([]);
  });

  test("Karaokê sai do cronograma: Pebolim fica na hora em que está", () => {
    const doDia = sabado(pebolim());
    const plano = planejarExclusao(filaDe(doDia), KARAOKE);
    expect(plano.ok && quemVaiJunto(doDia, plano.mudancas)).toEqual([]);
  });

  test("dois presos a momentos diferentes: cada um anda com o seu", () => {
    const truco = doLado(61, "Truco", SABADO, "15:10", "15:30");
    const dama = doLado(62, "Dama", SABADO, "14:00", "14:20");
    const doDia = sabado(pebolim(), truco, dama);
    // Futebol vai para antes de Horta: volta 1 h 25 min, e Horta anda os 40 min dele
    const plano = planejarOrdem(filaDe(doDia), { id: FUTEBOL, depoisDe: HORTA - 1 });
    const junto = plano.ok ? quemVaiJunto(doDia, plano.mudancas) : [];
    expect(junto.map((x) => [x.nome, x.com, x.inicio.slice(11, 16), x.fim.slice(11, 16)])).toEqual([
      ["Dama", "Horta", "14:40", "15:00"],
      ["Truco", "Futebol", "13:45", "14:05"],
    ]);
  });

  test("começa antes do primeiro do dia: está preso ao primeiro", () => {
    const cedo = doLado(61, "Truco", SABADO, "07:50", "08:10");
    const doDia = sabado(cedo);
    const primeiro = doDia.find((m) => m.ao_mesmo_tempo === 0)!;
    expect(quemVaiJunto(doDia, [{ ...primeiro, inicio: `${SABADO} 08:05:00` }])).toEqual([
      { id: 61, nome: "Truco", com: primeiro.nome, inicio: `${SABADO} 07:55:00`, fim: `${SABADO} 08:15:00` },
    ]);
  });

  test("começa na mesma hora que Karaokê: está preso a Karaokê, e não a quem vem antes", () => {
    const junto = doLado(61, "Truco", SABADO, "18:35", "19:00");
    const doDia = sabado(junto);
    const mudou = editar(doDia, KARAOKE, "18:40", "19:15");
    expect(quemVaiJunto(doDia, mudou).map((x) => [x.com, x.inicio])).toEqual([
      ["Karaokê", `${SABADO} 18:40:00`],
    ]);
  });
});

describe("horarioDividido: com quem acontece junto, e de que hora a que hora", () => {
  const dividido = (inicio: string, fim: string, outros: MomentoGravado[] = []) => {
    const fila = ordenarDoDia([...retiro(), ...outros], SABADO);
    const { com, de, ate } = horarioDividido(
      { inicio: `${SABADO} ${inicio}:00`, fim: `${SABADO} ${fim}:00` },
      fila,
    );
    return [com.map((m) => m.nome), de.slice(11, 16), ate.slice(11, 16)];
  };

  test("começa num e termina no seguinte: os dois, e o horário inteiro", () => {
    expect(dividido("18:50", "19:30")).toEqual([["Karaokê", "Fantoches"], "18:50", "19:30"]);
  });

  test("termina na hora em que o seguinte começa: só o primeiro", () => {
    expect(dividido("18:50", "19:15")).toEqual([["Karaokê"], "18:50", "19:15"]);
  });

  test("começa na hora em que o anterior termina: só o segundo", () => {
    expect(dividido("19:15", "19:30")).toEqual([["Fantoches"], "19:15", "19:30"]);
  });

  test("começa antes do primeiro do dia: conta só depois que ele começa", () => {
    expect(dividido("07:30", "08:10")).toEqual([["Alongamento"], "08:00", "08:10"]);
  });

  test("passa do fim de quem cruza, com um horário vago depois: conta só até ali", () => {
    expect(dividido("15:50", "16:20")).toEqual([["Cabo de guerra"], "15:50", "16:05"]);
  });

  test("não cruza com ninguém: o horário é todo do momento", () => {
    expect(dividido("16:05", "16:30")).toEqual([[], "16:05", "16:30"]);
  });

  test("dois da fila se cruzam, e o primeiro termina por último: vale o fim dele", () => {
    // Cabo de guerra vai das 15:45 às 16:05, e Truco cabe dentro
    const truco = momento(61, "Truco", SABADO, "15:50", "15:55");
    expect(dividido("15:50", "16:20", [truco])).toEqual([
      ["Cabo de guerra", "Truco"],
      "15:50",
      "16:05",
    ]);
  });
});

describe("quemViraFila: a fila acabou, e sobrou gente do lado", () => {
  const horta = momento(HORTA, "Horta", SABADO, "10:00", "11:30");
  const truco = doLado(61, "Truco", SABADO, "10:10", "10:40");
  const dama = doLado(62, "Dama", SABADO, "10:30", "11:00");

  test("um só vira fila", () => {
    expect(quemViraFila([horta, truco], HORTA)).toEqual([61]);
  });

  test("ainda sobra alguém na fila: ninguém entra", () => {
    const depois = momento(FUTEBOL, "Futebol", SABADO, "11:30", "12:00");
    expect(quemViraFila([horta, truco, depois], HORTA)).toEqual([]);
  });

  test("quem sai é do lado, e a fila continua: ninguém entra", () => {
    expect(quemViraFila([horta, truco, dama], 61)).toEqual([]);
  });

  test("o segundo cruza com o primeiro, e o terceiro com ninguém da fila: entram o primeiro e o terceiro", () => {
    const pebolim = doLado(63, "Pebolim", SABADO, "10:45", "11:15");
    expect(quemViraFila([horta, truco, dama, pebolim], HORTA)).toEqual([61, 63]);
  });

  test("quem começa na hora em que o outro termina não cruza", () => {
    const pebolim = doLado(63, "Pebolim", SABADO, "10:40", "11:15");
    expect(quemViraFila([horta, truco, pebolim], HORTA)).toEqual([61, 63]);
  });

  test("quem entrou depois também conta: o quarto cruza com o terceiro e fica do lado", () => {
    const pebolim = doLado(63, "Pebolim", SABADO, "10:45", "11:15");
    const ciranda = doLado(64, "Ciranda", SABADO, "11:10", "11:30");
    expect(quemViraFila([horta, truco, dama, pebolim, ciranda], HORTA)).toEqual([61, 63]);
  });
});
