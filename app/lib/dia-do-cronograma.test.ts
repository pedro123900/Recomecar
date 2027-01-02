import { describe, expect, test } from "vitest";
import type { MomentoGravado } from "./corrente";
import {
  type Campos,
  type CenaDoDia,
  fotosNosCampos,
  fraseDaDuracao,
  fraseDoEfeito,
  type Linha,
  linhasDoDia,
  linhasLevando,
  turnoDaOrdem,
  resumoDoDia,
  type TurnoDaLista,
} from "./dia-do-cronograma";
import { sorteioEstavel } from "./galeria";
import { atribuirMomento } from "./motor";
import {
  DIA_DOMINGO,
  DIA_PRE,
  DIA_SABADO,
  DIA_SEXTA,
  DIAS,
  doLado,
  domingo,
  DOMINGO,
  momento,
  pebolim,
  PRE,
  retiro,
  SABADO,
  SEXTA,
  sexta,
} from "./retiro-de-teste";

const cena = (outra: Partial<CenaDoDia> = {}): CenaDoDia => ({
  dias: DIAS,
  dia: DIA_SABADO,
  momentos: retiro(),
  aberto: null,
  agora: null,
  ...outra,
});

// Cada linha numa frase curta, para o teste dizer o dia inteiro de uma vez.
const hora = (datetime: string) => datetime.slice(11, 16);
const escrita = (l: Linha) => {
  if (l.tipo === "vago") {
    return `${hora(l.inicio)} (vago até ${hora(l.fim)}, ${l.duracao})`;
  }
  if (l.tipo === "problema") return l.texto;
  const marca = `${l.anda ? ", anda" : ""}${l.corta ? ", corta" : ""}`;
  return `${hora(l.inicio)} ${l.nome}${marca}`;
};
const mudado = (
  id: number,
  mudanca: Partial<MomentoGravado>,
  lista: MomentoGravado[] = retiro(),
): MomentoGravado[] => lista.map((m) => (m.id === id ? { ...m, ...mudanca } : m));
// Os campos do momento aberto: os de agora, com o que a pessoa mudou.
const aberto = (
  id: number,
  digitado: Partial<Campos>,
  lista: MomentoGravado[] = retiro(),
) => {
  const m = lista.find((x) => x.id === id)!;
  const eram = {
    nome: m.nome,
    inicio: hora(m.inicio),
    fim: hora(m.fim),
    musica: m.musica ?? "",
    recebe: String(m.recebe_fotos),
  };
  return { quem: id, campos: { ...eram, ...digitado } };
};
const novo = (inicio: string, fim: string, nome = "", musica = "") => ({
  quem: "novo" as const,
  campos: { nome, inicio, fim, musica, recebe: "1" },
});
const porTurno = (turnos: TurnoDaLista[]) =>
  Object.fromEntries(turnos.map((t) => [t.rotulo, t.linhas.map(escrita)]));
// Quem está do lado: as linhas da fila que o trecho pega e, à direita, cada bloco.
const duplas = (turnos: TurnoDaLista[]) =>
  turnos.flatMap(({ rotulo, linhas, duplas }) =>
    duplas.map(({ de, ate, lado }) => ({
      [rotulo]: linhas.slice(de, ate + 1).map(escrita),
      lado: lado.map((b) => {
        const recuo = [b.comecaDepois && "começa depois", b.terminaAntes && "termina antes"];
        const marcas = [b.anda && "anda", ...recuo].filter(Boolean);
        return [`${hora(b.inicio)} ${b.nome} até ${hora(b.fim)}, ${b.duracao}`, ...marcas].join(", ");
      }),
    })),
  );
const com = (...lado: MomentoGravado[]) => [...retiro(), ...lado];
const das = (inicio: string, fim: string) => doLado(60, "Pebolim", SABADO, inicio, fim);

describe("linhasDoDia: a lista do dia, por turno", () => {
  test("cada momento fica no turno em que começa, na ordem do dia", () => {
    const lista = porTurno(linhasDoDia(cena()));
    expect(Object.keys(lista)).toEqual(["Manhã", "Tarde", "Noite"]);
    expect(lista["Manhã"]).toEqual([
      "08:00 Alongamento",
      "08:30 Gincana",
      "09:15 Corrida de sacos",
      "09:40 Violão na varanda",
      "10:30 Oficina de pipas",
      "11:05 Origami",
      "11:25 Caça ao tesouro",
    ]);
    expect(lista["Noite"].at(0)).toBe("18:35 Karaokê");
    expect(lista["Noite"].at(-1)).toBe("00:00 Chá da madrugada");
  });

  test("o horário vago entra entre os dois momentos, no turno do de antes", () => {
    expect(porTurno(linhasDoDia(cena()))["Tarde"]).toEqual([
      "12:25 Piquenique",
      "13:40 Horta",
      "14:10 Oficina de cartas",
      "15:05 Futebol",
      "15:45 Cabo de guerra",
      "16:05 (vago até 16:30, 25 min)",
      "16:30 Pintura em tecido",
      "17:20 Bingo",
      "17:50 Trilha curta",
    ]);
  });

  test("dois que se cruzam ficam um embaixo do outro, com a frase do site entre eles", () => {
    const momentos = mudado(34, { fim: `${SABADO} 18:00:00` });
    expect(porTurno(linhasDoDia(cena({ momentos })))["Tarde"].slice(-3)).toEqual([
      "17:20 Bingo",
      "Bingo e Trilha curta se cruzam das 17:50 às 18:00.",
      "17:50 Trilha curta",
    ]);
  });

  test("o dia que passa do começo do seguinte diz isso no fim da lista, nas duas abas", () => {
    const momentos = mudado(43, { fim: `${DOMINGO} 08:10:00` });
    const frase =
      "Chá da madrugada termina às 08:10 de 10/05, e Bom dia, o primeiro de 10/05, começa às 08:00.";
    const ultima = (dia: typeof DIA_SABADO) =>
      Object.values(porTurno(linhasDoDia(cena({ momentos, dia })))).at(-1)!.at(-1);
    expect(ultima(DIA_SABADO)).toBe(frase);
    expect(ultima(DIA_DOMINGO)).toBe(frase);
  });

  test("com dois momentos do mesmo nome, o horário vago fica no lugar certo", () => {
    const momentos = mudado(33, { nome: "Horta" });
    expect(porTurno(linhasDoDia(cena({ momentos })))["Tarde"].slice(0, 7)).toEqual([
      "12:25 Piquenique",
      "13:40 Horta",
      "14:10 Oficina de cartas",
      "15:05 Futebol",
      "15:45 Cabo de guerra",
      "16:05 (vago até 16:30, 25 min)",
      "16:30 Horta",
    ]);
  });

  test("cada linha traz a música, se tiver, e a duração", () => {
    const linhas = linhasDoDia(cena()).flatMap((t) => t.linhas);
    const de = (id: number) => linhas.find((l) => l.tipo === "momento" && l.id === id);
    expect(de(24)).toMatchObject({ musica: "Canção da varanda", duracao: "50 min" });
    expect(de(42)).toMatchObject({ musica: null, duracao: "1 h" });
  });

  test("a sexta é toda Noite, e um dia sem momento não tem turno nenhum", () => {
    expect(porTurno(linhasDoDia(cena({ dia: DIA_SEXTA })))).toEqual({
      Noite: ["19:00 Jogo dos nomes", "19:40 Sopa no pátio", "20:30 Boa noite"],
    });
    expect(linhasDoDia(cena({ momentos: sexta() }))).toEqual([]);
  });

  test("a ordem é a do dia, também quando os momentos chegam fora dela", () => {
    const embaralhados = [...retiro()].reverse();
    expect(porTurno(linhasDoDia(cena({ momentos: embaralhados })))).toEqual(
      porTurno(linhasDoDia(cena())),
    );
  });
});

describe("linhasDoDia: o que muda enquanto a pessoa digita", () => {
  test("o fim de Origami 10 min depois: os seguintes andam até o fim do dia, e o horário vago junto", () => {
    const lista = porTurno(linhasDoDia(cena({ aberto: aberto(26, { fim: "11:35" }) })));
    expect(lista["Manhã"].slice(-3)).toEqual([
      "10:30 Oficina de pipas",
      "11:05 Origami",
      "11:35 Caça ao tesouro, anda",
    ]);
    expect(lista["Tarde"]).toEqual([
      "12:35 Piquenique, anda",
      "13:50 Horta, anda",
      "14:20 Oficina de cartas, anda",
      "15:15 Futebol, anda",
      "15:55 Cabo de guerra, anda",
      "16:15 (vago até 16:40, 25 min)",
      "16:40 Pintura em tecido, anda",
      "17:30 Bingo, anda",
      "18:00 Trilha curta, anda",
    ]);
    expect(lista["Noite"].at(-1)).toBe("00:10 Chá da madrugada, anda");
  });

  test("a linha aberta mostra o nome e a música digitados, e em branco volta o nome de antes", () => {
    const linha = (digitado: Partial<Campos>) =>
      linhasDoDia(cena({ aberto: aberto(24, digitado) }))
        .flatMap((t) => t.linhas)
        .find((l) => l.tipo === "momento" && l.id === 24);
    expect(linha({ nome: " Violão grande ", musica: " Outra canção " })).toMatchObject({
      nome: "Violão grande",
      musica: "Outra canção",
    });
    expect(linha({ nome: "  ", musica: "" })).toMatchObject({
      nome: "Violão na varanda",
      musica: null,
    });
  });

  test("quem só termina em outra hora não anda: corta", () => {
    const { "Manhã": manha } = porTurno(
      linhasDoDia(cena({ aberto: aberto(24, { inicio: "09:50" }) })),
    );
    expect(manha.slice(2, 5)).toEqual([
      "09:15 Corrida de sacos, corta",
      "09:50 Violão na varanda",
      "10:30 Oficina de pipas",
    ]);
  });

  test("quem passa das 12:00 continua no turno em que estava até salvar", () => {
    const aoDigitar = linhasDoDia(cena({ aberto: aberto(26, { fim: "12:10" }) }));
    expect(porTurno(aoDigitar)["Manhã"].at(-1)).toBe("12:10 Caça ao tesouro, anda");
    const oAberto = linhasDoDia(cena({ aberto: aberto(27, { inicio: "12:05" }) }));
    expect(porTurno(oAberto)["Manhã"].at(-1)).toBe("12:05 Caça ao tesouro");
  });

  test("o horário vago cresce, encolhe e some com o que está digitado", () => {
    const vago = (inicio: string) =>
      linhasDoDia(cena({ aberto: aberto(33, { inicio }) }))
        .flatMap((t) => t.linhas)
        .filter((l) => l.tipo === "vago")
        .map(escrita);
    expect(vago("16:40")).toEqual(["16:05 (vago até 16:40, 35 min)"]);
    expect(vago("16:15")).toEqual(["16:05 (vago até 16:15, 10 min)"]);
    expect(vago("16:05")).toEqual([]);
  });

  test("com o plano recusado ou uma hora faltando, a lista fica como estava", () => {
    const comoEstava = porTurno(linhasDoDia(cena()));
    // 10:00 é antes do começo de Oficina de pipas, a anterior
    for (const digitado of [{ inicio: "10:00" }, { fim: "" }, { inicio: "" }]) {
      expect(porTurno(linhasDoDia(cena({ aberto: aberto(26, digitado) })))).toEqual(
        comoEstava,
      );
    }
  });
});

describe("linhasDoDia: o momento novo", () => {
  const tarde = (inicio: string, fim: string, nome?: string) =>
    porTurno(linhasDoDia(cena({ aberto: novo(inicio, fim, nome) })))["Tarde"].slice(4, -2);

  test("entra no lugar assim que as duas horas valem, e no meio do horário vago sobram dois", () => {
    expect(tarde("16:10", "16:25")).toEqual([
      "15:45 Cabo de guerra",
      "16:05 (vago até 16:10, 5 min)",
      "16:10 Novo momento",
      "16:25 (vago até 16:30, 5 min)",
      "16:30 Pintura em tecido",
    ]);
  });

  test("no horário de outro, ninguém anda, e quem diz que os dois se cruzam é a janela", () => {
    expect(tarde("15:50", "16:20", "Ciranda")).toEqual([
      "15:45 Cabo de guerra",
      "15:50 Ciranda",
      "16:20 (vago até 16:30, 10 min)",
      "16:30 Pintura em tecido",
    ]);
  });

  test("entre dois que já se cruzavam, a frase dos dois continua a mesma", () => {
    const momentos = mudado(34, { fim: `${SABADO} 18:00:00` });
    const outra = cena({ momentos, aberto: novo("17:30", "17:40", "Ciranda") });
    expect(porTurno(linhasDoDia(outra))["Tarde"].slice(-4)).toEqual([
      "17:20 Bingo",
      "17:30 Ciranda",
      "Bingo e Trilha curta se cruzam das 17:50 às 18:00.",
      "17:50 Trilha curta",
    ]);
  });

  test("com uma hora só, ainda não aparece", () => {
    expect(porTurno(linhasDoDia(cena({ aberto: novo("16:10", "", "Ciranda") })))).toEqual(
      porTurno(linhasDoDia(cena())),
    );
  });

  test("num dia vazio aparece sozinho, no turno em que começa, e a madrugada é Noite", () => {
    const vazio = { dia: DIA_DOMINGO, momentos: sexta() };
    expect(
      porTurno(linhasDoDia(cena({ ...vazio, aberto: novo("09:00", "09:30", "Ciranda") }))),
    ).toEqual({ "Manhã": ["09:00 Ciranda"] });
    const depoisDoCha = linhasDoDia(cena({ aberto: novo("00:45", "01:10", "Ciranda") }));
    expect(porTurno(depoisDoCha)["Noite"].at(-1)).toBe("00:45 Ciranda");
  });
});

describe("linhasDoDia: a marca de agora", () => {
  const deAgora = (agora: string | null, outra: Partial<CenaDoDia> = {}) =>
    linhasDoDia(cena({ agora, ...outra }))
      .flatMap((t) => t.linhas)
      .flatMap((l) => (l.tipo === "momento" && l.agora ? [`${l.nome} até ${hora(l.fim)}`] : []));

  test("fica em quem está acontecendo, do início até antes do fim", () => {
    expect(deAgora(`${SABADO} 14:30:00`)).toEqual(["Oficina de cartas até 15:05"]);
    expect(deAgora(`${SABADO} 15:05:00`)).toEqual(["Futebol até 15:45"]);
    expect(deAgora(`${DOMINGO} 00:30:00`)).toEqual(["Chá da madrugada até 00:45"]);
  });

  test("não aparece no horário vago, nem quando ainda não se sabe a hora", () => {
    expect(deAgora(`${SABADO} 16:10:00`)).toEqual([]);
    expect(deAgora(null)).toEqual([]);
  });
});

describe("linhasLevando: a lista enquanto o cartão está na mão", () => {
  const levando = (
    id: number,
    depoisDe: number | null,
    momentos: MomentoGravado[] = retiro(),
    agora = "",
  ) =>
    linhasLevando(linhasDoDia(cena({ momentos, agora })), momentos, { id, depoisDe });

  test("dado Futebol levado para antes de Horta, então as horas mudam, e a ordem das linhas não", () => {
    // 28 é Piquenique, e Futebol (31) sai de depois de Oficina de cartas
    expect(porTurno(levando(31, 28))["Tarde"]).toEqual([
      "12:25 Piquenique",
      "14:20 Horta, anda",
      "14:50 Oficina de cartas, anda",
      "13:40 Futebol, anda",
      "15:45 Cabo de guerra",
      "16:05 (vago até 16:30, 25 min)",
      "16:30 Pintura em tecido",
      "17:20 Bingo",
      "17:50 Trilha curta",
    ]);
    const linhas = levando(31, 28).flatMap((t) => t.linhas);
    const futebol = linhas.find((l) => l.tipo === "momento" && l.id === 31);
    expect(futebol).toMatchObject({ fim: `${SABADO} 14:20:00`, duracao: "40 min" });
  });

  test("o horário vago no caminho anda junto, do mesmo tamanho, e o de fora fica", () => {
    const vago = (turnos: TurnoDaLista[]) =>
      turnos.flatMap((t) => t.linhas).filter((l) => l.tipo === "vago").map(escrita);
    // o vago fica entre Cabo de guerra (32) e Pintura em tecido (33)
    expect(vago(levando(33, 31))).toEqual(["16:55 (vago até 17:20, 25 min)"]);
    expect(vago(levando(32, 33))).toEqual(["15:45 (vago até 16:10, 25 min)"]);
    // encostado no caminho ou em quem vai na mão, mas fora do caminho
    for (const turnos of [levando(34, 32), levando(31, 32), levando(32, 30), levando(33, 34)]) {
      expect(vago(turnos)).toEqual(["16:05 (vago até 16:30, 25 min)"]);
    }
  });

  test("no lugar de casa, ou com a ordem recusada, a lista é a de antes", () => {
    expect(levando(31, 30)).toEqual(linhasDoDia(cena({ agora: "" })));
    // Ciranda começa às 18:00, dentro de Trilha curta (35), e Bingo (34) iria para as 18:05
    const momentos = [...retiro(), momento(60, "Ciranda", SABADO, "18:00", "18:40")];
    expect(levando(34, 35, momentos)).toEqual(linhasDoDia(cena({ momentos, agora: "" })));
  });

  test("a marca de agora e a frase dos que se cruzam ficam como estavam: a altura da lista não muda", () => {
    // Bingo indo até 18:00, em cima de Trilha curta, com Oficina de cartas acontecendo
    const momentos = mudado(34, { fim: `${SABADO} 18:00:00` });
    const turnos = levando(31, 28, momentos, `${SABADO} 14:30:00`);
    const linhas = turnos.flatMap((t) => t.linhas);
    expect(linhas.filter((l) => l.tipo === "problema").map(escrita)).toEqual([
      "Bingo e Trilha curta se cruzam das 17:50 às 18:00.",
    ]);
    const deAgora = linhas.flatMap((l) => (l.tipo === "momento" && l.agora ? [l] : []));
    expect(deAgora).toMatchObject([{ id: 30, agora: `${SABADO} 15:05:00` }]);
    // também quando quem muda de lugar é um dos dois
    const cruzado = levando(34, 35, momentos).flatMap((t) => t.linhas);
    expect(cruzado.filter((l) => l.tipo === "problema").map(escrita)).toEqual([
      "Bingo e Trilha curta se cruzam das 17:50 às 18:00.",
    ]);
  });
});

describe("turnoDaOrdem: onde a lista abre o lugar", () => {
  const turno = (
    id: number,
    depoisDe: number | null,
    dia = DIA_SABADO,
    momentos: MomentoGravado[] = retiro(),
  ) => turnoDaOrdem(dia, momentos, { id, depoisDe });

  test("é o da hora em que o momento vai começar, e não o de quem está em volta", () => {
    // Futebol antes de Piquenique começa às 12:25; antes de Caça ao tesouro, às 11:25
    expect(turno(31, 27)).toBe("tarde");
    expect(turno(31, 26)).toBe("manha");
    // Caça ao tesouro depois de Piquenique começa às 12:40; Trilha curta depois de Karaokê, às 18:30
    expect(turno(27, 28)).toBe("tarde");
    expect(turno(35, 36)).toBe("noite");
  });

  test("a sexta é toda Noite", () => {
    expect(turno(12, null, DIA_SEXTA)).toBe("noite");
  });

  test("a ordem que não fica de pé não tem hora, nem turno", () => {
    // Bingo iria para as 18:05, e Ciranda, que vem depois, começa às 18:00
    const momentos = [...retiro(), momento(60, "Ciranda", SABADO, "18:00", "18:40")];
    expect(turno(34, 35, DIA_SABADO, momentos)).toBeNull();
    // com o cartão em cima do lugar de casa também não há hora nova
    expect(turno(34, 33)).toBeNull();
  });
});

describe("fraseDoEfeito: o que o pé diz enquanto a pessoa digita", () => {
  test("a frase do que vai mudar", () => {
    expect(fraseDoEfeito(cena({ aberto: aberto(26, { fim: "11:35" }) }))).toBe(
      "Caça ao tesouro vai para 11:35, e os 16 momentos seguintes andam 10 min.",
    );
  });

  test("sem frase: nada aberto, hora faltando, plano recusado e momento novo", () => {
    const sem = [
      null,
      aberto(26, { nome: "Outro nome" }),
      aberto(26, { fim: "" }),
      aberto(26, { inicio: "10:00" }),
      // no horário de Cabo de guerra: quem diz quem anda é a janela
      novo("15:50", "16:40", "Ciranda"),
    ];
    for (const quem of sem) expect(fraseDoEfeito(cena({ aberto: quem }))).toBeNull();
  });
});

describe("fraseDaDuracao: embaixo das horas", () => {
  const duracao = (quem: CenaDoDia["aberto"]) => fraseDaDuracao(cena({ aberto: quem }));

  test("a duração do que está digitado, e nada enquanto falta uma hora", () => {
    expect(duracao(aberto(29, {}))).toBe("Duração: 30 min");
    expect(duracao(aberto(29, { fim: "15:00" }))).toBe("Duração: 1 h 20 min");
    expect(duracao(aberto(29, { fim: "" }))).toBe("");
    expect(duracao(novo("16:10", "16:25"))).toBe("Duração: 15 min");
    expect(duracao(null)).toBe("");
  });

  test("quem começa depois da meia-noite diz a data, também antes de ter duração", () => {
    const madrugada = "Começa em 10/05, depois da meia-noite.";
    expect(duracao(aberto(43, {}))).toBe(`Duração: 45 min. ${madrugada}`);
    expect(duracao(aberto(43, { inicio: "23:50" }))).toBe("Duração: 55 min");
    expect(duracao(novo("00:50", "01:20"))).toBe(`Duração: 30 min. ${madrugada}`);
    expect(duracao(novo("00:50", ""))).toBe(madrugada);
  });
});

describe("resumoDoDia: o que a coluna diz sem nada aberto", () => {
  test("o título, quantos momentos, das quantas às quantas, e o horário vago", () => {
    expect(resumoDoDia(DIA_SABADO, retiro())).toEqual({
      titulo: "Dia 2, 9 de maio",
      pontas: "23 momentos, das 08:00 às 00:45.",
      vagos: "1 horário vago",
      cruzados: null,
    });
  });

  test("o pré-retiro diz o dia da semana, e a hora 01 vai no singular", () => {
    const pre = [
      momento(1, "Arrumação do salão", PRE, "14:00", "15:30"),
      momento(2, "Ensaio do teatro", PRE, "15:30", "+01:10"),
    ];
    expect(resumoDoDia(DIA_PRE, pre)).toMatchObject({
      titulo: "Sábado, 2 de maio",
      pontas: "2 momentos, das 14:00 à 01:10.",
    });
    const segunda = { ...DIA_PRE, data: "2099-05-04" };
    expect(resumoDoDia(segunda, []).titulo).toBe("Segunda, 4 de maio");
  });

  test("vai até o último fim, também quando ele não é o do último momento", () => {
    const luauAteTarde = mudado(42, { fim: `${DOMINGO} 01:10:00` });
    expect(resumoDoDia(DIA_SABADO, luauAteTarde).pontas).toBe(
      "23 momentos, das 08:00 à 01:10.",
    );
  });

  test("um momento só, e o dia sem momento, que só tem o título", () => {
    expect(resumoDoDia(DIA_DOMINGO, domingo().slice(0, 1)).pontas).toBe(
      "1 momento, das 08:00 às 08:20.",
    );
    expect(resumoDoDia(DIA_DOMINGO, sexta())).toEqual({
      titulo: "Dia 3, 10 de maio",
      pontas: null,
      vagos: null,
      cruzados: null,
    });
  });

  test("os que se cruzam: um par são dois momentos, e mais de um conta os pares", () => {
    const umPar = mudado(34, { fim: `${SABADO} 18:00:00` });
    expect(resumoDoDia(DIA_SABADO, umPar).cruzados).toBe("2 momentos se cruzam");
    const tresPares = mudado(
      22,
      { fim: `${SABADO} 09:20:00` },
      mudado(26, { fim: `${SABADO} 11:30:00` }, umPar),
    );
    expect(resumoDoDia(DIA_SABADO, tresPares).cruzados).toBe(
      "3 pares de momentos se cruzam",
    );
    const doisVagos = mudado(30, { fim: `${SABADO} 15:00:00` });
    expect(resumoDoDia(DIA_SABADO, doisVagos)).toMatchObject({
      vagos: "2 horários vagos",
      cruzados: null,
    });
  });
});

describe("linhasDoDia: quem acontece ao lado da fila", () => {
  const naLista = (...lado: MomentoGravado[]) => duplas(linhasDoDia(cena({ momentos: com(...lado) })));

  test("as linhas da fila são as de sempre, e o bloco vai de onde começa até onde termina", () => {
    const turnos = linhasDoDia(cena({ momentos: com(pebolim()) }));
    expect(porTurno(turnos)).toEqual(porTurno(linhasDoDia(cena())));
    expect(duplas(turnos)).toEqual([
      {
        Noite: ["18:35 Karaokê", "19:15 Fantoches"],
        lado: ["18:50 Pebolim até 19:30, 40 min, começa depois, termina antes"],
      },
    ]);
    expect(duplas(linhasDoDia(cena()))).toEqual([]);
  });

  test("começam e terminam juntos, um cabe no outro, e um passa por vários", () => {
    expect(naLista(das("18:35", "19:15"))).toEqual([
      { Noite: ["18:35 Karaokê"], lado: ["18:35 Pebolim até 19:15, 40 min"] },
    ]);
    expect(naLista(das("18:40", "19:00"))).toEqual([
      {
        Noite: ["18:35 Karaokê"],
        lado: ["18:40 Pebolim até 19:00, 20 min, começa depois, termina antes"],
      },
    ]);
    expect(naLista(das("18:35", "20:30"))).toEqual([
      {
        Noite: ["18:35 Karaokê", "19:15 Fantoches", "19:50 Peteca", "20:15 Fogueira"],
        lado: ["18:35 Pebolim até 20:30, 1 h 55 min, termina antes"],
      },
    ]);
  });

  test("dois no mesmo trecho ficam um embaixo do outro, sem recuo, e um longe fica à parte", () => {
    const truco = doLado(61, "Truco", SABADO, "19:20", "20:00");
    const dama = doLado(62, "Dama", SABADO, "20:20", "20:40");
    expect(naLista(pebolim(), truco, dama)).toEqual([
      {
        Noite: ["18:35 Karaokê", "19:15 Fantoches", "19:50 Peteca"],
        lado: ["18:50 Pebolim até 19:30, 40 min", "19:20 Truco até 20:00, 40 min"],
      },
      {
        Noite: ["20:15 Fogueira"],
        lado: ["20:20 Dama até 20:40, 20 min, começa depois, termina antes"],
      },
    ]);
    // o que começa depois, mas termina antes, não encolhe o trecho
    const cabe = doLado(61, "Truco", SABADO, "18:55", "19:05");
    expect(naLista(pebolim(), cabe)[0]).toMatchObject({
      Noite: ["18:35 Karaokê", "19:15 Fantoches"],
    });
  });

  test("ao lado de um horário vago", () => {
    expect(naLista(das("16:05", "16:30"))).toEqual([
      { Tarde: ["16:05 (vago até 16:30, 25 min)"], lado: ["16:05 Pebolim até 16:30, 25 min"] },
    ]);
  });

  test("antes de o dia começar fica ao lado do primeiro, e depois do fim, do último", () => {
    expect(naLista(das("07:30", "08:00"))).toEqual([
      {
        "Manhã": ["08:00 Alongamento"],
        lado: ["07:30 Pebolim até 08:00, 30 min, termina antes"],
      },
    ]);
    // com a frase do dia que passa do começo do seguinte no fim da lista
    const ateTarde = mudado(43, { fim: `${DOMINGO} 08:10:00` }, com(das("+08:15", "+08:30")));
    expect(duplas(linhasDoDia(cena({ momentos: ateTarde })))).toEqual([
      {
        Noite: ["00:00 Chá da madrugada"],
        lado: ["08:15 Pebolim até 08:30, 15 min, começa depois"],
      },
    ]);
  });

  test("quem passa para o turno seguinte fica no do momento em que começa, até o fim da coluna", () => {
    expect(naLista(das("17:20", "19:00"))).toEqual([
      {
        Tarde: ["17:20 Bingo", "17:50 Trilha curta"],
        lado: ["17:20 Pebolim até 19:00, 1 h 40 min"],
      },
    ]);
  });

  test("quem começa na Noite, durante um momento da Tarde, fica na Tarde", () => {
    expect(naLista(das("18:10", "18:30"))).toEqual([
      {
        Tarde: ["17:50 Trilha curta"],
        lado: ["18:10 Pebolim até 18:30, 20 min, começa depois, termina antes"],
      },
    ]);
  });

  test("quem está do lado passa do começo do dia seguinte: a frase é só da fila", () => {
    const momentos = com(das("+07:50", "+08:20"));
    expect(porTurno(linhasDoDia(cena({ momentos })))).toEqual(porTurno(linhasDoDia(cena())));
  });

  test("dois da fila que se cruzam no meio do trecho: a frase fica dentro da dupla", () => {
    const momentos = mudado(36, { fim: `${SABADO} 19:20:00` }, com(pebolim()));
    expect(duplas(linhasDoDia(cena({ momentos })))).toMatchObject([
      {
        Noite: [
          "18:35 Karaokê",
          "Karaokê e Fantoches se cruzam das 19:15 às 19:20.",
          "19:15 Fantoches",
        ],
      },
    ]);
  });

  test("a fila anda: quem está do lado mostra a hora nova, no turno em que estava", () => {
    const momentos = com(pebolim());
    const digitando = cena({ momentos, aberto: aberto(35, { fim: "18:45" }, momentos) });
    expect(duplas(linhasDoDia(digitando))).toEqual([
      {
        Noite: ["18:45 Karaokê, anda", "19:25 Fantoches, anda"],
        lado: ["19:00 Pebolim até 19:40, 40 min, anda, começa depois, termina antes"],
      },
    ]);
    // preso a Caça ao tesouro, que passa das 12:00 enquanto a pessoa digita
    const cedo = com(das("11:30", "11:50"));
    const passou = cena({ momentos: cedo, aberto: aberto(26, { fim: "12:10" }, cedo) });
    expect(duplas(linhasDoDia(passou))).toEqual([
      {
        "Manhã": ["12:10 Caça ao tesouro, anda"],
        lado: ["12:15 Pebolim até 12:35, 20 min, anda, começa depois, termina antes"],
      },
    ]);
  });

  test("a fila anda para depois da hora de quem está do lado: continua preso a quem estava, no mesmo turno", () => {
    const momentos = com(pebolim());
    const digitando = cena({ momentos, aberto: aberto(35, { fim: "18:55" }, momentos) });
    expect(duplas(linhasDoDia(digitando))).toEqual([
      {
        Noite: ["18:55 Karaokê, anda", "19:35 Fantoches, anda"],
        lado: ["19:10 Pebolim até 19:50, 40 min, anda, começa depois, termina antes"],
      },
    ]);
  });

  test("aberto com a hora de outro turno, o bloco só muda de lugar depois de salvar", () => {
    const momentos = com(pebolim());
    const digitado = { inicio: "14:10", fim: "14:50" };
    expect(
      duplas(linhasDoDia(cena({ momentos, aberto: aberto(60, digitado, momentos) }))),
    ).toEqual([
      { Noite: ["18:35 Karaokê"], lado: ["14:10 Pebolim até 14:50, 40 min, termina antes"] },
    ]);
  });

  test("aberto, o bloco mostra o que está digitado, e a fila fica parada", () => {
    const momentos = com(pebolim());
    const digitado = { nome: " Truco ", inicio: "19:20", fim: "19:50" };
    const turnos = linhasDoDia(cena({ momentos, aberto: aberto(60, digitado, momentos) }));
    expect(porTurno(turnos)).toEqual(porTurno(linhasDoDia(cena())));
    expect(duplas(turnos)).toEqual([
      { Noite: ["19:15 Fantoches"], lado: ["19:20 Truco até 19:50, 30 min, começa depois"] },
    ]);
  });

  test("o momento novo no horário de outro não leva ninguém: quem conta isso é a janela", () => {
    const momentos = com(pebolim());
    const digitando = cena({ momentos, aberto: novo("18:00", "18:45", "Truco") });
    expect(duplas(linhasDoDia(digitando))[0].lado).toEqual([
      "18:50 Pebolim até 19:30, 40 min, começa depois, termina antes",
    ]);
  });

  test("um dia só com gente do lado, que duas abas ao mesmo tempo podem deixar: os blocos aparecem", () => {
    const so = [...sexta(), pebolim()];
    expect(duplas(linhasDoDia(cena({ momentos: so })))).toEqual([
      { Noite: [], lado: ["18:50 Pebolim até 19:30, 40 min"] },
    ]);
  });

  test("o bloco diz a quem está preso, que o leva junto na mão", () => {
    const presos = (momentos: MomentoGravado[]) =>
      linhasDoDia(cena({ momentos }))
        .flatMap((t) => t.duplas)
        .flatMap((d) => d.lado.map((b) => b.preso));
    const truco = doLado(61, "Truco", SABADO, "19:20", "20:00");
    expect(presos(com(pebolim(), truco))).toEqual([36, 37]);
    // num horário vago, a quem acabou de terminar
    expect(presos(com(das("16:05", "16:30")))).toEqual([32]);
    expect(presos([...sexta(), pebolim()])).toEqual([null]);
  });

  test("com o cartão na mão, quem vai junto mostra a hora nova, no mesmo trecho", () => {
    const momentos = com(pebolim(), doLado(61, "Truco", SABADO, "08:00", "08:20"));
    const parado = linhasDoDia(cena({ momentos }));
    // Karaokê (36) para antes de Trilha curta (35)
    const levando = linhasLevando(parado, momentos, { id: 36, depoisDe: 34 });
    expect(duplas(levando)).toEqual([
      { "Manhã": ["08:00 Alongamento"], lado: ["08:00 Truco até 08:20, 20 min, termina antes"] },
      {
        Noite: ["17:50 Karaokê, anda", "19:15 Fantoches"],
        lado: ["18:05 Pebolim até 18:45, 40 min, anda, começa depois, termina antes"],
      },
    ]);
  });
});

describe("com alguém do lado", () => {
  test("resumoDoDia: conta como momento, e não como cruzamento", () => {
    expect(resumoDoDia(DIA_SABADO, com(pebolim()))).toEqual({
      titulo: "Dia 2, 9 de maio",
      pontas: "24 momentos, das 08:00 às 00:45.",
      vagos: "1 horário vago",
      cruzados: null,
    });
    // também no começo e no fim do dia, e em cima do horário vago
    const pontas = com(das("07:30", "08:10"), doLado(61, "Truco", SABADO, "+00:30", "+01:10"));
    expect(resumoDoDia(DIA_SABADO, pontas).pontas).toBe("25 momentos, das 07:30 à 01:10.");
    expect(resumoDoDia(DIA_SABADO, com(das("16:05", "16:30"))).vagos).toBe("1 horário vago");
  });

  test("turnoDaOrdem: o de quem foi levado, e nada quando quem iria junto não cabe nas travas", () => {
    expect(turnoDaOrdem(DIA_SABADO, com(pebolim()), { id: 36, depoisDe: 34 })).toBe("tarde");
    // Pebolim, com 13 h, viraria a meia-noite junto com Oficina de pipas (25), 80 min depois
    const paraDepois = { id: 25, depoisDe: 27 };
    expect(turnoDaOrdem(DIA_SABADO, retiro(), paraDepois)).toBe("manha");
    expect(turnoDaOrdem(DIA_SABADO, com(das("10:35", "23:35")), paraDepois)).toBeNull();
  });

  test("fraseDoEfeito: quem anda junto vem no fim", () => {
    const momentos = com(pebolim());
    const digitando = cena({ momentos, aberto: aberto(35, { fim: "18:45" }, momentos) });
    expect(fraseDoEfeito(digitando)).toBe(
      "Karaokê vai para 18:45, e os 7 momentos seguintes andam 10 min. Pebolim vai para 19:00, junto com Karaokê.",
    );
  });

  test("fraseDaDuracao: a data do momento novo sai da fila, como no site", () => {
    // 07:00 fica mais perto das 23:10, em que a fila da sexta termina, do que das 19:00
    const momentos = com(doLado(60, "Pebolim", SEXTA, "08:00", "09:00"));
    const digitando = cena({ dia: DIA_SEXTA, momentos, aberto: novo("07:00", "07:30") });
    expect(fraseDaDuracao(digitando)).toBe(
      "Duração: 30 min. Começa em 09/05, depois da meia-noite.",
    );
  });
});

describe("fotosNosCampos: quem recebe as fotos do horário dividido", () => {
  const nos = (id: number, digitado: Partial<Campos>, ...lado: MomentoGravado[]) => {
    const momentos = com(...lado);
    return fotosNosCampos(cena({ momentos, aberto: aberto(id, digitado, momentos) }));
  };

  test("em quem está do lado, a escolha entre a fila e o próprio momento", () => {
    expect(nos(60, {}, pebolim())).toEqual({
      tipo: "escolha",
      pergunta: "Fotos tiradas entre 18:50 e 19:30",
      fila: "Karaokê e Fantoches",
      lado: "Pebolim",
      frases: [],
    });
  });

  // Karaokê das 18:35 às 19:15. Truco cabe dentro de Pebolim, e no horário dele as fotos são dele
  const TRUCO = (recebe: 0 | 1 = 1) => doLado(61, "Truco", SABADO, "18:55", "19:05", recebe);

  test("dois do lado que se cruzam, os dois recebendo: uma frase por pedaço", () => {
    expect(nos(36, {}, pebolim(1), TRUCO())).toEqual({
      tipo: "frases",
      frases: [
        "As fotos tiradas entre 18:50 e 18:55 vão para Pebolim.",
        "As fotos tiradas entre 18:55 e 19:05 vão para Truco.",
        "As fotos tiradas entre 19:05 e 19:15 vão para Pebolim.",
      ],
    });
    // um só recebe: uma frase, como sempre
    expect(nos(36, {}, pebolim(1), TRUCO(0))).toMatchObject({
      frases: ["As fotos tiradas entre 18:50 e 19:15 vão para Pebolim."],
    });
  });

  test("dois do lado que se cruzam: a outra escolha diz quem recebe de verdade", () => {
    expect(nos(61, {}, pebolim(1), TRUCO())).toMatchObject({ fila: "Pebolim", frases: [] });
    expect(nos(61, {}, pebolim(0), TRUCO())).toMatchObject({ fila: "Karaokê", frases: [] });
  });

  test("o pedaço que vai para outro com qualquer escolha vira frase, e não conta na outra escolha", () => {
    expect(nos(60, {}, pebolim(1), TRUCO())).toMatchObject({
      tipo: "escolha",
      fila: "Karaokê e Fantoches",
      frases: ["As fotos tiradas entre 18:55 e 19:05 vão para Truco."],
    });
    // igual com Pebolim sem receber: a frase é sobre o que a escolha não muda
    expect(nos(60, {}, pebolim(0), TRUCO())).toMatchObject({
      frases: ["As fotos tiradas entre 18:55 e 19:05 vão para Truco."],
    });
  });

  test("se outro leva o horário inteiro, não há o que escolher", () => {
    // os dois no mesmo horário: o motor fica com o de número menor
    const truco = doLado(61, "Truco", SABADO, "18:50", "19:30", 1);
    expect(nos(61, {}, pebolim(1), truco)).toEqual({
      tipo: "frases",
      frases: ["As fotos tiradas entre 18:50 e 19:30 vão para Pebolim."],
    });
  });

  test("dois do lado que se cruzam, e o outro não recebe: a outra escolha é só a fila", () => {
    const truco = doLado(61, "Truco", SABADO, "19:20", "20:00");
    expect(nos(60, {}, pebolim(), truco)).toMatchObject({ fila: "Karaokê e Fantoches" });
    expect(nos(61, {}, pebolim(), truco)).toMatchObject({ fila: "Fantoches e Peteca" });
  });

  test("a pergunta acompanha a hora e o nome digitados", () => {
    expect(nos(60, { nome: "Truco", inicio: "18:30", fim: "19:10" }, pebolim())).toEqual({
      tipo: "escolha",
      pergunta: "Fotos tiradas entre 18:30 e 19:10",
      fila: "Trilha curta e Karaokê",
      lado: "Truco",
      frases: [],
    });
    // hora faltando: vale a que estava
    expect(nos(60, { nome: " ", fim: "" }, pebolim())).toMatchObject({
      pergunta: "Fotos tiradas entre 18:50 e 19:30",
      lado: "Pebolim",
    });
  });

  test("sem cruzar com ninguém, a outra escolha é Geral", () => {
    expect(nos(60, {}, das("16:05", "16:30"))).toEqual({
      tipo: "escolha",
      pergunta: "Fotos tiradas entre 16:05 e 16:30",
      fila: "Geral",
      lado: "Pebolim",
      frases: [],
    });
  });

  test("em quem está na fila, para quem vão as fotos do horário que o outro recebe", () => {
    expect(nos(36, {}, pebolim(1))).toEqual({
      tipo: "frases",
      frases: ["As fotos tiradas entre 18:50 e 19:15 vão para Pebolim."],
    });
    expect(nos(37, {}, pebolim(1))).toMatchObject({
      frases: ["As fotos tiradas entre 19:15 e 19:30 vão para Pebolim."],
    });
    // com a hora que vai ficar
    expect(nos(36, { fim: "19:05" }, pebolim(1))).toMatchObject({
      frases: ["As fotos tiradas entre 18:50 e 19:05 vão para Pebolim."],
    });
    const truco = doLado(61, "Truco", SABADO, "18:40", "18:50", 1);
    expect(nos(36, {}, pebolim(1), truco)).toMatchObject({
      frases: [
        "As fotos tiradas entre 18:40 e 18:50 vão para Truco.",
        "As fotos tiradas entre 18:50 e 19:15 vão para Pebolim.",
      ],
    });
  });

  test("nada: quem não perde fotos, o momento novo e a tela sem nada aberto", () => {
    expect(nos(36, {}, pebolim(0))).toBeNull();
    expect(nos(38, {}, pebolim(1))).toBeNull();
    expect(nos(36, {}, { ...pebolim(1), dia: SEXTA })).toBeNull();
    const momentos = com(pebolim(1));
    expect(fotosNosCampos(cena({ momentos, aberto: novo("18:40", "18:50") }))).toBeNull();
    expect(fotosNosCampos(cena({ momentos }))).toBeNull();
  });

  // Truco leva tudo o que Pebolim divide com a fila: a escolha decide só o que sobra fora dela
  describe("quando outro leva todo o horário dividido com a fila", () => {
    const FILA = momento(1, "Gincana", SABADO, "09:00", "10:00");
    const truco = (inicio = "09:00", fim = "10:00") => doLado(61, "Truco", SABADO, inicio, fim, 1);
    const noDia = (pebolim: MomentoGravado, ...outros: MomentoGravado[]) => {
      const momentos = [FILA, pebolim, ...outros];
      return fotosNosCampos(cena({ momentos, aberto: aberto(60, {}, momentos) }));
    };
    const deTruco = "As fotos tiradas entre 09:00 e 10:00 vão para Truco.";

    test("o que sobra depois da fila: a pergunta é sobre esse pedaço, com Geral ou Pebolim", () => {
      expect(noDia(das("09:00", "11:00"), truco())).toEqual({
        tipo: "escolha",
        pergunta: "Fotos tiradas entre 10:00 e 11:00",
        fila: "Geral",
        lado: "Pebolim",
        frases: [deTruco],
      });
    });

    test("o que sobra antes e depois da fila: a pergunta diz os dois pedaços", () => {
      expect(noDia(das("08:00", "11:00"), truco())).toEqual({
        tipo: "escolha",
        pergunta: "Fotos tiradas entre 08:00 e 09:00 e entre 10:00 e 11:00",
        fila: "Geral",
        lado: "Pebolim",
        frases: [deTruco],
      });
    });

    test("no lugar de Geral, quem recebe o pedaço sem Pebolim", () => {
      const dama = (inicio: string) => doLado(62, "Dama", SABADO, inicio, "14:00", 1);
      expect(noDia(das("09:00", "11:00"), truco(), dama("10:00"))).toMatchObject({
        pergunta: "Fotos tiradas entre 10:00 e 11:00",
        fila: "Dama",
      });
      // Dama só pega uma parte: o resto continua em Geral, e a escolha diz os dois
      expect(noDia(das("08:00", "11:00"), truco(), dama("10:00"))).toMatchObject({
        pergunta: "Fotos tiradas entre 08:00 e 09:00 e entre 10:00 e 11:00",
        fila: "Geral e Dama",
      });
    });

    test("se o resto também é de outros, não há o que escolher, e cada pedaço tem a sua frase", () => {
      const dama = doLado(62, "Dama", SABADO, "10:00", "11:00", 1);
      expect(noDia(das("09:00", "11:00"), truco(), dama)).toEqual({
        tipo: "frases",
        frases: [deTruco, "As fotos tiradas entre 10:00 e 11:00 vão para Dama."],
      });
    });
  });

  // Dias sorteados, minuto a minuto, contra o motor: a fila com horário vago e, às vezes, com dois
  // que se cruzam, e de um a quatro do lado, quase sempre recebendo.
  test("em qualquer dia, a escolha aparece se, e só se, ela muda quem recebe alguma foto", () => {
    const sorteio = sorteioEstavel("fotos-nos-campos");
    const entre = (de: number, ate: number) => de + Math.floor(sorteio() * (ate - de + 1));
    const as = (minuto: number) =>
      `${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`;
    const emMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    // os pedaços que um texto da tela cita, com a janela semiaberta do motor
    const cita = (texto: string, minuto: number) =>
      [...texto.matchAll(/entre (\d\d:\d\d) e (\d\d:\d\d)/g)].some(
        ([, de, ate]) => emMinutos(de) <= minuto && minuto < emMinutos(ate),
      );
    let comEscolha = 0;
    let semEscolha = 0;
    for (let dia = 0; dia < 3000; dia++) {
      const momentos: MomentoGravado[] = [];
      let comeca = 480 + entre(0, 6) * 5;
      for (let i = entre(1, 3); i > 0; i--) {
        const fim = comeca + entre(1, 12) * 5;
        momentos.push(momento(i, `Fila ${i}`, SABADO, as(comeca), as(fim)));
        comeca = Math.max(comeca + 5, fim + [0, 0, 0, 15, -5][entre(0, 4)]);
      }
      for (let i = entre(1, 4); i > 0; i--) {
        const inicio = 465 + entre(0, 16) * 5;
        const recebe = entre(0, 3) === 0 ? 0 : 1;
        momentos.push(
          doLado(10 + i, `Lado ${i}`, SABADO, as(inicio), as(inicio + entre(1, 24) * 5), recebe),
        );
      }
      for (const m of momentos.filter((x) => x.ao_mesmo_tempo === 1)) {
        const nosCampos = fotosNosCampos(cena({ momentos, aberto: aberto(m.id, {}, momentos) }))!;
        const quemSe = (minuto: number, recebe_fotos: 0 | 1) =>
          atribuirMomento(`${SABADO} ${as(minuto)}:00`, mudado(m.id, { recebe_fotos }, momentos));
        const minutos = Array.from(
          { length: emMinutos(hora(m.fim)) - emMinutos(hora(m.inicio)) },
          (_, i) => emMinutos(hora(m.inicio)) + i,
        );
        const decididos = minutos.filter((x) => quemSe(x, 0) !== quemSe(x, 1));
        const caso = JSON.stringify({ momentos, aberto: m.id, nosCampos });
        expect(nosCampos.tipo === "escolha", caso).toBe(decididos.length > 0);
        // a frase nunca fala de um minuto que a escolha decide
        for (const frase of nosCampos.frases) {
          expect(decididos.some((x) => cita(frase, x)), caso).toBe(false);
        }
        if (nosCampos.tipo === "frases") {
          semEscolha++;
          continue;
        }
        comEscolha++;
        // e a pergunta cita só o que ela decide, tirando o pedaço que já tem frase
        const daPergunta = minutos.filter(
          (x) => cita(nosCampos.pergunta, x) && !nosCampos.frases.some((f) => cita(f, x)),
        );
        expect(daPergunta.length, caso).toBeGreaterThan(0);
        expect(daPergunta.every((x) => decididos.includes(x)), caso).toBe(true);
      }
    }
    // o sorteio passou pelos dois lados da regra
    expect(comEscolha).toBeGreaterThan(1000);
    expect(semEscolha).toBeGreaterThan(100);
  }, 60_000);
});
