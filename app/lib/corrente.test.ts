import { describe, expect, test } from "vitest";
import {
  avisosEntreDias,
  type Desfazer,
  ehHora,
  erroDeJanela,
  formatarDuracao,
  type MomentoCorrente,
  type MomentoGravado,
  lerDesfazer,
  linhaFotosAMao,
  ordenarDoDia,
  planejarDesfazer,
  registrarDesfazer,
  type RetratoMomento,
  assinaturaDaExclusao,
  assinaturaDaInsercao,
  assinaturaDaOrdem,
  decidirExclusao,
  decidirInsercao,
  ERRO_CONFIRMACAO_VELHA,
  duracaoDaEdicao,
  planejarEdicao,
  planejarExclusao,
  planejarInsercao,
  planejarOrdem,
  type Ordem,
  previaDaEdicao,
  textoDoEfeito,
  previaDoNovo,
  resolverFim,
  resolverInicioEditado,
  resolverInicioNovo,
  textoAvisoDaAcao,
  textoAvisoDoDia,
  textoAvisoEntreDias,
  textoAvisoSalvar,
  textoExclusao,
  textoModalChoque,
} from "./corrente";
import { calcularAvisos } from "./cronograma";
import { filaDe, type NaFila, quemVaiJunto } from "./ao-mesmo-tempo";
import { doLado, DOMINGO, pebolim, PRE, retiro, SABADO, SEXTA } from "./retiro-de-teste";

// Dados 100% sintéticos (datas 2099, nomes fictícios): nenhum conteúdo real de
// cronograma entra em arquivo versionado (CLAUDE.md, "Restrições permanentes").

describe("formatarDuracao", () => {
  test("menos de uma hora sai só em minutos", () => {
    expect(formatarDuracao(50)).toBe("50 min");
  });

  test("hora cheia sai sem minutos", () => {
    expect(formatarDuracao(60)).toBe("1 h");
  });

  test("hora quebrada sai com horas e minutos", () => {
    expect(formatarDuracao(95)).toBe("1 h 35 min");
  });
});

describe("resolverInicioNovo: a data da hora digitada num momento novo", () => {
  // dia lógico 2099-01-01 que vai das 19:00 à 01:30 do dia seguinte
  const noite = [
    { inicio: "2099-01-01 19:00:00", fim: "2099-01-01 23:00:00" },
    { inicio: "2099-01-01 23:00:00", fim: "2099-01-02 01:30:00" },
  ];

  test("00:30 cai dentro do intervalo no dia seguinte do calendário", () => {
    expect(resolverInicioNovo("2099-01-01", noite, "00:30")).toBe(
      "2099-01-02 00:30:00",
    );
  });

  test("18:00 fica na data do dia lógico, o lado mais perto do intervalo", () => {
    expect(resolverInicioNovo("2099-01-01", noite, "18:00")).toBe(
      "2099-01-01 18:00:00",
    );
  });

  test("02:00 vai para o dia seguinte, o lado mais perto do intervalo", () => {
    expect(resolverInicioNovo("2099-01-01", noite, "02:00")).toBe(
      "2099-01-02 02:00:00",
    );
  });

  test("hora igual ao início do primeiro momento conta como dentro", () => {
    expect(resolverInicioNovo("2099-01-01", noite, "19:00")).toBe(
      "2099-01-01 19:00:00",
    );
  });

  test("hora igual ao fim do último momento conta como dentro", () => {
    expect(resolverInicioNovo("2099-01-01", noite, "01:30")).toBe(
      "2099-01-02 01:30:00",
    );
  });

  test("dia vazio: vale a data do dia lógico", () => {
    expect(resolverInicioNovo("2099-01-01", [], "00:30")).toBe(
      "2099-01-01 00:30:00",
    );
  });

  test("o fim do dia é o maior fim, não o fim do momento que começa por último", () => {
    const comLongo = [
      { inicio: "2099-01-01 19:00:00", fim: "2099-01-02 01:30:00" },
      { inicio: "2099-01-01 20:00:00", fim: "2099-01-01 21:00:00" },
    ];
    expect(resolverInicioNovo("2099-01-01", comLongo, "00:30")).toBe(
      "2099-01-02 00:30:00",
    );
  });
});

describe("resolverInicioEditado: vale a data mais perto do início que o momento tinha", () => {
  test("momento das 10:40 editado para 10:50 continua na mesma data", () => {
    expect(
      resolverInicioEditado("2099-01-01", "2099-01-01 10:40:00", "10:50"),
    ).toBe("2099-01-01 10:50:00");
  });

  test("momento das 23:50 editado para 00:10 vai para o dia seguinte do calendário", () => {
    expect(
      resolverInicioEditado("2099-01-01", "2099-01-01 23:50:00", "00:10"),
    ).toBe("2099-01-02 00:10:00");
  });

  test("momento da 00:10 do dia seguinte editado para 23:50 volta para a data do dia lógico", () => {
    expect(
      resolverInicioEditado("2099-01-01", "2099-01-02 00:10:00", "23:50"),
    ).toBe("2099-01-01 23:50:00");
  });
});

describe("resolverFim: a primeira ocorrência da hora a partir do início", () => {
  test("hora maior que a do início fica na data do início", () => {
    expect(resolverFim("2099-01-01 10:40:00", "11:30")).toBe(
      "2099-01-01 11:30:00",
    );
  });

  test("hora menor que a do início vira o dia seguinte", () => {
    expect(resolverFim("2099-01-01 23:30:00", "00:30")).toBe(
      "2099-01-02 00:30:00",
    );
  });

  test("início já na madrugada do dia seguinte: o fim fica na data do início", () => {
    expect(resolverFim("2099-01-02 00:10:00", "00:40")).toBe(
      "2099-01-02 00:40:00",
    );
  });

  test("hora igual à do início devolve o próprio início, para a validação recusar", () => {
    expect(resolverFim("2099-01-01 10:40:00", "10:40")).toBe(
      "2099-01-01 10:40:00",
    );
  });
});

describe("erroDeJanela: início e fim que o construtor recusa", () => {
  test("20:00 a 20:10 com o início mudado para 20:40 e o fim deixado em 20:10 é recusado", () => {
    const inicio = "2099-01-01 20:40:00";
    const fim = resolverFim(inicio, "20:10");
    expect(erroDeJanela("Momento C", inicio, fim)).toBe(
      "Momento C ficaria com 23 h 30 min, das 20:40 às 20:10 do dia seguinte. Corrija o fim.",
    );
  });

  test("23:30 a 00:30 é aceito, com 1 h", () => {
    const inicio = "2099-01-01 23:30:00";
    const fim = resolverFim(inicio, "00:30");
    expect(erroDeJanela("Momento C", inicio, fim)).toBeNull();
    expect(fim).toBe("2099-01-02 00:30:00");
  });

  test("virada de exatamente 12 h (20:00 a 08:00) é aceita", () => {
    const inicio = "2099-01-01 20:00:00";
    expect(erroDeJanela("Momento C", inicio, resolverFim(inicio, "08:00"))).toBeNull();
  });

  test("virada de 12 h e 1 min é recusada", () => {
    const inicio = "2099-01-01 20:00:00";
    expect(erroDeJanela("Momento C", inicio, resolverFim(inicio, "08:01"))).toBe(
      "Momento C ficaria com 12 h 1 min, das 20:00 às 08:01 do dia seguinte. Corrija o fim.",
    );
  });

  test("virada de 12 h e 20 s é recusada: o limite não some no arredondamento para minutos", () => {
    expect(
      erroDeJanela("Momento C", "2099-01-01 12:00:00", "2099-01-02 00:00:20"),
    ).toBe("Momento C ficaria com 12 h, das 12:00 às 00:00 do dia seguinte. Corrija o fim.");
  });

  test("momento de mais de 12 h sem virar a meia-noite é aceito", () => {
    expect(
      erroDeJanela("Momento C", "2099-01-01 08:00:00", "2099-01-01 21:00:00"),
    ).toBeNull();
  });

  test("início e fim iguais são recusados", () => {
    expect(
      erroDeJanela("Momento C", "2099-01-01 10:40:00", "2099-01-01 10:40:00"),
    ).toBe("Momento C está com início e fim iguais, 10:40.");
  });

  test("hora 01 leva 'da' e 'à' na mensagem", () => {
    const inicio = "2099-01-02 01:30:00";
    expect(erroDeJanela("Momento C", inicio, resolverFim(inicio, "01:10"))).toBe(
      "Momento C ficaria com 23 h 40 min, da 01:30 à 01:10 do dia seguinte. Corrija o fim.",
    );
  });
});

// Monta um momento do dia lógico 2099-01-01. Hora com "+" na frente cai no
// dia seguinte do calendário (madrugada do mesmo dia lógico).
function m(
  id: number,
  nome: string,
  inicio: string,
  fim: string,
  dia = "2099-01-01",
): MomentoCorrente {
  const datetime = (hora: string) =>
    hora.startsWith("+")
      ? `${dia.slice(0, 8)}${String(Number(dia.slice(8)) + 1).padStart(2, "0")} ${hora.slice(1)}:00`
      : `${dia} ${hora}:00`;
  return { id, nome, dia, inicio: datetime(inicio), fim: datetime(fim) };
}

// Dia base, colado de ponta a ponta.
const diaBase = () => [
  m(1, "Momento A", "09:05", "10:40"),
  m(2, "Momento C", "10:40", "11:40"),
  m(3, "Momento D", "11:40", "12:10"),
  m(4, "Momento E", "12:10", "13:00"),
];

// Horários que o plano de edição deixa no dia, na forma "id início-fim".
function depoisDaEdicao(
  momentos: MomentoCorrente[],
  edicao: { id: number; horaInicio: string; horaFim: string },
): MomentoCorrente[] {
  const plano = planejarEdicao(momentos, edicao);
  if (!plano.ok) throw new Error(plano.erro);
  return momentos.map((momento) => {
    if (momento.id === edicao.id) {
      return { ...momento, inicio: plano.inicio, fim: plano.fim };
    }
    const mudanca = plano.mudancas.find((x) => x.id === momento.id);
    return mudanca
      ? { ...momento, inicio: mudanca.inicio, fim: mudanca.fim }
      : momento;
  });
}

const horarios = (momentos: MomentoCorrente[]) =>
  momentos.map(
    (x) => `${x.nome} ${x.inicio.slice(5, 16)} a ${x.fim.slice(5, 16)}`,
  );

describe("planejarEdicao: a tabela do Pedro, com o Momento C de 10:40 a 11:40", () => {
  test("atrasou 10 min e durou o mesmo (10:50 a 11:50): o anterior cresce e tudo depois anda 10 min", () => {
    const plano = planejarEdicao(diaBase(), { id: 2, horaInicio: "10:50", horaFim: "11:50" });
    expect(plano).toEqual({
      ok: true,
      inicio: "2099-01-01 10:50:00",
      fim: "2099-01-01 11:50:00",
      mudancas: [
        { id: 1, nome: "Momento A", inicio: "2099-01-01 09:05:00", fim: "2099-01-01 10:50:00" },
        { id: 3, nome: "Momento D", inicio: "2099-01-01 11:50:00", fim: "2099-01-01 12:20:00" },
        { id: 4, nome: "Momento E", inicio: "2099-01-01 12:20:00", fim: "2099-01-01 13:10:00" },
      ],
      resumo: {
        terminam: [{ nome: "Momento A", fim: "2099-01-01 10:50:00" }],
        andaram: 2,
        minutos: 10,
      },
    });
  });

  test("começou atrasado e terminou na hora (10:50 a 11:40): só o anterior muda", () => {
    const plano = planejarEdicao(diaBase(), { id: 2, horaInicio: "10:50", horaFim: "11:40" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [
        { id: 1, nome: "Momento A", inicio: "2099-01-01 09:05:00", fim: "2099-01-01 10:50:00" },
      ],
      resumo: { terminam: [{ nome: "Momento A", fim: "2099-01-01 10:50:00" }], andaram: 0, minutos: 0 },
    });
  });

  test("começou na hora e passou 10 min (10:40 a 11:50): o anterior não muda e tudo depois anda 10 min", () => {
    const plano = planejarEdicao(diaBase(), { id: 2, horaInicio: "10:40", horaFim: "11:50" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [
        { id: 3, inicio: "2099-01-01 11:50:00", fim: "2099-01-01 12:20:00" },
        { id: 4, inicio: "2099-01-01 12:20:00", fim: "2099-01-01 13:10:00" },
      ],
      resumo: { terminam: [], andaram: 2, minutos: 10 },
    });
  });

  test("adiantou 10 min (10:30 a 11:30): o anterior encolhe e tudo depois volta 10 min", () => {
    const plano = planejarEdicao(diaBase(), { id: 2, horaInicio: "10:30", horaFim: "11:30" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [
        { id: 1, fim: "2099-01-01 10:30:00" },
        { id: 3, inicio: "2099-01-01 11:30:00", fim: "2099-01-01 12:00:00" },
        { id: 4, inicio: "2099-01-01 12:00:00", fim: "2099-01-01 12:50:00" },
      ],
      resumo: { terminam: [{ nome: "Momento A", fim: "2099-01-01 10:30:00" }], andaram: 2, minutos: -10 },
    });
  });

  test("corrigir o mesmo campo desfaz: 10:50 a 11:50 e depois 10:40 a 11:40 devolve o dia original", () => {
    const errado = depoisDaEdicao(diaBase(), { id: 2, horaInicio: "10:50", horaFim: "11:50" });
    const corrigido = depoisDaEdicao(errado, { id: 2, horaInicio: "10:40", horaFim: "11:40" });
    expect(horarios(corrigido)).toEqual(horarios(diaBase()));
  });

  test("salvar com as mesmas horas (só nome ou música mudou) não mexe em horário nenhum", () => {
    const plano = planejarEdicao(diaBase(), { id: 2, horaInicio: "10:40", horaFim: "11:40" });
    expect(plano).toEqual({
      ok: true,
      inicio: "2099-01-01 10:40:00",
      fim: "2099-01-01 11:40:00",
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
    });
  });
});

describe("planejarEdicao: o site nunca preenche sozinho um buraco que já existe", () => {
  const comBuraco = () => [
    m(1, "Momento A", "09:00", "12:00"),
    m(2, "Momento B", "14:00", "17:00"),
  ];

  test("buraco antes e início novo ainda depois do fim do anterior (B para 14:10): o anterior não muda", () => {
    const plano = planejarEdicao(comBuraco(), { id: 2, horaInicio: "14:10", horaFim: "17:10" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [],
      resumo: { terminam: [], andaram: 0 },
    });
  });

  test("buraco antes e início novo dentro do anterior (B para 11:30): o anterior passa a terminar 11:30", () => {
    const plano = planejarEdicao(comBuraco(), { id: 2, horaInicio: "11:30", horaFim: "17:00" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [{ id: 1, inicio: "2099-01-01 09:00:00", fim: "2099-01-01 11:30:00" }],
      resumo: { terminam: [{ nome: "Momento A", fim: "2099-01-01 11:30:00" }] },
    });
  });

  // Limite conhecido da regra "corrigir o mesmo campo desfaz" (aceito pelo
  // Pedro em 18/12/2026): depois que a edição corta o anterior, os dois ficam
  // colados, e voltar o início estica o anterior. O buraco não volta.
  test("limite conhecido: cortar o anterior (B para 11:30) e voltar B para 14:00 estica o anterior até 14:00", () => {
    const cortado = depoisDaEdicao(comBuraco(), { id: 2, horaInicio: "11:30", horaFim: "17:00" });
    const devolta = depoisDaEdicao(cortado, { id: 2, horaInicio: "14:00", horaFim: "17:00" });
    expect(horarios(devolta)).toEqual([
      "Momento A 01-01 09:00 a 01-01 14:00",
      "Momento B 01-01 14:00 a 01-01 17:00",
    ]);
  });

  const comSobreposicao = () => [
    m(1, "Momento A", "09:00", "12:00"),
    m(2, "Momento B", "11:00", "13:00"),
  ];

  test("sobreposição antiga e início novo ainda dentro do anterior: o anterior é cortado no início novo", () => {
    const plano = planejarEdicao(comSobreposicao(), { id: 2, horaInicio: "11:30", horaFim: "13:00" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [{ id: 1, fim: "2099-01-01 11:30:00" }],
    });
  });

  test("sobreposição antiga e início novo depois do fim do anterior: o anterior não muda", () => {
    const plano = planejarEdicao(comSobreposicao(), { id: 2, horaInicio: "12:30", horaFim: "13:00" });
    expect(plano).toMatchObject({ ok: true, mudancas: [] });
  });

  test("buraco depois do momento editado fica do mesmo tamanho: o seguinte anda a mesma diferença", () => {
    const dia = [m(1, "Momento A", "09:00", "10:00"), m(2, "Momento B", "10:30", "11:00")];
    const plano = planejarEdicao(dia, { id: 1, horaInicio: "09:00", horaFim: "10:10" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [{ id: 2, inicio: "2099-01-01 10:40:00", fim: "2099-01-01 11:10:00" }],
    });
  });
});

describe("planejarEdicao: o que o construtor recusa", () => {
  test("início novo igual ao início do anterior é recusado, com nome e hora", () => {
    expect(planejarEdicao(diaBase(), { id: 2, horaInicio: "09:05", horaFim: "11:40" })).toEqual({
      ok: false,
      tipo: "ordem",
      erro: "Nada foi salvo. Momento C não pode começar às 09:05: Momento A, o momento anterior, começa às 09:05.",
    });
  });

  test("início novo antes do início do anterior é recusado, com nome e hora", () => {
    expect(planejarEdicao(diaBase(), { id: 2, horaInicio: "09:00", horaFim: "11:40" })).toEqual({
      ok: false,
      tipo: "ordem",
      erro: "Nada foi salvo. Momento C não pode começar às 09:00: Momento A, o momento anterior, começa às 09:05.",
    });
  });

  test("20:00 a 20:10 com o início mudado para 20:40 e o fim deixado em 20:10 é recusado", () => {
    const dia = [m(1, "Momento C", "20:00", "20:10"), m(2, "Momento D", "20:10", "21:00")];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "20:40", horaFim: "20:10" })).toEqual({
      ok: false,
      tipo: "janela",
      erro: "Nada foi salvo. Momento C ficaria com 23 h 30 min, das 20:40 às 20:10 do dia seguinte. Corrija o fim.",
    });
  });

  test("início e fim iguais são recusados", () => {
    expect(planejarEdicao(diaBase(), { id: 2, horaInicio: "10:40", horaFim: "10:40" })).toEqual({
      ok: false,
      tipo: "janela",
      erro: "Nada foi salvo. Momento C está com início e fim iguais, 10:40.",
    });
  });

  test("momento que não está mais no cronograma é recusado", () => {
    expect(planejarEdicao(diaBase(), { id: 99, horaInicio: "10:40", horaFim: "11:40" })).toEqual({
      ok: false,
      tipo: "momento-sumiu",
      erro: "Nada foi salvo. Esse momento não está mais no cronograma. A lista mostra o cronograma de agora.",
    });
  });
});

describe("planejarEdicao: limites da cascata", () => {
  test("momento de outro dia lógico não anda com a cascata", () => {
    const comOutroDia = [...diaBase(), m(9, "Momento P", "08:00", "09:00", "2099-01-02")];
    const plano = planejarEdicao(comOutroDia, { id: 2, horaInicio: "10:40", horaFim: "11:50" });
    expect(plano.ok && plano.mudancas.map((x) => x.id)).toEqual([3, 4]);
  });

  test("mudar o início do primeiro momento do dia não mexe em mais ninguém", () => {
    const plano = planejarEdicao(diaBase(), { id: 1, horaInicio: "09:00", horaFim: "10:40" });
    expect(plano).toMatchObject({ ok: true, mudancas: [], resumo: { terminam: [], andaram: 0 } });
  });

  test("mudar o fim do último momento do dia não move ninguém", () => {
    const plano = planejarEdicao(diaBase(), { id: 4, horaInicio: "12:10", horaFim: "13:30" });
    expect(plano).toMatchObject({ ok: true, mudancas: [], resumo: { terminam: [], andaram: 0 } });
  });

  test("seguinte de 23:50 a 00:20 que anda 20 min fica de 00:10 a 00:40 do dia seguinte, com a mesma duração", () => {
    const noite = [m(1, "Momento A", "22:00", "23:50"), m(2, "Momento B", "23:50", "+00:20")];
    const plano = planejarEdicao(noite, { id: 1, horaInicio: "22:00", horaFim: "00:10" });
    expect(plano).toMatchObject({
      ok: true,
      fim: "2099-01-02 00:10:00",
      mudancas: [{ id: 2, inicio: "2099-01-02 00:10:00", fim: "2099-01-02 00:40:00" }],
      resumo: { andaram: 1, minutos: 20 },
    });
  });

  test("a ordem em que os momentos chegam não muda o plano", () => {
    const embaralhado = [...diaBase()].reverse();
    expect(planejarEdicao(embaralhado, { id: 2, horaInicio: "10:50", horaFim: "11:50" })).toEqual(
      planejarEdicao(diaBase(), { id: 2, horaInicio: "10:50", horaFim: "11:50" }),
    );
  });

  test("cascata que empurra o fim do dia para depois do primeiro momento do dia seguinte é aceita", () => {
    const doisDias = [
      m(1, "Momento Y", "22:00", "+01:00"),
      m(2, "Momento Z", "+01:00", "+07:30"),
      m(3, "Momento P", "08:00", "09:00", "2099-01-02"),
    ];
    const plano = planejarEdicao(doisDias, { id: 1, horaInicio: "22:00", horaFim: "02:00" });
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [{ id: 2, inicio: "2099-01-02 02:00:00", fim: "2099-01-02 08:30:00" }],
    });
  });
});

const DIAS = ["2099-01-01", "2099-01-02", "2099-01-03"];

const novo = (nome: string, horaInicio: string, horaFim: string) => ({
  dia: "2099-01-01",
  nome,
  horaInicio,
  horaFim,
});

describe("planejarInsercao: momento novo sem choque não altera nenhum outro", () => {
  const comBuraco = () => [
    m(1, "Momento A", "09:00", "10:00"),
    m(2, "Momento C", "11:00", "12:00"),
  ];

  test("novo que preenche exatamente o buraco entra sem choque", () => {
    expect(planejarInsercao(comBuraco(), DIAS, novo("Momento B", "10:00", "11:00"))).toEqual({
      ok: true,
      inicio: "2099-01-01 10:00:00",
      fim: "2099-01-01 11:00:00",
      choque: false,
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
      previa: null,
    });
  });

  test("novo menor que o buraco entra sem choque, e o buraco que sobra fica", () => {
    const plano = planejarInsercao(comBuraco(), DIAS, novo("Momento B", "10:15", "10:45"));
    expect(plano).toMatchObject({ ok: true, choque: false, mudancas: [] });
  });

  test("novo depois do último, colado nele: sem choque", () => {
    const plano = planejarInsercao(comBuraco(), DIAS, novo("Momento D", "12:00", "13:00"));
    expect(plano).toMatchObject({ ok: true, choque: false, mudancas: [] });
  });

  test("novo depois do último, com buraco: o último não estica", () => {
    const plano = planejarInsercao(comBuraco(), DIAS, novo("Momento D", "12:30", "13:00"));
    expect(plano).toMatchObject({ ok: true, choque: false, mudancas: [] });
  });

  test("novo antes do primeiro, terminando exatamente no início dele: sem choque", () => {
    const plano = planejarInsercao(comBuraco(), DIAS, novo("Momento Z", "08:00", "09:00"));
    expect(plano).toMatchObject({ ok: true, choque: false, mudancas: [] });
  });

  test("novo antes do primeiro, terminando antes do início dele: sem choque", () => {
    const plano = planejarInsercao(comBuraco(), DIAS, novo("Momento Z", "08:00", "08:30"));
    expect(plano).toMatchObject({ ok: true, choque: false, mudancas: [] });
  });

  test("dia vazio: entra sem choque, na data do dia lógico", () => {
    const plano = planejarInsercao([], DIAS, novo("Momento A", "00:30", "01:00"));
    expect(plano).toMatchObject({
      ok: true,
      inicio: "2099-01-01 00:30:00",
      fim: "2099-01-01 01:00:00",
      choque: false,
    });
  });
});

describe("planejarInsercao: choque, com a resposta 'Um depois do outro'", () => {
  test("caso comum: o momento esquecido corta o anterior esticado e o seguinte continua na hora", () => {
    const dia = [m(1, "Momento A", "09:05", "10:40"), m(2, "Momento C", "10:40", "11:40")];
    expect(planejarInsercao(dia, DIAS, novo("Momento B", "10:05", "10:40"))).toEqual({
      ok: true,
      inicio: "2099-01-01 10:05:00",
      fim: "2099-01-01 10:40:00",
      choque: true,
      mudancas: [
        { id: 1, nome: "Momento A", inicio: "2099-01-01 09:05:00", fim: "2099-01-01 10:05:00" },
      ],
      resumo: {
        terminam: [{ nome: "Momento A", fim: "2099-01-01 10:05:00" }],
        andaram: 0,
        minutos: 0,
      },
      previa: {
        novo: { nome: "Momento B", inicio: "2099-01-01 10:05:00", fim: "2099-01-01 10:40:00" },
        cruzados: [
          { nome: "Momento A", inicio: "2099-01-01 09:05:00", fim: "2099-01-01 10:40:00" },
        ],
        cortados: [{ nome: "Momento A", fim: "2099-01-01 10:05:00", minutos: 60 }],
        seguintes: [],
        minutos: 0,
        continua: { nome: "Momento C", inicio: "2099-01-01 10:40:00" },
        buraco: null,
        entreDias: null,
      },
    });
  });

  test("novo que cruza dois momentos: o primeiro é cortado e os de depois andam com o fim do novo", () => {
    const dia = [
      m(1, "Momento D", "22:05", "23:10"),
      m(2, "Momento E", "23:10", "23:40"),
      m(3, "Momento F", "23:40", "+00:10"),
    ];
    expect(planejarInsercao(dia, DIAS, novo("Momento G", "22:15", "23:20"))).toMatchObject({
      ok: true,
      choque: true,
      mudancas: [
        { id: 1, inicio: "2099-01-01 22:05:00", fim: "2099-01-01 22:15:00" },
        { id: 2, inicio: "2099-01-01 23:20:00", fim: "2099-01-01 23:50:00" },
        { id: 3, inicio: "2099-01-01 23:50:00", fim: "2099-01-02 00:20:00" },
      ],
      resumo: {
        terminam: [{ nome: "Momento D", fim: "2099-01-01 22:15:00" }],
        andaram: 2,
        minutos: 10,
      },
      previa: {
        cruzados: [{ nome: "Momento D" }, { nome: "Momento E" }],
        cortados: [{ nome: "Momento D", fim: "2099-01-01 22:15:00", minutos: 10 }],
        seguintes: [
          { nome: "Momento E", inicio: "2099-01-01 23:20:00" },
          { nome: "Momento F", inicio: "2099-01-01 23:50:00" },
        ],
        minutos: 10,
        continua: null,
        buraco: null,
      },
    });
  });

  test("novo que termina antes do início do seguinte: ninguém anda e o intervalo fica sem momento", () => {
    const dia = [m(1, "Momento A", "09:05", "10:40"), m(2, "Momento C", "10:40", "11:40")];
    expect(planejarInsercao(dia, DIAS, novo("Momento B", "10:05", "10:30"))).toMatchObject({
      ok: true,
      choque: true,
      mudancas: [{ id: 1, fim: "2099-01-01 10:05:00" }],
      resumo: { andaram: 0, minutos: 0 },
      previa: {
        seguintes: [],
        continua: null,
        buraco: { de: "2099-01-01 10:30:00", ate: "2099-01-01 10:40:00" },
      },
    });
  });

  test("novo antes do primeiro, terminando depois do início dele: o dia todo anda", () => {
    const plano = planejarInsercao(diaBase(), DIAS, novo("Momento Z", "08:30", "09:30"));
    expect(plano).toMatchObject({
      ok: true,
      choque: true,
      mudancas: [
        { id: 1, inicio: "2099-01-01 09:30:00", fim: "2099-01-01 11:05:00" },
        { id: 2, inicio: "2099-01-01 11:05:00", fim: "2099-01-01 12:05:00" },
        { id: 3, inicio: "2099-01-01 12:05:00", fim: "2099-01-01 12:35:00" },
        { id: 4, inicio: "2099-01-01 12:35:00", fim: "2099-01-01 13:25:00" },
      ],
      resumo: { terminam: [], andaram: 4, minutos: 25 },
      previa: { cruzados: [{ nome: "Momento A" }], cortados: [] },
    });
  });

  test("novo no início exato de um momento: ninguém é cortado, e ele e os seguintes andam a duração do novo", () => {
    const plano = planejarInsercao(diaBase(), DIAS, novo("Momento B", "10:40", "11:00"));
    expect(plano).toMatchObject({
      ok: true,
      choque: true,
      mudancas: [
        { id: 2, inicio: "2099-01-01 11:00:00", fim: "2099-01-01 12:00:00" },
        { id: 3, inicio: "2099-01-01 12:00:00", fim: "2099-01-01 12:30:00" },
        { id: 4, inicio: "2099-01-01 12:30:00", fim: "2099-01-01 13:20:00" },
      ],
      resumo: { terminam: [], andaram: 3, minutos: 20 },
      previa: { cruzados: [{ nome: "Momento C" }], cortados: [] },
    });
  });

  test("novo que começa dentro de dois momentos sobrepostos: os dois passam a terminar no início dele", () => {
    const dia = [m(1, "Momento A", "09:00", "12:00"), m(2, "Momento B", "10:00", "12:00")];
    const plano = planejarInsercao(dia, DIAS, novo("Momento C", "11:00", "12:00"));
    expect(plano).toMatchObject({
      ok: true,
      choque: true,
      mudancas: [
        { id: 1, fim: "2099-01-01 11:00:00" },
        { id: 2, fim: "2099-01-01 11:00:00" },
      ],
      resumo: {
        terminam: [
          { nome: "Momento A", fim: "2099-01-01 11:00:00" },
          { nome: "Momento B", fim: "2099-01-01 11:00:00" },
        ],
      },
    });
  });

  test("momento de outro dia lógico não anda com a inserção", () => {
    const comOutroDia = [...diaBase(), m(9, "Momento P", "08:00", "09:00", "2099-01-02")];
    const plano = planejarInsercao(comOutroDia, DIAS, novo("Momento B", "10:40", "11:00"));
    expect(plano.ok && plano.mudancas.map((x) => x.id)).toEqual([2, 3, 4]);
  });

  test("hora de madrugada num dia que passa da meia-noite cai no dia seguinte do calendário", () => {
    const noite = [m(1, "Momento A", "19:00", "23:00"), m(2, "Momento B", "23:00", "+01:30")];
    const plano = planejarInsercao(noite, DIAS, novo("Momento C", "00:30", "01:30"));
    expect(plano).toMatchObject({
      ok: true,
      inicio: "2099-01-02 00:30:00",
      fim: "2099-01-02 01:30:00",
      choque: true,
      mudancas: [{ id: 2, fim: "2099-01-02 00:30:00" }],
    });
  });

  test("cascata que passa do primeiro momento do dia lógico seguinte: a prévia traz os dois momentos", () => {
    const doisDias = [
      m(1, "Momento Y", "22:00", "+01:00"),
      m(2, "Momento Z", "+01:00", "+07:30"),
      m(3, "Momento P", "08:00", "09:00", "2099-01-02"),
    ];
    const plano = planejarInsercao(doisDias, DIAS, novo("Momento W", "22:30", "02:00"));
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [
        { id: 1, fim: "2099-01-01 22:30:00" },
        { id: 2, inicio: "2099-01-02 02:00:00", fim: "2099-01-02 08:30:00" },
      ],
      previa: {
        entreDias: {
          ultimo: { nome: "Momento Z", fim: "2099-01-02 08:30:00", novo: false },
          primeiro: { nome: "Momento P", inicio: "2099-01-02 08:00:00", dia: "2099-01-02" },
        },
      },
    });
  });
});

describe("planejarInsercao: o que o construtor recusa", () => {
  test("fim menor que o início com mais de 12 h é recusado, com o nome digitado", () => {
    expect(planejarInsercao(diaBase(), DIAS, novo("Momento N", "20:40", "20:10"))).toEqual({
      ok: false,
      tipo: "janela",
      erro: "Nada foi salvo. Momento N ficaria com 23 h 30 min, das 20:40 às 20:10 do dia seguinte. Corrija o fim.",
    });
  });

  test("início e fim iguais são recusados", () => {
    expect(planejarInsercao(diaBase(), DIAS, novo("Momento N", "14:00", "14:00"))).toEqual({
      ok: false,
      tipo: "janela",
      erro: "Nada foi salvo. Momento N está com início e fim iguais, 14:00.",
    });
  });
});

describe("decidirInsercao: gravar ou perguntar", () => {
  const dia = () => [m(1, "Momento A", "09:05", "10:40"), m(2, "Momento C", "10:40", "11:40")];
  const comChoque = () => {
    const plano = planejarInsercao(dia(), DIAS, novo("Momento B", "10:05", "10:40"));
    if (!plano.ok) throw new Error(plano.erro);
    return plano;
  };

  test("sem choque: grava direto", () => {
    const plano = planejarInsercao(dia(), DIAS, novo("Momento D", "11:40", "12:00"));
    if (!plano.ok) throw new Error(plano.erro);
    expect(decidirInsercao(plano, null, null)).toBe("gravar");
  });

  test("choque sem resposta: pergunta, não grava", () => {
    expect(decidirInsercao(comChoque(), null, null)).toBe("perguntar");
  });

  test("choque com 'Um depois do outro' e a prévia que a pessoa viu: grava", () => {
    const plano = comChoque();
    expect(decidirInsercao(plano, "sequencia", assinaturaDaInsercao(plano))).toBe("gravar");
  });

  test("cronograma mudou entre o modal e a confirmação: pergunta de novo, com os fatos de agora", () => {
    const visto = assinaturaDaInsercao(comChoque());
    const mudou = [...dia(), m(3, "Momento X", "10:20", "10:40")];
    const agora = planejarInsercao(mudou, DIAS, novo("Momento B", "10:05", "10:40"));
    if (!agora.ok) throw new Error(agora.erro);
    expect(decidirInsercao(agora, "sequencia", visto)).toBe("perguntar");
  });

  test("momento cortado renomeado em outra aba, com os mesmos horários: pergunta de novo, com o nome de agora", () => {
    const visto = assinaturaDaInsercao(comChoque());
    const renomeado = [m(1, "Momento A2", "09:05", "10:40"), m(2, "Momento C", "10:40", "11:40")];
    const agora = planejarInsercao(renomeado, DIAS, novo("Momento B", "10:05", "10:40"));
    if (!agora.ok) throw new Error(agora.erro);
    expect(decidirInsercao(agora, "sequencia", visto)).toBe("perguntar");
  });

  test("primeiro momento do dia seguinte adiantado em outra aba: pergunta de novo, com o aviso entre os dias", () => {
    const hoje = [m(1, "Momento A", "22:00", "23:00"), m(2, "Momento C", "23:00", "23:30")];
    const plano = (inicioDoSeguinte: string) => {
      const amanha = m(9, "Momento P", inicioDoSeguinte, "09:00", "2099-01-02");
      const feito = planejarInsercao([...hoje, amanha], DIAS, novo("Momento B", "23:00", "23:40"));
      if (!feito.ok) throw new Error(feito.erro);
      return feito;
    };
    const visto = plano("08:00");
    const agora = plano("00:05");
    // os horários que seriam gravados são os mesmos: só o aviso entre os dias é novo
    expect(agora.mudancas).toEqual(visto.mudancas);
    expect(visto.previa?.entreDias).toBeNull();
    expect(agora.previa?.entreDias).not.toBeNull();
    expect(decidirInsercao(agora, "sequencia", assinaturaDaInsercao(visto))).toBe("perguntar");
  });

  test("o choque sumiu entre o modal e a confirmação: recusa, porque o que seria gravado não é o que o modal mostrou", () => {
    const visto = assinaturaDaInsercao(comChoque());
    // o Momento A saiu em outra aba
    const agora = planejarInsercao(
      [m(2, "Momento C", "10:40", "11:40")],
      DIAS,
      novo("Momento B", "10:05", "10:40"),
    );
    if (!agora.ok) throw new Error(agora.erro);
    expect(agora.choque).toBe(false);
    expect(decidirInsercao(agora, "sequencia", visto)).toBe("recusar");
  });

  test("a recusa da confirmação velha começa com 'Nada foi salvo.'", () => {
    expect(ERRO_CONFIRMACAO_VELHA).toBe(
      "Nada foi salvo. O cronograma não está mais como a confirmação mostrou. A lista mostra o cronograma de agora.",
    );
  });
});

describe("decidirExclusao: só grava a exclusão que a confirmação mostrou", () => {
  const plano = (momentos: MomentoCorrente[], id: number) => {
    const feito = planejarExclusao(momentos, id);
    if (!feito.ok) throw new Error(feito.erro);
    return feito;
  };
  const visto = () => assinaturaDaExclusao(plano(diaBase(), 2));

  test("o plano de agora é o que a confirmação mostrou: grava", () => {
    expect(decidirExclusao(plano(diaBase(), 2), visto())).toBe("gravar");
  });

  test("o momento excluído cresceu em outra aba, e os seguintes voltariam mais: recusa", () => {
    const mudou = diaBase().map((x) =>
      x.id === 2 ? m(2, "Momento C", "10:40", "12:10") : x.id > 2 ? { ...x } : x,
    );
    expect(decidirExclusao(plano(mudou, 2), visto())).toBe("recusar");
  });

  test("entrou um momento depois dele em outra aba: recusa", () => {
    const mudou = [...diaBase(), m(5, "Momento F", "13:00", "13:30")];
    expect(decidirExclusao(plano(mudou, 2), visto())).toBe("recusar");
  });

  test("um seguinte foi renomeado em outra aba: recusa", () => {
    const mudou = diaBase().map((x) => (x.id === 3 ? { ...x, nome: "Momento D2" } : x));
    expect(decidirExclusao(plano(mudou, 2), visto())).toBe("recusar");
  });

  test("o próprio momento foi renomeado em outra aba: recusa", () => {
    const mudou = diaBase().map((x) => (x.id === 2 ? { ...x, nome: "Momento C2" } : x));
    expect(decidirExclusao(plano(mudou, 2), visto())).toBe("recusar");
  });

  test("envio sem a marca da confirmação: recusa", () => {
    expect(decidirExclusao(plano(diaBase(), 2), null)).toBe("recusar");
  });

  test("momento de outro dia lógico mudou em outra aba: grava, porque a exclusão não mexe nele", () => {
    const comOutroDia = [...diaBase(), m(9, "Momento P2", "08:30", "09:00", "2099-01-02")];
    expect(decidirExclusao(plano(comOutroDia, 2), visto())).toBe("gravar");
  });
});

describe("a corrente não grava janela que o formulário recusaria", () => {
  test("edição: seguinte que passaria a virar o dia com mais de 12 h é recusada, com o nome dele", () => {
    const dia = [m(1, "Momento A", "08:00", "09:00"), m(2, "Momento B", "09:00", "22:00")];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "08:00", horaFim: "15:00" })).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento B ficaria com 13 h, das 15:00 às 04:00 do dia seguinte.",
    });
  });

  test("edição: anterior que esticaria para o dia seguinte com mais de 12 h é recusada", () => {
    const dia = [m(1, "Momento A", "10:00", "23:00"), m(2, "Momento C", "23:00", "23:30")];
    expect(planejarEdicao(dia, { id: 2, horaInicio: "00:10", horaFim: "00:40" })).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento A ficaria com 14 h 10 min, das 10:00 às 00:10 do dia seguinte.",
    });
  });

  test("edição: seguinte que passaria a começar depois da data seguinte à do dia lógico é recusada", () => {
    const dia = [m(1, "Momento A", "00:00", "00:10"), m(2, "Momento Z", "+01:00", "+01:30")];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "00:00", horaFim: "23:59" })).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento Z começaria em 03/01, fora deste dia.",
    });
  });

  test("edição: seguinte gravado com segundos que passaria a virar o dia com 12 h e 20 s é recusada", () => {
    const dia: MomentoCorrente[] = [
      m(1, "Momento A", "08:00", "09:00"),
      {
        id: 2,
        nome: "Momento B",
        dia: "2099-01-01",
        inicio: "2099-01-01 11:00:00",
        fim: "2099-01-01 23:00:20",
      },
    ];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "08:00", horaFim: "10:00" })).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento B ficaria com 12 h, das 12:00 às 00:00 do dia seguinte.",
    });
  });

  test("edição: seguinte que passa da meia-noite com menos de 12 h continua valendo", () => {
    const dia = [m(1, "Momento A", "22:00", "23:00"), m(2, "Momento B", "23:00", "23:40")];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "22:00", horaFim: "23:30" })).toMatchObject({
      ok: true,
      mudancas: [{ id: 2, inicio: "2099-01-01 23:30:00", fim: "2099-01-02 00:10:00" }],
    });
  });

  test("momento novo em choque: seguinte que passaria a virar o dia com mais de 12 h é recusado", () => {
    const dia = [m(1, "Momento A", "09:00", "10:00"), m(2, "Momento B", "10:00", "23:00")];
    expect(planejarInsercao(dia, DIAS, novo("Momento N", "09:30", "12:00"))).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento B ficaria com 13 h, das 12:00 à 01:00 do dia seguinte.",
    });
  });

  test("exclusão: seguinte que passaria a virar o dia com mais de 12 h é recusada", () => {
    const dia = [m(1, "Momento A", "23:30", "+00:30"), m(2, "Momento B", "+00:30", "+13:30")];
    expect(planejarExclusao(dia, 1)).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento B ficaria com 13 h, das 23:30 às 12:30 do dia seguinte.",
    });
  });

  test("exclusão: seguinte que passaria a começar antes da data do dia lógico é recusada", () => {
    const dia = [m(1, "Momento A", "00:10", "01:10"), m(2, "Momento B", "00:40", "02:00")];
    expect(planejarExclusao(dia, 1)).toEqual({
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento B começaria em 31/12, fora deste dia.",
    });
  });
});

describe("planejarExclusao: os seguintes voltam a duração do excluído", () => {
  test("excluir no meio do dia: os seguintes voltam 1 h e o anterior não muda", () => {
    expect(planejarExclusao(diaBase(), 2)).toEqual({
      ok: true,
      alvo: { nome: "Momento C", inicio: "2099-01-01 10:40:00", fim: "2099-01-01 11:40:00" },
      mudancas: [
        { id: 3, nome: "Momento D", inicio: "2099-01-01 10:40:00", fim: "2099-01-01 11:10:00" },
        { id: 4, nome: "Momento E", inicio: "2099-01-01 11:10:00", fim: "2099-01-01 12:00:00" },
      ],
      resumo: { terminam: [], andaram: 2, minutos: -60 },
    });
  });

  test("excluir o último do dia: nenhum outro momento muda", () => {
    expect(planejarExclusao(diaBase(), 4)).toMatchObject({
      ok: true,
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
    });
  });

  test("excluir o primeiro do dia: os seguintes voltam a duração dele", () => {
    expect(planejarExclusao(diaBase(), 1)).toMatchObject({
      ok: true,
      mudancas: [
        { id: 2, inicio: "2099-01-01 09:05:00", fim: "2099-01-01 10:05:00" },
        { id: 3, inicio: "2099-01-01 10:05:00", fim: "2099-01-01 10:35:00" },
        { id: 4, inicio: "2099-01-01 10:35:00", fim: "2099-01-01 11:25:00" },
      ],
      resumo: { andaram: 3, minutos: -95 },
    });
  });

  test("buraco depois do excluído fica do mesmo tamanho", () => {
    const dia = [
      m(1, "Momento A", "09:00", "10:00"),
      m(2, "Momento B", "10:00", "10:30"),
      m(3, "Momento C", "11:00", "12:00"),
    ];
    expect(planejarExclusao(dia, 2)).toMatchObject({
      ok: true,
      mudancas: [{ id: 3, inicio: "2099-01-01 10:30:00", fim: "2099-01-01 11:30:00" }],
    });
  });

  test("momento de outro dia lógico não muda", () => {
    const comOutroDia = [...diaBase(), m(9, "Momento P", "08:00", "09:00", "2099-01-02")];
    const plano = planejarExclusao(comOutroDia, 2);
    expect(plano.ok && plano.mudancas.map((x) => x.id)).toEqual([3, 4]);
  });

  test("momento que não está mais no cronograma é recusado", () => {
    expect(planejarExclusao(diaBase(), 99)).toEqual({
      ok: false,
      tipo: "momento-sumiu",
      erro: "Nada foi salvo. Esse momento não está mais no cronograma. A lista mostra o cronograma de agora.",
    });
  });
});

describe("avisos fixos da tela, com nomes e horas", () => {
  test("buraco", () => {
    expect(
      textoAvisoDoDia({
        tipo: "buraco",
        entre: ["Momento B", "Momento C"],
        de: "2099-01-01 10:30:00",
        ate: "2099-01-01 10:40:00",
      }),
    ).toBe("Sem momento das 10:30 às 10:40, entre Momento B e Momento C.");
  });

  test("sobreposição", () => {
    expect(
      textoAvisoDoDia({
        tipo: "sobreposicao",
        entre: ["Momento B", "Momento C"],
        de: "2099-01-01 10:30:00",
        ate: "2099-01-01 10:40:00",
      }),
    ).toBe("Momento B e Momento C se cruzam das 10:30 às 10:40.");
  });

  test("hora 01 leva 'da' e 'à'", () => {
    expect(
      textoAvisoDoDia({
        tipo: "buraco",
        entre: ["Momento B", "Momento C"],
        de: "2099-01-02 01:10:00",
        ate: "2099-01-02 01:30:00",
      }),
    ).toBe("Sem momento da 01:10 à 01:30, entre Momento B e Momento C.");
  });
});

// Janela gravada com segundos (o construtor não grava, mas o banco aceita): a
// corrente desloca em milissegundos, e o seguinte começa exatamente onde
// deve. O resumo continua em minutos.
describe("a corrente desloca em milissegundos, não em minutos arredondados", () => {
  const comSegundos = (
    id: number,
    nome: string,
    inicio: string,
    fim: string,
  ): MomentoCorrente => ({
    id,
    nome,
    dia: "2099-01-01",
    inicio: `2099-01-01 ${inicio}`,
    fim: `2099-01-01 ${fim}`,
  });

  test("edição: A de 10:00:30 a 11:00:30 com B colado, fim de A para 11:10: B começa exatamente às 11:10:00", () => {
    const dia = [
      comSegundos(1, "Momento A", "10:00:30", "11:00:30"),
      comSegundos(2, "Momento B", "11:00:30", "12:00:30"),
    ];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "10:00", horaFim: "11:10" })).toMatchObject({
      ok: true,
      fim: "2099-01-01 11:10:00",
      mudancas: [{ id: 2, inicio: "2099-01-01 11:10:00", fim: "2099-01-01 12:10:00" }],
      resumo: { andaram: 1, minutos: 10 },
    });
  });

  test("momento novo: N de 10:30 a 11:15 entre A e B gravados com segundos: B começa exatamente às 11:15:00", () => {
    const dia = [
      comSegundos(1, "Momento A", "10:00:30", "11:00:30"),
      comSegundos(2, "Momento B", "11:00:30", "12:00:30"),
    ];
    expect(planejarInsercao(dia, DIAS, novo("Momento N", "10:30", "11:15"))).toMatchObject({
      ok: true,
      choque: true,
      mudancas: [
        { id: 1, inicio: "2099-01-01 10:00:30", fim: "2099-01-01 10:30:00" },
        { id: 2, inicio: "2099-01-01 11:15:00", fim: "2099-01-01 12:15:00" },
      ],
      previa: { minutos: 15 },
    });
  });

  // Diferenças menores que 30 s: em minutos arredondados dariam zero, e a
  // decisão de andar, continuar ou deixar buraco sairia errada.
  test("edição: fim de A muda só 20 s (11:00:20 para 11:00), e B colado volta os 20 s", () => {
    const dia = [
      comSegundos(1, "Momento A", "10:00:00", "11:00:20"),
      comSegundos(2, "Momento B", "11:00:20", "12:00:00"),
    ];
    expect(planejarEdicao(dia, { id: 1, horaInicio: "10:00", horaFim: "11:00" })).toMatchObject({
      ok: true,
      mudancas: [{ id: 2, inicio: "2099-01-01 11:00:00", fim: "2099-01-01 11:59:40" }],
      resumo: { andaram: 1 },
    });
  });

  test("momento novo que passa 20 s do início do seguinte: o seguinte anda os 20 s, não continua", () => {
    const dia = [
      comSegundos(1, "Momento A", "10:00:00", "10:59:40"),
      comSegundos(2, "Momento B", "10:59:40", "12:00:00"),
    ];
    const plano = planejarInsercao(dia, DIAS, novo("Momento N", "10:30", "11:00"));
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [
        { id: 1, inicio: "2099-01-01 10:00:00", fim: "2099-01-01 10:30:00" },
        { id: 2, inicio: "2099-01-01 11:00:00", fim: "2099-01-01 12:00:20" },
      ],
      previa: { continua: null, buraco: null },
    });
  });

  test("momento novo que termina 20 s antes do seguinte: ninguém anda e fica o buraco de 20 s, não continua", () => {
    const dia = [
      comSegundos(1, "Momento A", "10:00:00", "11:00:20"),
      comSegundos(2, "Momento B", "11:00:20", "12:00:00"),
    ];
    const plano = planejarInsercao(dia, DIAS, novo("Momento N", "10:30", "11:00"));
    expect(plano).toMatchObject({
      ok: true,
      mudancas: [{ id: 1, inicio: "2099-01-01 10:00:00", fim: "2099-01-01 10:30:00" }],
      previa: {
        continua: null,
        buraco: { de: "2099-01-01 11:00:00", ate: "2099-01-01 11:00:20" },
      },
    });
    expect(plano.ok && plano.mudancas).toHaveLength(1);
  });

  test("exclusão: A de 10:00:00 a 10:30:30 sai, e B volta exatamente para 10:00:00", () => {
    const dia = [
      comSegundos(1, "Momento A", "10:00:00", "10:30:30"),
      comSegundos(2, "Momento B", "10:30:30", "11:00:30"),
    ];
    expect(planejarExclusao(dia, 1)).toMatchObject({
      ok: true,
      mudancas: [{ id: 2, inicio: "2099-01-01 10:00:00", fim: "2099-01-01 10:30:00" }],
      resumo: { andaram: 1, minutos: -31 },
    });
  });
});

describe("avisosEntreDias: o fim de um dia lógico passando do começo do seguinte", () => {
  const doisDias = (fimDoZ: string) => [
    m(1, "Momento Y", "22:00", "+01:00"),
    m(2, "Momento Z", "+01:00", fimDoZ),
    m(3, "Momento P", "08:00", "09:00", "2099-01-02"),
    m(4, "Momento Q", "09:00", "10:00", "2099-01-02"),
  ];
  const esperado = {
    ultimo: { nome: "Momento Z", fim: "2099-01-02 08:10:00" },
    primeiro: { nome: "Momento P", inicio: "2099-01-02 08:00:00", dia: "2099-01-02" },
  };

  test("fim do último passa do início do primeiro do dia seguinte: aviso na aba do dia que termina", () => {
    expect(avisosEntreDias(doisDias("+08:10"), DIAS, "2099-01-01")).toEqual([esperado]);
  });

  test("o mesmo aviso aparece na aba do dia que começa", () => {
    expect(avisosEntreDias(doisDias("+08:10"), DIAS, "2099-01-02")).toEqual([esperado]);
  });

  test("dia que não participa do cruzamento não mostra o aviso", () => {
    expect(avisosEntreDias(doisDias("+08:10"), DIAS, "2099-01-03")).toEqual([]);
  });

  test("fim do dia antes do começo do seguinte, ou exatamente nele: nenhum aviso", () => {
    expect(avisosEntreDias(doisDias("+07:30"), DIAS, "2099-01-01")).toEqual([]);
    expect(avisosEntreDias(doisDias("+08:00"), DIAS, "2099-01-01")).toEqual([]);
  });

  test("dia seguinte sem momentos: nenhum aviso", () => {
    const soUmDia = doisDias("+08:10").filter((x) => x.dia === "2099-01-01");
    expect(avisosEntreDias(soUmDia, DIAS, "2099-01-01")).toEqual([]);
  });

  test("o texto diz os dois nomes, as duas horas e as datas", () => {
    expect(textoAvisoEntreDias(esperado)).toBe(
      "Momento Z termina às 08:10 de 02/01, e Momento P, o primeiro de 02/01, começa às 08:00.",
    );
  });
});

describe("textoAvisoSalvar: o que andou, depois de salvar", () => {
  const terminou = { nome: "Momento A", fim: "2099-01-01 10:50:00" };

  test("vários seguintes para frente", () => {
    expect(textoAvisoSalvar({ terminam: [], andaram: 8, minutos: 10 })).toBe(
      "8 momentos andaram 10 min.",
    );
  });

  test("um seguinte para frente", () => {
    expect(textoAvisoSalvar({ terminam: [], andaram: 1, minutos: 10 })).toBe(
      "1 momento andou 10 min.",
    );
  });

  test("vários seguintes para trás", () => {
    expect(textoAvisoSalvar({ terminam: [], andaram: 8, minutos: -10 })).toBe(
      "8 momentos voltaram 10 min.",
    );
  });

  test("um seguinte para trás", () => {
    expect(textoAvisoSalvar({ terminam: [], andaram: 1, minutos: -35 })).toBe(
      "1 momento voltou 35 min.",
    );
  });

  test("deslocamento de mais de uma hora usa o formato da duração", () => {
    expect(textoAvisoSalvar({ terminam: [], andaram: 2, minutos: 95 })).toBe(
      "2 momentos andaram 1 h 35 min.",
    );
  });

  test("só o anterior mudou", () => {
    expect(textoAvisoSalvar({ terminam: [terminou], andaram: 0, minutos: 0 })).toBe(
      "Momento A passou a terminar 10:50.",
    );
  });

  test("anterior e seguintes", () => {
    expect(textoAvisoSalvar({ terminam: [terminou], andaram: 8, minutos: 10 })).toBe(
      "Momento A passou a terminar 10:50. 8 momentos andaram 10 min.",
    );
  });

  test("nada além do próprio momento mudou: nenhum aviso", () => {
    expect(textoAvisoSalvar({ terminam: [], andaram: 0, minutos: 0 })).toBeNull();
  });
});

describe("textoModalChoque: o que a resposta 'Um depois do outro' muda, antes da confirmação", () => {
  const previaDe = (
    momentos: MomentoCorrente[],
    nome: string,
    horaInicio: string,
    horaFim: string,
  ) => {
    const plano = planejarInsercao(momentos, DIAS, novo(nome, horaInicio, horaFim));
    if (!plano.ok || !plano.previa) throw new Error("esperava choque");
    return plano.previa;
  };

  test("caso comum aprovado pelo Pedro", () => {
    const dia = [m(1, "Momento A", "09:05", "10:40"), m(2, "Momento C", "10:40", "11:40")];
    expect(textoModalChoque(previaDe(dia, "Momento B", "10:05", "10:40"))).toEqual({
      titulo: "Momento B (10:05 a 10:40) cai no horário de Momento A (09:05 a 10:40).",
      linhas: [
        "Momento A passa a terminar 10:05 e fica com 1 h.",
        "Momento C continua às 10:40.",
      ],
    });
  });

  test("caso que cruza dois momentos, aprovado pelo Pedro", () => {
    const dia = [
      m(1, "Momento D", "22:05", "23:10"),
      m(2, "Momento E", "23:10", "23:40"),
      m(3, "Momento F", "23:40", "+00:10"),
    ];
    expect(textoModalChoque(previaDe(dia, "Momento G", "22:15", "23:20"))).toEqual({
      titulo: "Momento G (22:15 a 23:20) cai no horário de Momento D e Momento E.",
      linhas: [
        "Momento D passa a terminar 22:15 e fica com 10 min.",
        "Momento E vai para 23:20 e Momento F para 23:50.",
      ],
    });
  });

  test("novo que termina antes do seguinte: a linha do buraco diz as horas", () => {
    const dia = [m(1, "Momento A", "09:05", "10:40"), m(2, "Momento C", "10:40", "11:40")];
    expect(textoModalChoque(previaDe(dia, "Momento B", "10:05", "10:30")).linhas).toEqual([
      "Momento A passa a terminar 10:05 e fica com 1 h.",
      "Das 10:30 às 10:40 fica sem momento.",
    ]);
  });

  test("um seguinte só", () => {
    const dia = [m(1, "Momento D", "22:05", "23:10"), m(2, "Momento E", "23:10", "23:40")];
    expect(textoModalChoque(previaDe(dia, "Momento G", "22:15", "23:20")).linhas).toEqual([
      "Momento D passa a terminar 22:15 e fica com 10 min.",
      "Momento E vai para 23:20.",
    ]);
  });

  test("três ou mais seguintes: o primeiro pelo nome e os outros pela conta", () => {
    expect(textoModalChoque(previaDe(diaBase(), "Momento B", "10:40", "11:00"))).toEqual({
      titulo: "Momento B (10:40 a 11:00) cai no horário de Momento C (10:40 a 11:40).",
      linhas: ["Momento C vai para 11:00, e os 2 momentos seguintes andam 20 min."],
    });
  });

  test("três momentos cruzados: os nomes vão separados por vírgula e 'e'", () => {
    const titulo = textoModalChoque(previaDe(diaBase(), "Momento N", "10:00", "11:50")).titulo;
    expect(titulo).toBe(
      "Momento N (10:00 a 11:50) cai no horário de Momento A, Momento C e Momento D.",
    );
  });

  test("hora 01 leva 'à' e 'da'", () => {
    const noite = [m(1, "Momento A", "23:00", "+01:30"), m(2, "Momento C", "+01:30", "+02:00")];
    expect(textoModalChoque(previaDe(noite, "Momento B", "00:30", "01:30")).linhas).toEqual([
      "Momento A passa a terminar 00:30 e fica com 1 h 30 min.",
      "Momento C continua à 01:30.",
    ]);
    expect(textoModalChoque(previaDe(noite, "Momento B", "00:30", "01:10")).linhas[1]).toBe(
      "Da 01:10 à 01:30 fica sem momento.",
    );
  });

  test("fim do dia passando do dia seguinte: linha com os dois momentos", () => {
    const doisDias = [
      m(1, "Momento Y", "22:00", "+01:00"),
      m(2, "Momento Z", "+01:00", "+07:30"),
      m(3, "Momento P", "08:00", "09:00", "2099-01-02"),
    ];
    expect(textoModalChoque(previaDe(doisDias, "Momento W", "22:30", "02:00")).linhas).toEqual([
      "Momento Y passa a terminar 22:30 e fica com 30 min.",
      "Momento Z vai para 02:00.",
      "Momento Z, o último do dia, passa a terminar 08:30. Momento P, o primeiro de 02/01, começa às 08:00.",
    ]);
  });

  test("quando o último do dia é o próprio momento novo, a linha diz 'termina'", () => {
    const doisDias = [
      m(1, "Momento Y", "22:00", "+07:30"),
      m(3, "Momento P", "08:00", "09:00", "2099-01-02"),
    ];
    expect(textoModalChoque(previaDe(doisDias, "Momento W", "23:00", "08:30")).linhas).toEqual([
      "Momento Y passa a terminar 23:00 e fica com 1 h.",
      "Momento W, o último do dia, termina 08:30. Momento P, o primeiro de 02/01, começa às 08:00.",
    ]);
  });
});

describe("textoExclusao: o que a exclusão muda, antes da confirmação", () => {
  const exclusao = (momentos: MomentoCorrente[], id: number) => {
    const plano = planejarExclusao(momentos, id);
    if (!plano.ok) throw new Error(plano.erro);
    return textoExclusao(plano);
  };

  test("vários seguintes: quantos voltam, quanto, e a hora nova do primeiro", () => {
    expect(exclusao(diaBase(), 2)).toEqual({
      titulo: "Excluir Momento C (10:40 a 11:40)?",
      linha: "Os 2 momentos seguintes voltam 1 h. Momento D passa a começar 10:40.",
    });
  });

  test("um seguinte só", () => {
    expect(exclusao(diaBase(), 3)).toEqual({
      titulo: "Excluir Momento D (11:40 a 12:10)?",
      linha: "Momento E volta 30 min e passa a começar 11:40.",
    });
  });

  test("último do dia", () => {
    expect(exclusao(diaBase(), 4)).toEqual({
      titulo: "Excluir Momento E (12:10 a 13:00)?",
      linha: "É o último momento do dia: nenhum outro muda de horário.",
    });
  });
});

describe("o que a tela mostra enquanto a pessoa digita, antes de salvar", () => {
  const c = m(2, "Momento C", "10:40", "11:40");

  test("edição: a duração sai das duas horas digitadas", () => {
    expect(duracaoDaEdicao(c, "10:50", "11:40")).toBe("50 min");
  });

  test("edição: hora incompleta não mostra duração", () => {
    expect(duracaoDaEdicao(c, "", "11:40")).toBeNull();
    expect(duracaoDaEdicao(c, "10:50", "")).toBeNull();
  });

  test("edição: início e fim iguais não mostram duração", () => {
    expect(duracaoDaEdicao(c, "10:40", "10:40")).toBeNull();
  });

  test("edição: fim que ficou sem corrigir aparece com a duração absurda, antes de salvar", () => {
    expect(duracaoDaEdicao(m(1, "Momento C", "20:00", "20:10"), "20:40", "20:10")).toBe(
      "23 h 30 min",
    );
  });

  test("momento novo: duração, e nada sobre madrugada quando começa na data do dia", () => {
    expect(previaDoNovo("2099-01-01", diaBase(), "14:00", "14:35")).toEqual({
      duracao: "35 min",
      madrugada: null,
    });
  });

  test("momento novo que cai no dia seguinte do calendário: a tela diz a data", () => {
    const noite = [m(1, "Momento A", "19:00", "23:00"), m(2, "Momento B", "23:00", "+01:30")];
    expect(previaDoNovo("2099-01-01", noite, "00:30", "01:00")).toEqual({
      duracao: "30 min",
      madrugada: "Começa em 02/01, depois da meia-noite.",
    });
  });

  test("momento novo só com o início: sem duração, mas a data da madrugada já aparece", () => {
    const noite = [m(1, "Momento A", "19:00", "23:00"), m(2, "Momento B", "23:00", "+01:30")];
    expect(previaDoNovo("2099-01-01", noite, "00:30", "")).toEqual({
      duracao: null,
      madrugada: "Começa em 02/01, depois da meia-noite.",
    });
  });

  test("momento novo sem hora nenhuma: nada a mostrar", () => {
    expect(previaDoNovo("2099-01-01", diaBase(), "", "")).toEqual({
      duracao: null,
      madrugada: null,
    });
  });
});

// Momento como está gravado: o da corrente mais a música.
function g(
  id: number,
  nome: string,
  inicio: string,
  fim: string,
  musica: string | null = null,
  dia = "2099-01-01",
): NaFila<MomentoGravado> {
  return { ...m(id, nome, inicio, fim, dia), musica, ...NA_FILA };
}

const NA_FILA = { ao_mesmo_tempo: 0, recebe_fotos: 1 } as const;

// O dia base gravado, com música em um dos momentos.
const diaGravado = () => [
  g(1, "Momento A", "09:05", "10:40"),
  g(2, "Momento C", "10:40", "11:40", "Música C"),
  g(3, "Momento D", "11:40", "12:10"),
  g(4, "Momento E", "12:10", "13:00"),
];

function valido<T extends { ok: boolean }>(plano: T): Extract<T, { ok: true }> {
  if (!plano.ok) throw new Error("o plano devia valer");
  return plano as Extract<T, { ok: true }>;
}

// O que a rota grava dos momentos que a corrente moveu.
function comMudancas(
  momentos: MomentoGravado[],
  mudancas: { id: number; inicio: string; fim: string }[],
): MomentoGravado[] {
  return momentos.map((x) => {
    const mudanca = mudancas.find((y) => y.id === x.id);
    return mudanca ? { ...x, inicio: mudanca.inicio, fim: mudanca.fim } : x;
  });
}

const porInicio = (a: MomentoGravado, b: MomentoGravado) =>
  a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id;

// O que a rota grava ao desfazer, sobre o banco de agora. O momento que volta
// de uma exclusão entra com id novo.
function desfeito(
  agora: MomentoGravado[],
  desfazer: Desfazer | null,
  idNovo = 99,
): MomentoGravado[] {
  const plano = valido(planejarDesfazer(agora, DIAS, desfazer));
  const banco = agora
    .filter((x) => x.id !== plano.excluir)
    .map((x) => {
      const retrato = plano.atualizar.find((y) => y.id === x.id);
      return retrato ? { ...x, ...retrato } : x;
    });
  if (plano.inserir) banco.push({ id: idNovo, dia: plano.dia, ...plano.inserir });
  return banco.sort(porInicio);
}

// Cada ação do construtor, como a rota a grava: o banco depois dela e o
// desfazer que vai no aviso.
function editar(
  antes: MomentoGravado[],
  edicao: { id: number; horaInicio: string; horaFim: string },
  nome: string,
  musica: string | null,
) {
  const plano = valido(planejarEdicao(filaDe(antes), edicao));
  const { inicio, fim } = plano;
  const alvo = { id: edicao.id, nome, musica, inicio, fim, ...NA_FILA };
  return {
    plano,
    banco: comMudancas(antes, plano.mudancas).map((x) =>
      x.id === edicao.id ? { ...x, ...alvo } : x,
    ),
    desfazer: registrarDesfazer(antes, { tipo: "edicao", ...alvo }, plano.mudancas),
  };
}

function inserir(
  antes: MomentoGravado[],
  novo: { nome: string; horaInicio: string; horaFim: string },
  musica: string | null = null,
  id = 50,
) {
  const dia = "2099-01-01";
  const plano = valido(planejarInsercao(filaDe(antes), DIAS, { dia, ...novo }));
  const { inicio, fim } = plano;
  const alvo = { id, dia, nome: novo.nome, musica, inicio, fim, ...NA_FILA };
  return {
    plano,
    banco: [...comMudancas(antes, plano.mudancas), alvo].sort(porInicio),
    desfazer: registrarDesfazer(antes, { tipo: "insercao", ...alvo }, plano.mudancas),
  };
}

function excluir(antes: MomentoGravado[], id: number) {
  const plano = valido(planejarExclusao(filaDe(antes), id));
  return {
    plano,
    banco: comMudancas(antes, plano.mudancas).filter((x) => x.id !== id),
    desfazer: registrarDesfazer(antes, { tipo: "exclusao", id }, plano.mudancas),
  };
}

const RECUSA_DO_DESFAZER =
  "Nada foi desfeito. O cronograma mudou depois desse aviso.";

describe("desfazer: a última ação salva volta ao que era", () => {
  test("edição com cascata (C para 10:50 a 11:50, com nome e música novos): desfazer devolve o dia idêntico", () => {
    const antes = diaGravado();
    const { banco, desfazer } = editar(
      antes,
      { id: 2, horaInicio: "10:50", horaFim: "11:50" },
      "Momento C2",
      null,
    );
    expect(banco).not.toEqual(antes);
    expect(desfeito(banco, desfazer)).toEqual(antes);
  });

  test("inserção em choque que corta o anterior (B 10:05 a 10:50): desfazer devolve o dia idêntico, com o A terminando 10:40", () => {
    const antes = diaGravado();
    const { banco, desfazer } = inserir(antes, {
      nome: "Momento B",
      horaInicio: "10:05",
      horaFim: "10:50",
    });
    expect(banco.find((x) => x.id === 1)?.fim).toBe("2099-01-01 10:05:00");
    const volta = desfeito(banco, desfazer);
    expect(volta).toEqual(antes);
    expect(volta.find((x) => x.id === 1)?.fim).toBe("2099-01-01 10:40:00");
  });

  test("inserção sem choque (B 14:00 a 14:30): desfazer devolve o dia idêntico", () => {
    const antes = diaGravado();
    const { banco, desfazer } = inserir(antes, {
      nome: "Momento B",
      horaInicio: "14:00",
      horaFim: "14:30",
    });
    expect(banco).toHaveLength(5);
    expect(desfeito(banco, desfazer)).toEqual(antes);
  });

  test("exclusão (C, com música): desfazer devolve o dia idêntico, com o C de volta em id novo", () => {
    const antes = diaGravado();
    const { banco, desfazer } = excluir(antes, 2);
    expect(banco).toHaveLength(3);
    const volta = desfeito(banco, desfazer, 99);
    expect(volta).toEqual(antes.map((x) => (x.id === 2 ? { ...x, id: 99 } : x)));
  });

  test("exclusão do único momento do dia: desfazer devolve o momento", () => {
    const antes = [g(1, "Momento A", "09:05", "10:40", "Música A")];
    const { banco, desfazer } = excluir(antes, 1);
    expect(banco).toEqual([]);
    expect(desfeito(banco, desfazer, 99)).toEqual([{ ...antes[0], id: 99 }]);
  });

  test("desfazer só regrava os momentos que a ação mudou", () => {
    const antes = diaGravado();
    const { banco, desfazer } = editar(
      antes,
      { id: 3, horaInicio: "11:40", horaFim: "12:20" },
      "Momento D",
      null,
    );
    const plano = valido(planejarDesfazer(banco, DIAS, desfazer));
    expect(plano.atualizar.map((x) => x.id).sort()).toEqual([3, 4]);
    expect(plano.excluir).toBeNull();
    expect(plano.inserir).toBeNull();
  });

  test("ação que não mudou nada (salvar sem alterar) não tem o que desfazer", () => {
    const antes = diaGravado();
    const { desfazer } = editar(
      antes,
      { id: 2, horaInicio: "10:40", horaFim: "11:40" },
      "Momento C",
      "Música C",
    );
    expect(desfazer).toBeNull();
  });

  test("momento de outro dia lógico que mudou depois da ação não impede o desfazer", () => {
    const outroDia = g(9, "Momento P", "08:00", "09:00", null, "2099-01-02");
    const antes = [...diaGravado(), outroDia];
    const { banco, desfazer } = excluir(antes, 2);
    const agora = banco.map((x) => (x.id === 9 ? { ...x, nome: "Momento P2" } : x));
    expect(desfeito(agora, desfazer).filter((x) => x.dia === "2099-01-01")).toEqual(
      diaGravado().map((x) => (x.id === 2 ? { ...x, id: 99 } : x)),
    );
  });
});

describe("desfazer: recusa quando o cronograma mudou depois da ação", () => {
  const depoisDaInsercao = () =>
    inserir(diaGravado(), {
      nome: "Momento B",
      horaInicio: "10:05",
      horaFim: "10:50",
    });

  test("um momento que a ação moveu mudou de horário: recusa, com a frase da tela", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const agora = banco.map((x) =>
      x.id === 4 ? { ...x, fim: "2099-01-01 13:30:00" } : x,
    );
    expect(planejarDesfazer(agora, DIAS, desfazer)).toEqual({
      ok: false,
      tipo: "desfazer",
      erro: RECUSA_DO_DESFAZER,
    });
  });

  test("o anterior, que a inserção cortou, mudou de fim: recusa", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const agora = banco.map((x) =>
      x.id === 1 ? { ...x, fim: "2099-01-01 10:00:00" } : x,
    );
    expect(planejarDesfazer(agora, DIAS, desfazer).ok).toBe(false);
  });

  test("o momento inserido já foi excluído: recusa", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const agora = banco.filter((x) => x.id !== 50);
    expect(planejarDesfazer(agora, DIAS, desfazer).ok).toBe(false);
  });

  test("o momento inserido mudou de nome: recusa", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const agora = banco.map((x) => (x.id === 50 ? { ...x, nome: "Momento B2" } : x));
    expect(planejarDesfazer(agora, DIAS, desfazer).ok).toBe(false);
  });

  test("a música de um momento do dia mudou: recusa", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const agora = banco.map((x) => (x.id === 3 ? { ...x, musica: "Música D" } : x));
    expect(planejarDesfazer(agora, DIAS, desfazer).ok).toBe(false);
  });

  test("outro momento entrou no mesmo dia depois da ação: recusa", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const agora = [...banco, g(60, "Momento F", "15:00", "15:30")];
    expect(planejarDesfazer(agora, DIAS, desfazer).ok).toBe(false);
  });

  test("depois de uma exclusão, um seguinte mudou de horário: recusa", () => {
    const { banco, desfazer } = excluir(diaGravado(), 2);
    const agora = banco.map((x) =>
      x.id === 3 ? { ...x, fim: "2099-01-01 11:30:00" } : x,
    );
    expect(planejarDesfazer(agora, DIAS, desfazer).ok).toBe(false);
  });

  test("desfazer duas vezes: a segunda é recusada", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const volta = desfeito(banco, desfazer);
    expect(planejarDesfazer(volta, DIAS, desfazer).ok).toBe(false);
  });

  test("sem desfazer legível: recusa", () => {
    expect(planejarDesfazer(diaGravado(), DIAS, null)).toEqual({
      ok: false,
      tipo: "desfazer",
      erro: RECUSA_DO_DESFAZER,
    });
  });

  test("dia que não é dia lógico do retiro: recusa", () => {
    const { banco, desfazer } = depoisDaInsercao();
    expect(planejarDesfazer(banco, ["2099-01-02"], desfazer).ok).toBe(false);
  });
});

describe("aviso depois de salvar: momento novo começa com \"entrou\", exclusão com \"saiu\", e a edição conta o que a corrente mudou", () => {
  const aviso = (acao: { plano: { resumo: Parameters<typeof textoAvisoDaAcao>[1] }; desfazer: Desfazer | null }) => {
    if (acao.desfazer === null) throw new Error("a ação devia ter desfazer");
    return textoAvisoDaAcao(acao.desfazer, acao.plano.resumo);
  };

  test("inserção em choque: começa com o momento que entrou, e segue com o que a corrente mudou", () => {
    expect(
      aviso(inserir(diaGravado(), { nome: "Momento B", horaInicio: "10:05", horaFim: "10:50" })),
    ).toBe(
      "Momento B entrou no cronograma. Momento A passou a terminar 10:05. 3 momentos andaram 10 min.",
    );
  });

  test("inserção sem choque: diz que o momento entrou", () => {
    expect(
      aviso(inserir(diaGravado(), { nome: "Momento B", horaInicio: "14:00", horaFim: "14:30" })),
    ).toBe("Momento B entrou no cronograma.");
  });

  test("exclusão com seguintes: começa com o momento que saiu, e segue com o que a corrente mudou", () => {
    expect(aviso(excluir(diaGravado(), 2))).toBe(
      "Momento C saiu do cronograma. 2 momentos voltaram 1 h.",
    );
  });

  test("exclusão do último do dia: diz que o momento saiu", () => {
    expect(aviso(excluir(diaGravado(), 4))).toBe("Momento E saiu do cronograma.");
  });

  test("edição com cascata: a frase aprovada não muda", () => {
    expect(
      aviso(editar(diaGravado(), { id: 2, horaInicio: "10:50", horaFim: "11:50" }, "Momento C", "Música C")),
    ).toBe("Momento A passou a terminar 10:50. 2 momentos andaram 10 min.");
  });

  test("edição do fim do último momento: diz como ele ficou", () => {
    expect(
      aviso(editar(diaGravado(), { id: 4, horaInicio: "12:10", horaFim: "13:30" }, "Momento E", null)),
    ).toBe("Momento E ficou das 12:10 às 13:30.");
  });

  test("edição só do nome: diz o momento, com o nome novo e as horas dele", () => {
    expect(
      aviso(editar(diaGravado(), { id: 4, horaInicio: "12:10", horaFim: "13:00" }, "Momento E2", null)),
    ).toBe("Momento E2 ficou das 12:10 às 13:00.");
  });

  test("hora 01 leva 'à'", () => {
    const noite = [g(1, "Momento Y", "19:00", "23:30"), g(2, "Momento Z", "23:30", "+01:00")];
    expect(
      aviso(editar(noite, { id: 2, horaInicio: "23:30", horaFim: "01:10" }, "Momento Z", null)),
    ).toBe("Momento Z ficou das 23:30 à 01:10.");
  });
});

describe("aviso depois de desfazer: as mesmas frases, no sentido contrário", () => {
  const avisoDaVolta = (acao: { banco: MomentoGravado[]; desfazer: Desfazer | null }) =>
    valido(planejarDesfazer(acao.banco, DIAS, acao.desfazer)).aviso;

  test("edição com cascata desfeita: o anterior volta a terminar na hora antiga e os seguintes voltam", () => {
    expect(
      avisoDaVolta(
        editar(diaGravado(), { id: 2, horaInicio: "10:50", horaFim: "11:50" }, "Momento C", "Música C"),
      ),
    ).toBe("Momento A passou a terminar 10:40. 2 momentos voltaram 10 min.");
  });

  test("edição que adiantou os seguintes, desfeita: eles andam de volta", () => {
    expect(
      avisoDaVolta(
        editar(diaGravado(), { id: 2, horaInicio: "10:40", horaFim: "11:10" }, "Momento C", "Música C"),
      ),
    ).toBe("2 momentos andaram 30 min.");
  });

  test("inserção em choque desfeita: o momento sai, o anterior volta ao fim original e os seguintes voltam", () => {
    expect(
      avisoDaVolta(inserir(diaGravado(), { nome: "Momento B", horaInicio: "10:05", horaFim: "10:50" })),
    ).toBe(
      "Momento B saiu do cronograma. Momento A passou a terminar 10:40. 3 momentos voltaram 10 min.",
    );
  });

  test("inserção que moveu um só seguinte, desfeita: singular", () => {
    expect(
      avisoDaVolta(inserir(diaGravado(), { nome: "Momento B", horaInicio: "12:00", horaFim: "12:20" })),
    ).toBe(
      "Momento B saiu do cronograma. Momento D passou a terminar 12:10. 1 momento voltou 10 min.",
    );
  });

  test("inserção sem choque desfeita: só o momento sai", () => {
    expect(
      avisoDaVolta(inserir(diaGravado(), { nome: "Momento B", horaInicio: "14:00", horaFim: "14:30" })),
    ).toBe("Momento B saiu do cronograma.");
  });

  test("exclusão desfeita: o momento volta e os seguintes andam", () => {
    expect(avisoDaVolta(excluir(diaGravado(), 2))).toBe(
      "Momento C voltou para o cronograma. 2 momentos andaram 1 h.",
    );
  });

  test("exclusão do último desfeita: só o momento volta", () => {
    expect(avisoDaVolta(excluir(diaGravado(), 4))).toBe(
      "Momento E voltou para o cronograma.",
    );
  });

  test("edição só do nome desfeita: diz o momento com o nome que voltou", () => {
    expect(
      avisoDaVolta(
        editar(diaGravado(), { id: 2, horaInicio: "10:40", horaFim: "11:40" }, "Momento C2", null),
      ),
    ).toBe("Momento C ficou das 10:40 às 11:40.");
  });

  test("edição do fim do último desfeita: diz como ele ficou de volta", () => {
    expect(
      avisoDaVolta(
        editar(diaGravado(), { id: 4, horaInicio: "12:10", horaFim: "13:30" }, "Momento E", null),
      ),
    ).toBe("Momento E ficou das 12:10 às 13:00.");
  });
});

describe("lerDesfazer: o que volta do navegador é entrada de formulário", () => {
  const daInsercao = () => {
    const { desfazer } = inserir(diaGravado(), {
      nome: "Momento B",
      horaInicio: "10:05",
      horaFim: "10:50",
    });
    if (desfazer === null) throw new Error("a inserção devia ter desfazer");
    return desfazer;
  };

  // Um desfazer válido com um campo adulterado, como chegaria do navegador.
  // O `any` é de propósito: o teste mexe em campos fora do tipo.
  const adulterado = (mexe: (d: any) => void, base: Desfazer = daInsercao()) => {
    const copia = JSON.parse(JSON.stringify(base));
    mexe(copia);
    return lerDesfazer(JSON.stringify(copia));
  };

  test("o desfazer de uma inserção vai e volta igual", () => {
    const desfazer = daInsercao();
    expect(lerDesfazer(JSON.stringify(desfazer))).toEqual(desfazer);
  });

  test("o desfazer de uma edição vai e volta igual", () => {
    const { desfazer } = editar(
      diaGravado(),
      { id: 2, horaInicio: "10:50", horaFim: "11:50" },
      "Momento C2",
      null,
    );
    expect(lerDesfazer(JSON.stringify(desfazer))).toEqual(desfazer);
  });

  test("o desfazer de uma exclusão vai e volta igual", () => {
    const { desfazer } = excluir(diaGravado(), 2);
    expect(lerDesfazer(JSON.stringify(desfazer))).toEqual(desfazer);
  });

  test("sem texto, texto vazio ou texto que não é JSON: nada", () => {
    expect(lerDesfazer(null)).toBeNull();
    expect(lerDesfazer("")).toBeNull();
    expect(lerDesfazer("não é json")).toBeNull();
  });

  test("JSON que não é um desfazer: nada", () => {
    expect(lerDesfazer("42")).toBeNull();
    expect(lerDesfazer("null")).toBeNull();
    expect(lerDesfazer("[]")).toBeNull();
    expect(lerDesfazer("{}")).toBeNull();
  });

  test("tipo desconhecido: nada", () => {
    expect(adulterado((d) => { d.tipo = "refazer"; })).toBeNull();
  });

  test("id que não é inteiro positivo: nada", () => {
    expect(adulterado((d) => { d.id = "50"; })).toBeNull();
    expect(adulterado((d) => { d.id = 1.5; })).toBeNull();
    expect(adulterado((d) => { d.id = 0; })).toBeNull();
  });

  test("dia fora do formato ou data que não existe: nada", () => {
    expect(adulterado((d) => { d.dia = "01/01/2099"; })).toBeNull();
    expect(adulterado((d) => { d.dia = "2099-02-30"; })).toBeNull();
  });

  test("antes ou depois que não é lista: nada", () => {
    expect(adulterado((d) => { d.antes = "tudo"; })).toBeNull();
    expect(adulterado((d) => { d.depois = null; })).toBeNull();
  });

  test("retrato que não é objeto: nada", () => {
    expect(adulterado((d) => { d.antes[0] = null; })).toBeNull();
  });

  test("nome vazio ou só com espaços: nada", () => {
    expect(adulterado((d) => { d.antes[0].nome = ""; })).toBeNull();
    expect(adulterado((d) => { d.antes[0].nome = "   "; })).toBeNull();
  });

  test("música que não é texto nem nula: nada", () => {
    expect(adulterado((d) => { d.antes[0].musica = 7; })).toBeNull();
  });

  test("início fora do formato do banco: nada", () => {
    expect(adulterado((d) => { d.antes[0].inicio = "2099-01-01T09:05"; })).toBeNull();
    expect(adulterado((d) => { d.antes[0].inicio = "09:05"; })).toBeNull();
  });

  test("data ou hora que não existe: nada", () => {
    expect(adulterado((d) => { d.antes[0].fim = "2099-02-30 10:00:00"; })).toBeNull();
    expect(adulterado((d) => { d.antes[0].fim = "2099-01-01 25:00:00"; })).toBeNull();
  });

  test("início igual ao fim ou depois dele: nada", () => {
    expect(adulterado((d) => { d.antes[0].fim = d.antes[0].inicio; })).toBeNull();
    expect(adulterado((d) => { d.antes[0].fim = "2099-01-01 08:00:00"; })).toBeNull();
  });

  test("id de momento repetido na mesma lista: nada", () => {
    expect(adulterado((d) => { d.antes[1].id = d.antes[0].id; })).toBeNull();
  });

  test("inserção em que o momento novo já estava no antes: nada", () => {
    expect(adulterado((d) => { d.id = 1; })).toBeNull();
  });

  test("inserção em que o depois traz outro momento além do novo: nada", () => {
    expect(
      adulterado((d) => {
        d.depois.push({ ...d.depois[0], id: 77 });
      }),
    ).toBeNull();
  });

  test("exclusão em que o momento excluído continua no depois: nada", () => {
    const { desfazer } = excluir(diaGravado(), 2);
    expect(
      adulterado((d) => {
        d.depois.push(d.antes.find((x: { id: number }) => x.id === 2));
      }, desfazer as Desfazer),
    ).toBeNull();
  });

  test("edição com momentos diferentes no antes e no depois: nada", () => {
    const { desfazer } = editar(
      diaGravado(),
      { id: 2, horaInicio: "10:50", horaFim: "11:50" },
      "Momento C",
      "Música C",
    );
    expect(adulterado((d) => { d.depois[0].id = 77; }, desfazer as Desfazer)).toBeNull();
    expect(adulterado((d) => { d.id = 77; }, desfazer as Desfazer)).toBeNull();
  });

  test("antes igual ao depois (nada a desfazer): nada", () => {
    const { desfazer } = editar(
      diaGravado(),
      { id: 2, horaInicio: "10:50", horaFim: "11:50" },
      "Momento C",
      "Música C",
    );
    expect(adulterado((d) => { d.depois = d.antes; }, desfazer as Desfazer)).toBeNull();
  });

  test("campo desconhecido não passa adiante", () => {
    const lido = adulterado((d) => {
      d.extra = "x";
      d.antes[0].retiro_id = 999;
    });
    expect(lido).toEqual(daInsercao());
  });
});

describe("ehHora: só hora que existe, no formato HH:MM", () => {
  test("00:00 e 23:59 valem", () => {
    expect(ehHora("00:00")).toBe(true);
    expect(ehHora("23:59")).toBe(true);
  });

  test("24:00, 25:00 e 10:60 não existem", () => {
    expect(ehHora("24:00")).toBe(false);
    expect(ehHora("25:00")).toBe(false);
    expect(ehHora("10:60")).toBe(false);
  });

  test("fora do formato não vale", () => {
    expect(ehHora("9:05")).toBe(false);
    expect(ehHora("09:05:00")).toBe(false);
    expect(ehHora("")).toBe(false);
  });

  test("hora que não existe não mostra duração, nem na edição nem no momento novo", () => {
    expect(duracaoDaEdicao(m(1, "Momento C", "10:40", "11:40"), "10:40", "25:99")).toBeNull();
    expect(previaDoNovo("2099-01-01", diaBase(), "14:00", "25:99").duracao).toBeNull();
    expect(previaDoNovo("2099-01-01", diaBase(), "25:99", "14:00")).toEqual({
      duracao: null,
      madrugada: null,
    });
  });
});

describe("momento novo: o dia tem que ser um dia lógico do retiro", () => {
  const RECUSA_DO_DIA =
    "Nada foi salvo. Esse dia não está mais nas datas do retiro. As abas mostram os dias de agora.";

  test("dia que saiu das datas do retiro (mudadas em outra aba): recusa, sem gravar momento fora das abas", () => {
    expect(
      planejarInsercao(diaBase(), ["2099-01-02", "2099-01-03"], novo("Momento B", "14:00", "14:30")),
    ).toEqual({ ok: false, erro: RECUSA_DO_DIA, tipo: "dia-fora" });
  });

  test("dia vazio ou fora do formato: a mesma recusa, sem estourar", () => {
    const pedido = (dia: string) =>
      planejarInsercao(diaBase(), DIAS, { ...novo("Momento B", "14:00", "14:30"), dia });
    expect(pedido("")).toEqual({ ok: false, erro: RECUSA_DO_DIA, tipo: "dia-fora" });
    expect(pedido("null")).toEqual({ ok: false, erro: RECUSA_DO_DIA, tipo: "dia-fora" });
  });
});

describe("desfazer forjado: o antes tem que ser o de uma ação de verdade", () => {
  type Acao = { banco: MomentoGravado[]; desfazer: Desfazer | null };

  // O desfazer de uma ação de verdade com o `antes` adulterado, como chegaria
  // de um navegador mexido. O banco continua igual ao `depois`.
  const forjado = (acao: Acao, mexe: (antes: Desfazer["antes"]) => void) => {
    const copia: Desfazer = JSON.parse(JSON.stringify(acao.desfazer));
    mexe(copia.antes);
    return planejarDesfazer(acao.banco, DIAS, lerDesfazer(JSON.stringify(copia)));
  };
  const doId = (antes: Desfazer["antes"], id: number) => {
    const retrato = antes.find((x) => x.id === id);
    if (!retrato) throw new Error(`sem o momento ${id}`);
    return retrato;
  };
  const insercao = () =>
    inserir(diaGravado(), { nome: "Momento B", horaInicio: "10:05", horaFim: "10:50" });
  const recusa = { ok: false, erro: RECUSA_DO_DESFAZER, tipo: "desfazer" };

  test("sem adulterar, o desfazer vale (controle)", () => {
    expect(forjado(insercao(), () => {}).ok).toBe(true);
  });

  test("antes com o nome de um momento que a ação não tocou trocado: recusa", () => {
    expect(
      forjado(insercao(), (antes) => {
        doId(antes, 3).nome = "Outro nome";
      }),
    ).toEqual(recusa);
  });

  test("antes com a música de um momento que a ação não tocou trocada: recusa", () => {
    expect(
      forjado(insercao(), (antes) => {
        doId(antes, 3).musica = "Outra música";
      }),
    ).toEqual(recusa);
  });

  test("antes com um seguinte em horário que a ação não explica: recusa", () => {
    expect(
      forjado(insercao(), (antes) => {
        doId(antes, 4).fim = "2099-01-01 13:45:00";
      }),
    ).toEqual(recusa);
  });

  test("exclusão forjada, com os seguintes do antes já no horário de agora: recusa", () => {
    const acao = excluir(diaGravado(), 2);
    expect(
      forjado(acao, (antes) => {
        for (const agora of acao.banco) {
          doId(antes, agora.id).inicio = agora.inicio;
          doId(antes, agora.id).fim = agora.fim;
        }
      }),
    ).toEqual(recusa);
  });

  test("edição forjada, com o antes pondo o momento antes do anterior: recusa", () => {
    const acao = editar(
      diaGravado(),
      { id: 2, horaInicio: "10:50", horaFim: "11:50" },
      "Momento C",
      "Música C",
    );
    expect(
      forjado(acao, (antes) => {
        doId(antes, 2).inicio = "2099-01-01 08:00:00";
      }),
    ).toEqual(recusa);
  });

  test("edição forjada, com outro horário num momento que a edição não tocou: recusa", () => {
    const acao = editar(
      diaGravado(),
      { id: 4, horaInicio: "12:10", horaFim: "13:30" },
      "Momento E",
      null,
    );
    expect(
      forjado(acao, (antes) => {
        doId(antes, 1).inicio = "2099-01-01 00:05:00";
        doId(antes, 1).fim = "2099-01-01 20:05:00";
      }),
    ).toEqual(recusa);
  });
});

describe("desfazer na virada da meia-noite: a ação refeita dá o mesmo dia", () => {
  const noite = () => [
    g(1, "Momento Y", "19:00", "23:30"),
    g(2, "Momento Z", "23:30", "+00:10"),
    g(3, "Momento W", "+00:10", "+01:00"),
  ];

  test("edição que empurra os seguintes para depois da meia-noite: desfazer devolve o dia idêntico", () => {
    const antes = noite();
    const { banco, desfazer } = editar(
      antes,
      { id: 1, horaInicio: "19:00", horaFim: "23:55" },
      "Momento Y",
      null,
    );
    expect(banco.find((x) => x.id === 2)?.inicio).toBe("2099-01-01 23:55:00");
    expect(desfeito(banco, desfazer)).toEqual(antes);
  });

  test("momento da madrugada editado para antes da meia-noite: desfazer devolve o dia idêntico", () => {
    const antes = noite();
    const { banco, desfazer } = editar(
      antes,
      { id: 3, horaInicio: "23:50", horaFim: "00:40" },
      "Momento W",
      null,
    );
    expect(banco.find((x) => x.id === 3)?.inicio).toBe("2099-01-01 23:50:00");
    expect(desfeito(banco, desfazer)).toEqual(antes);
  });

  test("inserção em choque na madrugada: desfazer devolve o dia idêntico", () => {
    const antes = noite();
    const { banco, desfazer } = inserir(antes, {
      nome: "Momento M",
      horaInicio: "00:30",
      horaFim: "01:10",
    });
    expect(banco.find((x) => x.id === 50)?.inicio).toBe("2099-01-02 00:30:00");
    expect(desfeito(banco, desfazer)).toEqual(antes);
  });

  test("exclusão do momento que vira a meia-noite: desfazer devolve o dia", () => {
    const antes = noite();
    const { banco, desfazer } = excluir(antes, 2);
    expect(desfeito(banco, desfazer, 99)).toEqual(
      antes.map((x) => (x.id === 2 ? { ...x, id: 99 } : x)),
    );
  });
});

// Limite conhecido do desfazer: ele confere o estado do dia e as travas do
// formulário, mas não é assinado. Dentro dessas travas, o que a própria ação
// mudou vem do envio. Estes testes registram até onde vai um envio montado à
// mão por quem já entra no admin.
describe("desfazer montado à mão: limite conhecido, dentro das travas do formulário", () => {
  const montado = (
    acao: { banco: MomentoGravado[]; desfazer: Desfazer | null },
    mexe: (antes: Desfazer["antes"]) => void,
  ) => {
    const copia: Desfazer = JSON.parse(JSON.stringify(acao.desfazer));
    mexe(copia.antes);
    return valido(planejarDesfazer(acao.banco, DIAS, lerDesfazer(JSON.stringify(copia))));
  };
  const doId = (antes: Desfazer["antes"], id: number) => {
    const retrato = antes.find((x) => x.id === id);
    if (!retrato) throw new Error(`sem o momento ${id}`);
    return retrato;
  };

  test("edição: o nome e a música que voltam para o momento editado são os do envio", () => {
    const acao = editar(
      diaGravado(),
      { id: 4, horaInicio: "12:10", horaFim: "13:30" },
      "Momento E",
      null,
    );
    const plano = montado(acao, (antes) => {
      doId(antes, 4).nome = "Nome montado";
      doId(antes, 4).musica = "Música montada";
    });
    expect(plano.atualizar).toEqual([
      {
        id: 4,
        nome: "Nome montado",
        musica: "Música montada",
        inicio: "2099-01-01 12:10:00",
        fim: "2099-01-01 13:00:00",
        ...NA_FILA,
      },
    ]);
  });

  test("exclusão: o momento que volta é o do envio", () => {
    const acao = excluir(diaGravado(), 4);
    const plano = montado(acao, (antes) => {
      doId(antes, 4).nome = "Nome montado";
      doId(antes, 4).fim = "2099-01-01 13:45:00";
    });
    expect(plano.inserir).toEqual({
      nome: "Nome montado",
      musica: null,
      inicio: "2099-01-01 12:10:00",
      fim: "2099-01-01 13:45:00",
      ...NA_FILA,
    });
  });

  test("inserção com corte: o fim que volta para o momento cortado é o do envio", () => {
    const acao = inserir(diaGravado(), {
      nome: "Momento B",
      horaInicio: "10:05",
      horaFim: "10:50",
    });
    const plano = montado(acao, (antes) => {
      doId(antes, 1).fim = "2099-01-01 10:30:00";
    });
    expect(plano.atualizar.find((x) => x.id === 1)?.fim).toBe("2099-01-01 10:30:00");
  });
});

describe("desfazer: o que volta passa pelas travas do formulário", () => {
  const montado = (
    acao: { banco: MomentoGravado[]; desfazer: Desfazer | null },
    mexe: (antes: Desfazer["antes"]) => void,
  ) => {
    const copia: Desfazer = JSON.parse(JSON.stringify(acao.desfazer));
    mexe(copia.antes);
    return planejarDesfazer(acao.banco, DIAS, lerDesfazer(JSON.stringify(copia)));
  };
  const doId = (antes: Desfazer["antes"], id: number) => {
    const retrato = antes.find((x) => x.id === id);
    if (!retrato) throw new Error(`sem o momento ${id}`);
    return retrato;
  };
  const edicaoDoUltimo = () =>
    editar(diaGravado(), { id: 4, horaInicio: "12:10", horaFim: "13:30" }, "Momento E", null);

  test("momento que voltaria virando o dia com mais de 12 h: recusa, com a duração e as horas", () => {
    expect(
      montado(edicaoDoUltimo(), (antes) => {
        doId(antes, 4).inicio = "2099-01-01 20:40:00";
        doId(antes, 4).fim = "2099-01-02 20:10:00";
      }),
    ).toEqual({
      ok: false,
      tipo: "desfazer",
      erro: "Nada foi desfeito. Momento E ficaria com 23 h 30 min, das 20:40 às 20:10 do dia seguinte.",
    });
  });

  test("momento que voltaria começando depois da data seguinte à do dia lógico: recusa, com a data", () => {
    expect(
      montado(excluir(diaGravado(), 4), (antes) => {
        doId(antes, 4).inicio = "2099-01-03 12:10:00";
        doId(antes, 4).fim = "2099-01-03 13:00:00";
      }),
    ).toEqual({
      ok: false,
      tipo: "desfazer",
      erro: "Nada foi desfeito. Momento E começaria em 03/01, fora deste dia.",
    });
  });

  test("momento que voltaria começando antes da data do dia lógico: recusa, com a data", () => {
    const soUm = [g(1, "Momento A", "09:05", "10:40")];
    expect(
      montado(excluir(soUm, 1), (antes) => {
        doId(antes, 1).inicio = "2098-12-31 23:00:00";
        doId(antes, 1).fim = "2098-12-31 23:30:00";
      }),
    ).toEqual({
      ok: false,
      tipo: "desfazer",
      erro: "Nada foi desfeito. Momento A começaria em 31/12, fora deste dia.",
    });
  });

  test("momento que voltaria na madrugada da data seguinte, com menos de 12 h: vale", () => {
    const plano = montado(excluir(diaGravado(), 4), (antes) => {
      doId(antes, 4).inicio = "2099-01-02 00:30:00";
      doId(antes, 4).fim = "2099-01-02 01:10:00";
    });
    expect(plano.ok).toBe(true);
  });

  test("momento que voltaria virando o dia com 12 h exatas: vale", () => {
    const plano = montado(excluir(diaGravado(), 4), (antes) => {
      doId(antes, 4).inicio = "2099-01-01 20:00:00";
      doId(antes, 4).fim = "2099-01-02 08:00:00";
    });
    expect(plano.ok).toBe(true);
  });

  test("a trava olha só o que o desfazer grava: momento antigo fora dela, que a ação não tocou, não impede", () => {
    // um momento de 13 h virando o dia, cadastrado antes da regra das 12 h
    const antes = [
      g(1, "Momento A", "09:05", "10:40"),
      g(2, "Momento C", "10:40", "11:40"),
      g(3, "Momento V", "19:00", "+08:00"),
    ];
    const { banco, desfazer } = editar(
      antes,
      { id: 1, horaInicio: "09:05", horaFim: "10:40" },
      "Momento A2",
      null,
    );
    expect(desfeito(banco, desfazer)).toEqual(antes);
  });
});

describe("exclusão de momento com foto colocada à mão", () => {
  const plano = (momentos: MomentoCorrente[], id: number) => {
    const feito = planejarExclusao(momentos, id);
    if (!feito.ok) throw new Error(feito.erro);
    return feito;
  };
  const aMao = (fotos: number, videos: number) => ({ fotos, videos, dias: ["Dia 2"] });

  test("5 fotos à mão: a confirmação diz quantas vão para o dia e que o Desfazer não devolve", () => {
    expect(linhaFotosAMao("Momento C", aMao(5, 0))).toBe(
      "As 5 fotos colocadas à mão em Momento C passam para o Dia 2, sem momento. Desfazer a exclusão traz Momento C de volta, mas não essas fotos: elas continuam no Dia 2.",
    );
  });

  test("uma foto só", () => {
    expect(linhaFotosAMao("Momento C", aMao(1, 0))).toBe(
      "A foto colocada à mão em Momento C passa para o Dia 2, sem momento. Desfazer a exclusão traz Momento C de volta, mas não essa foto: ela continua no Dia 2.",
    );
  });

  test("só vídeos", () => {
    expect(linhaFotosAMao("Momento C", aMao(0, 2))).toBe(
      "Os 2 vídeos colocados à mão em Momento C passam para o Dia 2, sem momento. Desfazer a exclusão traz Momento C de volta, mas não esses vídeos: eles continuam no Dia 2.",
    );
    expect(linhaFotosAMao("Momento C", aMao(0, 1))).toBe(
      "O vídeo colocado à mão em Momento C passa para o Dia 2, sem momento. Desfazer a exclusão traz Momento C de volta, mas não esse vídeo: ele continua no Dia 2.",
    );
  });

  test("fotos e vídeos juntos", () => {
    expect(linhaFotosAMao("Momento C", aMao(3, 2))).toBe(
      "As 3 fotos e os 2 vídeos colocados à mão em Momento C passam para o Dia 2, sem momento. Desfazer a exclusão traz Momento C de volta, mas não esses arquivos: eles continuam no Dia 2.",
    );
    expect(linhaFotosAMao("Momento C", aMao(1, 1))).toBe(
      "A foto e o vídeo colocados à mão em Momento C passam para o Dia 2, sem momento. Desfazer a exclusão traz Momento C de volta, mas não esses arquivos: eles continuam no Dia 2.",
    );
  });

  test("pré-retiro como destino", () => {
    expect(linhaFotosAMao("Momento C", { fotos: 2, videos: 0, dias: ["Pré-retiro"] })).toBe(
      "As 2 fotos colocadas à mão em Momento C passam para o Pré-retiro, sem momento. Desfazer a exclusão traz Momento C de volta, mas não essas fotos: elas continuam no Pré-retiro.",
    );
  });

  test("fotos à mão guardadas em dias diferentes: a confirmação diz todos os dias", () => {
    expect(
      linhaFotosAMao("Momento C", { fotos: 3, videos: 0, dias: ["Dia 2", "Dia 3"] }),
    ).toBe(
      "As 3 fotos colocadas à mão em Momento C passam para o Dia 2 e o Dia 3, sem momento. Desfazer a exclusão traz Momento C de volta, mas não essas fotos: elas continuam no Dia 2 e no Dia 3.",
    );
    expect(
      linhaFotosAMao("Momento C", {
        fotos: 4,
        videos: 1,
        dias: ["Pré-retiro", "Dia 2", "Dia 3"],
      }),
    ).toBe(
      "As 4 fotos e o vídeo colocados à mão em Momento C passam para o Pré-retiro, o Dia 2 e o Dia 3, sem momento. Desfazer a exclusão traz Momento C de volta, mas não esses arquivos: eles continuam no Pré-retiro, no Dia 2 e no Dia 3.",
    );
  });

  test("o dia de destino mudou depois de o modal abrir: a exclusão é recusada", () => {
    const p = plano(diaBase(), 2);
    const visto = assinaturaDaExclusao(p, { fotos: 5, videos: 0, dias: ["Dia 2"] });
    expect(
      decidirExclusao(p, visto, { fotos: 5, videos: 0, dias: ["Dia 2", "Dia 3"] }),
    ).toBe("recusar");
  });

  test("momento sem foto à mão: a confirmação não ganha linha", () => {
    expect(linhaFotosAMao("Momento C", null)).toBeNull();
    expect(linhaFotosAMao("Momento C", aMao(0, 0))).toBeNull();
  });

  test("sem foto à mão, a marca da confirmação é a mesma de antes", () => {
    const p = plano(diaBase(), 2);
    expect(assinaturaDaExclusao(p, null)).toBe(assinaturaDaExclusao(p));
    expect(assinaturaDaExclusao(p, aMao(0, 0))).toBe(assinaturaDaExclusao(p));
  });

  test("a contagem mudou depois de o modal abrir: a exclusão é recusada", () => {
    const p = plano(diaBase(), 2);
    const visto = assinaturaDaExclusao(p, aMao(5, 0));
    expect(decidirExclusao(p, visto, aMao(5, 0))).toBe("gravar");
    expect(decidirExclusao(p, visto, aMao(6, 0))).toBe("recusar");
    expect(decidirExclusao(p, visto, aMao(5, 1))).toBe("recusar");
    expect(decidirExclusao(p, visto, null)).toBe("recusar");
  });

  test("alguém subiu foto à mão com o modal aberto sem linha: a exclusão é recusada", () => {
    const p = plano(diaBase(), 2);
    expect(decidirExclusao(p, assinaturaDaExclusao(p), aMao(1, 0))).toBe("recusar");
  });
});

// Decisão do Pedro em 19/12/2026: desfazer a criação de um momento que já
// recebeu foto à mão tirava o momento sem a confirmação que o "Excluir" mostra.
// Passa a ser recusado, apontando o "Excluir".
describe("planejarDesfazer: criação de momento que já tem foto à mão", () => {
  const aMao = (fotos: number, videos: number) => ({
    fotos,
    videos,
    dias: ["Dia 1"],
  });
  const depoisDaInsercao = () =>
    inserir(diaGravado(), {
      nome: "Momento B",
      horaInicio: "10:05",
      horaFim: "10:50",
    });

  test("3 fotos à mão no momento criado: nada é desfeito, e a recusa manda usar Excluir", () => {
    const { banco, desfazer } = depoisDaInsercao();
    expect(planejarDesfazer(banco, DIAS, desfazer, aMao(3, 0))).toEqual({
      ok: false,
      tipo: "desfazer",
      erro:
        "Nada foi desfeito. Momento B já tem 3 fotos colocadas à mão. " +
        "Para tirar Momento B, use Excluir, que mostra o que acontece com elas.",
    });
  });

  test("1 foto à mão: a frase fica no singular e termina em com ela", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const plano = planejarDesfazer(banco, DIAS, desfazer, aMao(1, 0));
    expect(plano.ok).toBe(false);
    if (plano.ok) return;
    expect(plano.erro).toBe(
      "Nada foi desfeito. Momento B já tem 1 foto colocada à mão. " +
        "Para tirar Momento B, use Excluir, que mostra o que acontece com ela.",
    );
  });

  test("1 vídeo à mão: a frase fala de vídeo e termina em com ele", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const plano = planejarDesfazer(banco, DIAS, desfazer, aMao(0, 1));
    expect(plano.ok).toBe(false);
    if (plano.ok) return;
    expect(plano.erro).toBe(
      "Nada foi desfeito. Momento B já tem 1 vídeo colocado à mão. " +
        "Para tirar Momento B, use Excluir, que mostra o que acontece com ele.",
    );
  });

  test("2 fotos e 1 vídeo à mão: a frase junta os dois e termina em com eles", () => {
    const { banco, desfazer } = depoisDaInsercao();
    const plano = planejarDesfazer(banco, DIAS, desfazer, aMao(2, 1));
    expect(plano.ok).toBe(false);
    if (plano.ok) return;
    expect(plano.erro).toBe(
      "Nada foi desfeito. Momento B já tem 2 fotos e 1 vídeo colocados à mão. " +
        "Para tirar Momento B, use Excluir, que mostra o que acontece com eles.",
    );
  });

  test("momento criado sem foto à mão: o desfazer grava normalmente", () => {
    const { banco, desfazer } = depoisDaInsercao();
    expect(planejarDesfazer(banco, DIAS, desfazer, null).ok).toBe(true);
    expect(planejarDesfazer(banco, DIAS, desfazer, aMao(0, 0)).ok).toBe(true);
  });

  test("edição de momento com foto à mão: a recusa não se aplica, e o desfazer grava", () => {
    const { banco, desfazer } = editar(
      diaGravado(),
      { id: 2, horaInicio: "10:40", horaFim: "11:10" },
      "Momento C",
      "Música C",
    );
    expect(planejarDesfazer(banco, DIAS, desfazer, aMao(3, 0)).ok).toBe(true);
  });

  test("exclusão de momento que tinha foto à mão: a recusa não se aplica, e o desfazer grava", () => {
    const { banco, desfazer } = excluir(diaGravado(), 2);
    expect(planejarDesfazer(banco, DIAS, desfazer, aMao(3, 0)).ok).toBe(true);
  });
});

describe("previaDaEdicao: a duração e a frase da meia-noite de quem já existe", () => {
  const madrugada = {
    dia: "2099-01-01",
    inicio: "2099-01-02 00:00:00",
    fim: "2099-01-02 00:45:00",
  };

  test("começa depois da meia-noite: a frase diz a data", () => {
    expect(previaDaEdicao(madrugada, "00:00", "00:45")).toEqual({
      duracao: "45 min",
      madrugada: "Começa em 02/01, depois da meia-noite.",
    });
  });

  test("o início mudado para 23:50 volta para a data do dia, e a frase some", () => {
    expect(previaDaEdicao(madrugada, "23:50", "00:45")).toEqual({
      duracao: "55 min",
      madrugada: null,
    });
  });

  test("sem a hora de início, ou com ela pela metade, a frase não chuta uma data", () => {
    for (const inicio of ["", "0:30"]) {
      expect(previaDaEdicao(madrugada, inicio, "00:45")).toEqual({
        duracao: null,
        madrugada: null,
      });
    }
  });
});

describe("textoDoEfeito: o que vai mudar, antes de salvar", () => {
  const efeito = (id: number, horaInicio: string, horaFim: string) => {
    const plano = planejarEdicao(retiro(), { id, horaInicio, horaFim });
    if (!plano.ok) throw new Error(plano.erro);
    return textoDoEfeito(retiro(), plano);
  };

  test("com três ou mais, o primeiro que anda, quantos vão atrás e quanto", () => {
    expect(efeito(26, "11:05", "11:35")).toBe(
      "Caça ao tesouro vai para 11:35, e os 16 momentos seguintes andam 10 min.",
    );
  });

  test("com um ou dois, a hora nova de cada um", () => {
    expect(efeito(42, "23:00", "00:10")).toBe("Chá da madrugada vai para 00:10.");
    expect(efeito(41, "22:10", "23:10")).toBe(
      "Luau vai para 23:10 e Chá da madrugada para 00:10.",
    );
  });

  test("quando o dia encurta, volta", () => {
    expect(efeito(26, "11:05", "11:15")).toBe(
      "Caça ao tesouro volta para 11:15, e os 16 momentos seguintes voltam 10 min.",
    );
    expect(efeito(41, "22:10", "22:50")).toBe(
      "Luau volta para 22:50 e Chá da madrugada para 23:50.",
    );
    expect(efeito(42, "23:00", "23:50")).toBe("Chá da madrugada volta para 23:50.");
  });

  test("quem termina em outra hora vem antes de quem anda, com a duração que fica", () => {
    expect(efeito(24, "09:50", "10:30")).toBe(
      "Corrida de sacos passa a terminar 09:50 e fica com 35 min.",
    );
    expect(efeito(24, "09:50", "10:40")).toBe(
      "Corrida de sacos passa a terminar 09:50 e fica com 35 min. Oficina de pipas vai para 10:40, e os 18 momentos seguintes andam 10 min.",
    );
  });

  test("sem mudança em mais ninguém, não há frase", () => {
    expect(efeito(26, "11:05", "11:25")).toBeNull();
    expect(efeito(43, "00:00", "00:30")).toBeNull();
  });
});

// Arrastar um momento, como a rota grava: o plano, o banco depois e o desfazer que
// vai no aviso.
function ordenar(antes: MomentoGravado[], ordem: Ordem) {
  const plano = valido(planejarOrdem(filaDe(antes), ordem));
  return {
    plano,
    banco: comMudancas(antes, plano.mudancas),
    desfazer: registrarDesfazer(antes, { tipo: "ordem", id: ordem.id }, plano.mudancas),
  };
}

// Quem mudou de hora, como se lê: "Futebol 13:40 a 14:20".
const quemMudou = (antes: MomentoGravado[], depois: MomentoGravado[]) =>
  depois
    .filter((x) => {
      const era = antes.find((y) => y.id === x.id);
      return era?.inicio !== x.inicio || era.fim !== x.fim;
    })
    .sort(porInicio)
    .map((x) => `${x.nome} ${x.inicio.slice(11, 16)} a ${x.fim.slice(11, 16)}`);

describe("planejarOrdem: arrastar troca a ordem", () => {
  const PIQUENIQUE = 28;
  const OFICINA_DE_CARTAS = 30;
  const FUTEBOL = 31;
  const CABO_DE_GUERRA = 32;
  const PINTURA = 33;
  const BINGO = 34;
  const TRILHA_CURTA = 35;
  const LUAU = 42;
  const CHA = 43;

  test("Futebol para antes de Horta: começa às 13:40, os dois do caminho andam 40 min, e ninguém mais muda", () => {
    const { banco } = ordenar(retiro(), { id: FUTEBOL, depoisDe: PIQUENIQUE });
    expect(quemMudou(retiro(), banco)).toEqual([
      "Futebol 13:40 a 14:20",
      "Horta 14:20 a 14:50",
      "Oficina de cartas 14:50 a 15:45",
    ]);
  });

  test("Piquenique para depois de Oficina de cartas: termina às 15:05, e os dois do caminho voltam 1 h 15 min", () => {
    const { banco } = ordenar(retiro(), { id: PIQUENIQUE, depoisDe: OFICINA_DE_CARTAS });
    expect(quemMudou(retiro(), banco)).toEqual([
      "Horta 12:25 a 12:55",
      "Oficina de cartas 12:55 a 13:50",
      "Piquenique 13:50 a 15:05",
    ]);
  });

  test("para o começo do dia", () => {
    const { banco } = ordenar(retiro(), { id: 23, depoisDe: null });
    expect(quemMudou(retiro(), banco)).toEqual([
      "Corrida de sacos 08:00 a 08:25",
      "Alongamento 08:25 a 08:55",
      "Gincana 08:55 a 09:40",
    ]);
  });

  test("um horário vago no caminho fica do mesmo tamanho, subindo e descendo", () => {
    // das 16:05 às 16:30, entre Cabo de guerra e Pintura em tecido
    const vagos = (momentos: MomentoGravado[]) =>
      calcularAvisos(momentos.filter((x) => x.dia === SABADO).sort(porInicio)).map(
        (x) => `${x.entre[0]}, ${x.de.slice(11, 16)} a ${x.ate.slice(11, 16)}`,
      );
    expect(vagos(retiro())).toEqual(["Cabo de guerra, 16:05 a 16:30"]);
    const bingo = ordenar(retiro(), { id: BINGO, depoisDe: FUTEBOL });
    expect(vagos(bingo.banco)).toEqual(["Cabo de guerra, 16:35 a 17:00"]);
    const futebol = ordenar(retiro(), { id: FUTEBOL, depoisDe: BINGO });
    expect(vagos(futebol.banco)).toEqual(["Cabo de guerra, 15:25 a 15:50"]);
  });

  test("Cabo de guerra para depois de Pintura em tecido, e de volta à mão: fica das 16:10 às 16:30", () => {
    const desceu = ordenar(retiro(), { id: CABO_DE_GUERRA, depoisDe: PINTURA });
    const voltou = ordenar(desceu.banco, { id: CABO_DE_GUERRA, depoisDe: FUTEBOL });
    expect(quemMudou(retiro(), voltou.banco)).toEqual(["Cabo de guerra 16:10 a 16:30"]);
  });

  test("por cima da meia-noite: Chá da madrugada antes de Luau continua no sábado, e Luau também", () => {
    const { banco } = ordenar(retiro(), { id: CHA, depoisDe: 41 });
    expect(quemMudou(retiro(), banco)).toEqual([
      "Chá da madrugada 23:00 a 23:45",
      "Luau 23:45 a 00:45",
    ]);
    const luau = banco.find((x) => x.id === LUAU);
    expect(luau).toMatchObject({ dia: SABADO, fim: "2099-05-10 00:45:00" });
  });

  test("solto no mesmo lugar, ninguém muda", () => {
    const { plano, banco } = ordenar(retiro(), { id: FUTEBOL, depoisDe: OFICINA_DE_CARTAS });
    expect(plano.mudancas).toEqual([]);
    expect(quemMudou(retiro(), banco)).toEqual([]);
    const primeiro = ordenar(retiro(), { id: 21, depoisDe: null });
    expect(quemMudou(retiro(), primeiro.banco)).toEqual([]);
  });

  test("o momento ou o vizinho que não está mais no dia: recusa", () => {
    const sumiu = {
      ok: false,
      tipo: "momento-sumiu",
      erro: "Nada foi salvo. Esse momento não está mais no cronograma. A lista mostra o cronograma de agora.",
    };
    expect(planejarOrdem(retiro(), { id: 999, depoisDe: PIQUENIQUE })).toEqual(sumiu);
    expect(planejarOrdem(retiro(), { id: FUTEBOL, depoisDe: 999 })).toEqual(sumiu);
    // o arrastar não atravessa o dia: 11 é da sexta
    expect(planejarOrdem(retiro(), { id: FUTEBOL, depoisDe: 11 })).toEqual(sumiu);
    expect(planejarOrdem(retiro(), { id: FUTEBOL, depoisDe: FUTEBOL })).toEqual(sumiu);
  });

  // Bingo indo até 18:00, em cima de Trilha curta, que começa às 17:50
  const cruzados = () =>
    retiro().map((x) => (x.id === BINGO ? { ...x, fim: `${SABADO} 18:00:00` } : x));
  const cruzamentos = (momentos: MomentoGravado[]) =>
    calcularAvisos(momentos.filter((x) => x.dia === SABADO).sort(porInicio))
      .filter((x) => x.tipo === "sobreposicao")
      .map((x) => textoAvisoDoDia(x));

  test("com dois já cruzados, o arraste de um terceiro mantém o cruzamento entre os dois", () => {
    expect(cruzamentos(cruzados())).toEqual(["Bingo e Trilha curta se cruzam das 17:50 às 18:00."]);
    const { banco } = ordenar(cruzados(), { id: PINTURA, depoisDe: TRILHA_CURTA });
    expect(cruzamentos(banco)).toEqual(["Bingo e Trilha curta se cruzam das 17:00 às 17:10."]);
  });

  test("o arraste de um dos dois cruzados passa o cruzamento, do mesmo tamanho, para outro par", () => {
    const { banco } = ordenar(cruzados(), { id: BINGO, depoisDe: TRILHA_CURTA });
    expect(cruzamentos(banco)).toEqual([
      "Pintura em tecido e Trilha curta se cruzam das 17:10 às 17:20.",
    ]);
  });

  test("com um dentro do outro, a ordem pedida que não fica de pé é recusada, com os dois nomes e as horas", () => {
    // Momento C começa dentro de Momento B e termina depois
    const dia = [
      g(1, "Momento A", "09:50", "10:00"),
      g(2, "Momento B", "10:00", "11:00"),
      g(3, "Momento C", "10:30", "11:30"),
    ];
    // depois de B seria das 10:50 às 11:00, e C, o seguinte, continua às 10:30
    expect(planejarOrdem(dia, { id: 1, depoisDe: 2 })).toEqual({
      ok: false,
      tipo: "ordem",
      erro: "Nada foi salvo. Momento C não pode começar às 10:30: Momento A, o momento anterior, começa às 10:50.",
    });
  });

  test("com dois que começam na mesma hora, o arraste de um terceiro só não vale entre eles", () => {
    const dia = [
      g(2, "Momento B", "10:00", "10:30"),
      g(3, "Momento C", "10:00", "11:00"),
      g(4, "Momento D", "11:00", "11:20"),
      g(1, "Momento A", "11:20", "11:30"),
    ];
    expect(planejarOrdem(dia, { id: 1, depoisDe: 3 }).ok).toBe(true);
    // A também começaria às 10:00 e, pelo id, viria antes de B
    expect(planejarOrdem(dia, { id: 1, depoisDe: 2 })).toEqual({
      ok: false,
      tipo: "ordem",
      erro: "Nada foi salvo. Momento A não pode começar às 10:00: Momento B, o momento anterior, começa às 10:00.",
    });
  });

  test("as travas da corrente valem para quem foi arrastado e para quem está no caminho", () => {
    const dia = [
      g(1, "Momento V", "08:00", "21:00"),
      g(2, "Momento A", "21:00", "+00:30"),
    ];
    const recusa = {
      ok: false,
      tipo: "corrente",
      erro: "Nada foi salvo. Momento V ficaria com 13 h, das 11:30 às 00:30 do dia seguinte.",
    };
    expect(planejarOrdem(dia, { id: 2, depoisDe: null })).toEqual(recusa);
    expect(planejarOrdem(dia, { id: 1, depoisDe: 2 })).toEqual(recusa);
  });
});

describe("o aviso e o Desfazer de quem foi arrastado", () => {
  const DIAS_DO_RETIRO = [PRE, SEXTA, SABADO, DOMINGO];
  const aviso = ({ plano, desfazer }: ReturnType<typeof ordenar>) => {
    if (desfazer === null) throw new Error("a ordem devia ter desfazer");
    return textoAvisoDaAcao(desfazer, plano.resumo);
  };

  test("o aviso diz como ficou quem foi arrastado e quanto os outros andaram ou voltaram", () => {
    expect(aviso(ordenar(retiro(), { id: 31, depoisDe: 28 }))).toBe(
      "Futebol ficou das 13:40 às 14:20. 2 momentos andaram 40 min.",
    );
    expect(aviso(ordenar(retiro(), { id: 42, depoisDe: 43 }))).toBe(
      "Luau ficou das 23:45 às 00:45. 1 momento voltou 1 h.",
    );
  });

  const volta = (banco: MomentoGravado[], desfazer: Desfazer | null) =>
    valido(planejarDesfazer(banco, DIAS_DO_RETIRO, lerDesfazer(JSON.stringify(desfazer))));

  test("o Desfazer diz as horas de antes, com os outros no sentido contrário", () => {
    const { banco, desfazer } = ordenar(retiro(), { id: 31, depoisDe: 28 });
    expect(volta(banco, desfazer).aviso).toBe(
      "Futebol ficou das 15:05 às 15:45. 2 momentos voltaram 40 min.",
    );
  });

  test("qualquer ordem, em qualquer dia, desfeita, devolve o cronograma igual ao de antes", () => {
    let arrastes = 0;
    for (const dia of DIAS_DO_RETIRO) {
      const doDia = retiro().filter((x) => x.dia === dia);
      for (const { id } of doDia) {
        const lugares = [null, ...doDia.map((x) => x.id).filter((x) => x !== id)];
        for (const depoisDe of lugares) {
          const { banco, desfazer } = ordenar(retiro(), { id, depoisDe });
          // o lugar em que já estava não grava nada
          if (desfazer === null) continue;
          arrastes++;
          const { atualizar } = volta(banco, desfazer);
          expect(comMudancas(banco, atualizar)).toEqual(retiro());
        }
      }
    }
    // o pré com 2 momentos, a sexta com 3, o sábado com 23 e o domingo com 2
    expect(arrastes).toBe(2 * 1 + 3 * 2 + 23 * 22 + 2 * 1);
  });

  describe("adulterado no navegador", () => {
    const { banco, desfazer } = ordenar(retiro(), { id: 31, depoisDe: 28 });
    const forjado = (id: number, mexe: Partial<Desfazer["antes"][number]>) => {
      const copia: Desfazer = JSON.parse(JSON.stringify(desfazer));
      Object.assign(copia.antes.find((x) => x.id === id)!, mexe);
      return planejarDesfazer(banco, DIAS_DO_RETIRO, lerDesfazer(JSON.stringify(copia)));
    };
    const recusa = { ok: false, erro: RECUSA_DO_DESFAZER, tipo: "desfazer" };

    test("sem mexer em nada, vale (controle)", () => {
      expect(forjado(31, {}).ok).toBe(true);
    });

    test("arrastar não muda nome nem música, nem de quem foi arrastado: recusa", () => {
      expect(forjado(31, { nome: "Outro nome" })).toEqual(recusa);
      expect(forjado(31, { musica: "Outra música" })).toEqual(recusa);
      expect(forjado(29, { nome: "Outro nome" })).toEqual(recusa);
    });

    test("horas que nenhum arraste explica: recusa", () => {
      expect(forjado(31, { fim: `${SABADO} 15:50:00` })).toEqual(recusa);
      expect(forjado(40, { fim: `${SABADO} 22:00:00` })).toEqual(recusa);
    });
  });
});

describe("assinaturaDaOrdem: a marca do dia que a lista mostrava ao soltar", () => {
  const FUTEBOL = 31;
  const marca = assinaturaDaOrdem(retiro(), FUTEBOL);
  const com = (id: number, mexe: Partial<MomentoGravado>) =>
    assinaturaDaOrdem(
      retiro().map((x) => (x.id === id ? { ...x, ...mexe } : x)),
      FUTEBOL,
    );

  test("qualquer mudança no dia dá outra marca, também longe do caminho", () => {
    expect(com(21, { nome: "Alongamento leve" })).not.toBe(marca);
    expect(com(21, { inicio: `${SABADO} 08:05:00` })).not.toBe(marca);
    expect(com(43, { fim: "2099-05-10 01:00:00" })).not.toBe(marca);
    expect(com(36, { musica: null })).not.toBe(marca);
    expect(assinaturaDaOrdem(retiro().filter((x) => x.id !== 21), FUTEBOL)).not.toBe(marca);
  });

  test("outro dia que muda, ou a ordem em que os momentos chegam, não muda a marca", () => {
    expect(com(51, { nome: "Bom dia, de novo" })).toBe(marca);
    expect(assinaturaDaOrdem(retiro().reverse(), FUTEBOL)).toBe(marca);
  });

  test("com o momento fora do cronograma, nenhuma marca serve", () => {
    const semFutebol = retiro().filter((x) => x.id !== FUTEBOL);
    expect(assinaturaDaOrdem(semFutebol, FUTEBOL)).not.toBe(marca);
  });
});

// O dia inteiro, com quem está do lado (decisões 17 e 23). As contas da corrente recebem só a
// fila, e o desfazer guarda e confere todo mundo.
describe("desfazer com alguém do lado", () => {
  const DATAS = [PRE, SEXTA, SABADO, DOMINGO];
  const PEBOLIM = 60;
  const doDia = (momentos: MomentoGravado[]) => ordenarDoDia(momentos, SABADO);

  test("Pebolim excluído e desfeito: volta do lado, com a mesma escolha das fotos, e a fila não anda", () => {
    for (const recebe of [0, 1] as const) {
      const antes = [...retiro(), pebolim(recebe)];
      const desfazer = registrarDesfazer(antes, { tipo: "exclusao", id: PEBOLIM }, []);
      const plano = valido(planejarDesfazer(retiro(), DATAS, desfazer));
      expect(plano.inserir).toEqual({
        nome: "Pebolim",
        musica: null,
        inicio: `${SABADO} 18:50:00`,
        fim: `${SABADO} 19:30:00`,
        ao_mesmo_tempo: 1,
        recebe_fotos: recebe,
      });
      expect(plano.atualizar).toEqual([]);
    }
  });

  const TRILHA = 35;
  const noSabado = (inicio: string, fim: string) => ({
    inicio: `${SABADO} ${inicio}:00`,
    fim: `${SABADO} ${fim}:00`,
  });
  const retratoDe = (retratos: Desfazer["antes"] | undefined, id: number) =>
    retratos?.find((x) => x.id === id);

  test("o dia atrasou 10 min, e Pebolim andou junto: desfazer traz Pebolim de volta, do lado", () => {
    const antes = [...retiro(), pebolim()];
    const horas = { horaInicio: "17:50", horaFim: "18:45" };
    const plano = valido(planejarEdicao(filaDe(antes), { id: TRILHA, ...horas }));
    const trilha = { id: TRILHA, ...noSabado("17:50", "18:45") };
    const acao = { tipo: "edicao" as const, ...antes.find((x) => x.id === TRILHA)!, ...trilha };
    const desfazer = registrarDesfazer(antes, acao, plano.mudancas);
    const andou = { id: PEBOLIM, ...noSabado("19:00", "19:40") };
    expect(retratoDe(desfazer?.depois, PEBOLIM)).toMatchObject(andou);

    const agora = comMudancas(antes, [trilha, ...plano.mudancas, andou]);
    expect(retratoDe(valido(planejarDesfazer(agora, DATAS, desfazer)).atualizar, PEBOLIM)).toEqual({
      id: PEBOLIM,
      nome: "Pebolim",
      musica: null,
      ...noSabado("18:50", "19:30"),
      ao_mesmo_tempo: 1,
      recebe_fotos: 0,
    });
  });

  test("a hora e a escolha das fotos de Pebolim mudam: desfazer devolve as duas, e só elas", () => {
    const antes = [...retiro(), pebolim(0)];
    const mudado = { ...pebolim(1), ...noSabado("18:55", "19:20") };
    const desfazer = registrarDesfazer(antes, { tipo: "edicao", ...mudado }, []);
    const plano = valido(planejarDesfazer([...retiro(), mudado], DATAS, desfazer));
    expect(plano.atualizar).toEqual([retratoDe(desfazer?.antes, PEBOLIM)]);
    expect(plano.atualizar).toEqual([
      expect.objectContaining({ ...noSabado("18:50", "19:30"), recebe_fotos: 0 }),
    ]);
  });

  test("Pebolim entrou do lado: desfazer tira só Pebolim", () => {
    const desfazer = registrarDesfazer(retiro(), { tipo: "insercao", ...pebolim() }, []);
    const plano = valido(planejarDesfazer([...retiro(), pebolim()], DATAS, desfazer));
    expect(plano).toMatchObject({ excluir: PEBOLIM, inserir: null, atualizar: [] });
  });

  test("arrastar com Pebolim no meio do caminho: o vizinho é o da fila, e desfazer vale", () => {
    const KARAOKE = 36;
    const FANTOCHES = 37;
    const PETECA = 38;
    const antes = [...retiro(), pebolim()];
    const { mudancas } = valido(planejarOrdem(filaDe(antes), { id: PETECA, depoisDe: KARAOKE }));
    const desfazer = registrarDesfazer(antes, { tipo: "ordem", id: PETECA }, mudancas);
    const plano = valido(planejarDesfazer(comMudancas(antes, mudancas), DATAS, desfazer));
    expect(plano.atualizar.map((x) => x.id)).toEqual([FANTOCHES, PETECA]);
  });

  // Um domingo com um momento só na fila e três do lado: Dama cruza com Truco, e Pebolim com
  // Dama, mas não com Truco.
  const HORTA = 29;
  const sozinho = () => [
    { ...retiro().find((x) => x.id === HORTA)!, dia: DOMINGO, ...noDomingo("10:00", "11:30") },
    doLado(61, "Truco", DOMINGO, "10:10", "10:40", 0),
    doLado(62, "Dama", DOMINGO, "10:30", "11:00", 1),
    doLado(63, "Pebolim", DOMINGO, "10:45", "11:15", 1),
  ];
  function noDomingo(inicio: string, fim: string) {
    return { inicio: `${DOMINGO} ${inicio}:00`, fim: `${DOMINGO} ${fim}:00` };
  }

  test("o último da fila sai: Truco e Pebolim viram fila e recebem, Dama fica do lado, e desfazer devolve os três", () => {
    const antes = sozinho();
    const desfazer = registrarDesfazer(antes, { tipo: "exclusao", id: HORTA }, []);
    const colunas = (retratos: Desfazer["antes"] | undefined) =>
      retratos?.map((x) => [x.nome, x.ao_mesmo_tempo, x.recebe_fotos]);
    expect(colunas(desfazer?.depois)).toEqual([
      ["Truco", 0, 1],
      ["Dama", 1, 1],
      ["Pebolim", 0, 1],
    ]);

    const agora = desfazer!.depois.map((x) => ({ ...x, dia: DOMINGO }));
    const plano = valido(planejarDesfazer(agora, DATAS, desfazer));
    expect(plano.inserir?.nome).toBe("Horta");
    // Dama não mudou, então não há o que devolver
    expect(plano.atualizar).toEqual([
      expect.objectContaining({ nome: "Truco", ao_mesmo_tempo: 1, recebe_fotos: 0 }),
      expect.objectContaining({ nome: "Pebolim", ao_mesmo_tempo: 1, recebe_fotos: 1 }),
    ]);
  });

  test("Pebolim mudou de hora em outra aba: desfazer o que a fila fez é recusado", () => {
    const antes = [...retiro(), pebolim()];
    const plano = valido(planejarExclusao(filaDe(antes), 38));
    const desfazer = registrarDesfazer(antes, { tipo: "exclusao", id: 38 }, plano.mudancas);
    const agora = comMudancas(antes, plano.mudancas).filter((x) => x.id !== 38);
    expect(planejarDesfazer(agora, DATAS, desfazer).ok).toBe(true);
    const mexido = comMudancas(agora, [{ id: PEBOLIM, ...noSabado("18:55", "19:30") }]);
    expect(planejarDesfazer(mexido, DATAS, desfazer)).toMatchObject({
      ok: false,
      erro: RECUSA_DO_DESFAZER,
    });
  });

  describe("o desfazer volta do navegador, e é conferido como qualquer formulário", () => {
    const mudado = { ...pebolim(1), ...noSabado("18:55", "19:20") };
    const agora = [...retiro(), mudado];
    const lido = (mexe: (copia: Record<string, Record<string, unknown>[]>) => void) => {
      const acao = { tipo: "edicao" as const, ...mudado };
      const copia = JSON.parse(
        JSON.stringify(registrarDesfazer([...retiro(), pebolim(0)], acao, [])),
      );
      mexe(copia);
      return planejarDesfazer(agora, DATAS, lerDesfazer(JSON.stringify(copia)));
    };
    const recusado = { ok: false, erro: RECUSA_DO_DESFAZER };
    // só no retrato de antes, que é o que o site gravaria
    const eraAssim = (como: Record<string, unknown>) =>
      lido(({ antes }) => Object.assign(antes.find((x) => x.id === PEBOLIM)!, como));

    test("como saiu do site, vale", () => {
      expect(lido(() => {}).ok).toBe(true);
    });

    test("de uma aba aberta antes desta versão, sem as duas colunas: recusado", () => {
      const sem = lido(({ antes, depois }) => {
        for (const x of [...antes, ...depois]) {
          delete x.ao_mesmo_tempo;
          delete x.recebe_fotos;
        }
      });
      expect(sem).toMatchObject(recusado);
    });

    test("com uma coluna que não é 0 nem 1: recusado", () => {
      expect(eraAssim({ ao_mesmo_tempo: 2 })).toMatchObject(recusado);
      expect(eraAssim({ recebe_fotos: "1" })).toMatchObject(recusado);
    });

    test("com alguém da fila que não recebe as fotos: recusado, e não vira erro do banco", () => {
      expect(eraAssim({ ao_mesmo_tempo: 0, recebe_fotos: 0 })).toMatchObject(recusado);
    });

    test("passando Pebolim do lado para a fila: recusado", () => {
      expect(eraAssim({ ao_mesmo_tempo: 0, recebe_fotos: 1 })).toMatchObject(recusado);
    });
  });
});

// As frases de depois de salvar e do desfazer (decisões 21 e 23, casos 7 e 10).
describe("o aviso conta quem está do lado", () => {
  const DATAS = [PRE, SEXTA, SABADO, DOMINGO];
  const horas = (inicio: string, fim: string) => ({
    inicio: `${SABADO} ${inicio}:00`,
    fim: `${SABADO} ${fim}:00`,
  });

  // A frase da ação e a do desfazer, com o banco como a ação o deixou.
  function avisos(
    antes: MomentoGravado[],
    desfazer: Desfazer | null,
    resumo = { terminam: [] as { nome: string; fim: string }[], andaram: 0, minutos: 0 },
  ) {
    const outros = antes.filter((x) => x.dia !== desfazer?.dia);
    const agora = [...outros, ...desfazer!.depois.map((x) => ({ ...x, dia: desfazer!.dia }))];
    const volta = valido(planejarDesfazer(agora, DATAS, desfazer));
    return [textoAvisoDaAcao(desfazer!, resumo), volta.aviso];
  }

  // Trilha curta termina 10 min depois: anda todo o resto do dia.
  function atrasar(lado: MomentoGravado[], nome = "Trilha curta") {
    const antes = [...retiro(), ...lado];
    const plano = valido(
      planejarEdicao(filaDe(antes), { id: 35, horaInicio: "17:50", horaFim: "18:45" }),
    );
    const { inicio, fim, mudancas, resumo } = plano;
    const acao = { ...antes.find((x) => x.id === 35)!, tipo: "edicao" as const, nome, inicio, fim };
    return avisos(antes, registrarDesfazer(antes, acao, mudancas), resumo);
  }

  const DO_LADO = [
    pebolim(),
    doLado(61, "Truco", SABADO, "19:20", "19:40"),
    doLado(62, "Dama", SABADO, "20:00", "20:20"),
    doLado(63, "Ciranda", SABADO, "21:00", "21:20"),
    doLado(64, "Seresta", SABADO, "22:00", "22:20"),
  ];

  test("ninguém do lado: as frases de hoje, sem contar mais ninguém", () => {
    expect(atrasar([])).toEqual([
      "8 momentos andaram 10 min.",
      "8 momentos voltaram 10 min.",
    ]);
  });

  test("um: a hora nova e a quem está preso, sem entrar na conta dos momentos", () => {
    expect(atrasar(DO_LADO.slice(0, 1))).toEqual([
      "8 momentos andaram 10 min. Pebolim foi para 19:00, junto com Karaokê.",
      "8 momentos voltaram 10 min. Pebolim voltou para 18:50, junto com Karaokê.",
    ]);
  });

  test("dois: cada um com a hora e com o seu", () => {
    expect(atrasar(DO_LADO.slice(0, 2))).toEqual([
      "8 momentos andaram 10 min. Pebolim foi para 19:00, junto com Karaokê. Truco foi para 19:30, junto com Fantoches.",
      "8 momentos voltaram 10 min. Pebolim voltou para 18:50, junto com Karaokê. Truco voltou para 19:20, junto com Fantoches.",
    ]);
  });

  test("três: só os nomes", () => {
    expect(atrasar(DO_LADO.slice(0, 3))).toEqual([
      "8 momentos andaram 10 min. Pebolim, Truco e Dama andaram junto.",
      "8 momentos voltaram 10 min. Pebolim, Truco e Dama voltaram junto.",
    ]);
  });

  test("quatro e cinco: dois nomes e quantos mais", () => {
    expect(atrasar(DO_LADO.slice(0, 4))).toEqual([
      "8 momentos andaram 10 min. Pebolim, Truco e mais 2 andaram junto.",
      "8 momentos voltaram 10 min. Pebolim, Truco e mais 2 voltaram junto.",
    ]);
    expect(atrasar(DO_LADO)[0]).toBe(
      "8 momentos andaram 10 min. Pebolim, Truco e mais 3 andaram junto.",
    );
  });

  test("preso a quem mudou de nome e de hora: o nome é o que a lista mostra em cada caso", () => {
    // Karaokê, que ninguém cola antes por causa do horário vago, começa 5 min depois
    const fila = retiro().filter((x) => x.id !== 35);
    const antes = [...fila, pebolim()];
    const { inicio, fim, mudancas, resumo } = valido(
      planejarEdicao(fila, { id: 36, horaInicio: "18:40", horaFim: "19:15" }),
    );
    const karaoke = antes.find((x) => x.id === 36)!;
    const acao = { ...karaoke, tipo: "edicao" as const, nome: "Piada", inicio, fim };
    expect(avisos(antes, registrarDesfazer(antes, acao, mudancas), resumo)).toEqual([
      "Piada ficou das 18:40 às 19:15. Pebolim foi para 18:55, junto com Piada.",
      "Karaokê ficou das 18:35 às 19:15. Pebolim voltou para 18:50, junto com Karaokê.",
    ]);
  });

  const mudarPebolim = (era: MomentoGravado, fica: MomentoGravado) => {
    const antes = [...retiro(), era];
    return avisos(antes, registrarDesfazer(antes, { tipo: "edicao", ...fica }, []));
  };

  test("Pebolim mudou de hora: como ficou, e como estava", () => {
    expect(mudarPebolim(pebolim(), { ...pebolim(), ...horas("19:00", "19:40") })).toEqual([
      "Pebolim ficou das 19:00 às 19:40.",
      "Pebolim ficou das 18:50 às 19:30.",
    ]);
  });

  test("Pebolim mudou de hora e de escolha: conta a hora", () => {
    expect(mudarPebolim(pebolim(0), { ...pebolim(1), ...horas("19:00", "19:40") })[0]).toBe(
      "Pebolim ficou das 19:00 às 19:40.",
    );
  });

  test("Pebolim só mudou de nome: como ficou", () => {
    expect(mudarPebolim(pebolim(), { ...pebolim(), nome: "Truco" })).toEqual([
      "Truco ficou das 18:50 às 19:30.",
      "Pebolim ficou das 18:50 às 19:30.",
    ]);
  });

  test("só a escolha mudou: para onde as fotos vão, e para onde voltam", () => {
    const daFila = "As fotos tiradas entre 18:50 e 19:30 vão para Karaokê e Fantoches.";
    const dePebolim = "As fotos tiradas entre 18:50 e 19:30 vão para Pebolim.";
    expect(mudarPebolim(pebolim(0), pebolim(1))).toEqual([dePebolim, daFila]);
    expect(mudarPebolim(pebolim(1), pebolim(0))).toEqual([daFila, dePebolim]);
  });

  // Truco cabe dentro de Pebolim, e os dois recebem: no horário dele, as fotos são dele
  test("só a escolha mudou, com outro do lado no mesmo horário: uma frase por pedaço", () => {
    const comTruco = (recebe: 0 | 1, doTruco: 0 | 1) => {
      const truco = (r: 0 | 1) => doLado(61, "Truco", SABADO, "18:55", "19:05", r);
      const antes = [...retiro(), pebolim(recebe), truco(doTruco)];
      const fica = { ...truco(doTruco), recebe_fotos: doTruco === 1 ? 0 : 1 } as const;
      return avisos(antes, registrarDesfazer(antes, { tipo: "edicao", ...fica }, []));
    };
    const para = (quem: string) => `As fotos tiradas entre 18:55 e 19:05 vão para ${quem}.`;
    expect(comTruco(1, 1)).toEqual([para("Pebolim"), para("Truco")]);
    expect(comTruco(0, 1)).toEqual([para("Karaokê"), para("Truco")]);
    const antes = [...retiro(), pebolim(0), doLado(61, "Truco", SABADO, "18:55", "19:05", 1)];
    const fica = registrarDesfazer(antes, { tipo: "edicao", ...pebolim(1) }, []);
    expect(avisos(antes, fica)[0]).toBe(
      "As fotos tiradas entre 18:50 e 18:55 vão para Pebolim. As fotos tiradas entre 18:55 e 19:05 vão para Truco. As fotos tiradas entre 19:05 e 19:30 vão para Pebolim.",
    );
  });

  // Truco leva tudo o que Pebolim divide com a fila: a escolha decide só o que sobra fora dela
  test("só a escolha mudou, e ela decide o que sobra fora da fila: conta também esse pedaço", () => {
    const mudar = (inicio: string, recebe: 0 | 1) => {
      const gincana = { ...doLado(1, "Gincana", SABADO, "09:00", "10:00"), ...NA_FILA };
      const truco = doLado(61, "Truco", SABADO, "09:00", "10:00", 1);
      const antes = [gincana, doLado(60, "Pebolim", SABADO, inicio, "11:00", recebe), truco];
      const fica = { ...antes[1], recebe_fotos: recebe === 1 ? 0 : 1 } as const;
      return avisos(antes, registrarDesfazer(antes, { tipo: "edicao", ...fica }, []));
    };
    const para = (de: string, ate: string, quem: string) =>
      `As fotos tiradas entre ${de} e ${ate} vão para ${quem}.`;
    const deTruco = para("09:00", "10:00", "Truco");
    const comPebolim = `${deTruco} ${para("10:00", "11:00", "Pebolim")}`;
    const semPebolim = `${deTruco} ${para("10:00", "11:00", "Geral")}`;
    expect(mudar("09:00", 0)).toEqual([comPebolim, semPebolim]);
    expect(mudar("09:00", 1)).toEqual([semPebolim, comPebolim]);
    expect(mudar("08:00", 0)).toEqual([
      `${para("08:00", "09:00", "Pebolim")} ${comPebolim}`,
      `${para("08:00", "09:00", "Geral")} ${semPebolim}`,
    ]);
  });

  test("só a escolha mudou, sem cruzar com ninguém: Geral e Pebolim", () => {
    const sozinho = (recebe: 0 | 1) => ({ ...pebolim(recebe), ...horas("16:05", "16:30") });
    expect(mudarPebolim(sozinho(0), sozinho(1))).toEqual([
      "As fotos tiradas entre 16:05 e 16:30 vão para Pebolim.",
      "As fotos tiradas entre 16:05 e 16:30 vão para Geral.",
    ]);
  });

  test("Pebolim entrou e saiu: as frases de hoje", () => {
    const com = [...retiro(), pebolim()];
    const entrou = registrarDesfazer(retiro(), { tipo: "insercao", ...pebolim() }, []);
    expect(avisos(retiro(), entrou)).toEqual([
      "Pebolim entrou no cronograma.",
      "Pebolim saiu do cronograma.",
    ]);
    expect(avisos(com, registrarDesfazer(com, { tipo: "exclusao", id: 60 }, []))).toEqual([
      "Pebolim saiu do cronograma.",
      "Pebolim voltou para o cronograma.",
    ]);
  });
});

// A marca do que a janela mostrou inclui todos os que estão do lado naquele dia, com a hora de
// cada um. Sem isso, quem tenta de novo depois de uma resposta perdida grava dois.
describe("a marca da confirmação inclui quem está do lado", () => {
  const DATAS = [PRE, SEXTA, SABADO, DOMINGO];
  const truco = doLado(61, "Truco", SABADO, "19:20", "19:40");
  const maisTarde = { ...truco, fim: `${SABADO} 19:45:00` };
  const choque = valido(
    planejarInsercao(retiro(), DATAS, {
      dia: SABADO,
      nome: "Pebolim",
      horaInicio: "18:50",
      horaFim: "19:30",
    }),
  );
  const exclusao = valido(planejarExclusao(retiro(), 35));

  test("no choque: a de sempre sem ninguém do lado, e outra se alguém entra, sai ou muda de hora", () => {
    const marca = (...conferidos: MomentoGravado[]) =>
      assinaturaDaInsercao({ ...choque, conferidos });
    expect(marca()).toBe(assinaturaDaInsercao(choque));
    expect(new Set([marca(), marca(truco), marca(maisTarde)]).size).toBe(3);
  });

  test("no choque: as duas respostas gravam com a marca de agora, e perguntam de novo com outra", () => {
    const comTruco = { ...choque, conferidos: [truco] };
    const comOsDois = { ...choque, conferidos: [pebolim(), truco] };
    const vista = assinaturaDaInsercao(comTruco);
    for (const resposta of ["sequencia", "ao-mesmo-tempo"]) {
      expect(decidirInsercao(comTruco, resposta, vista)).toBe("gravar");
      expect(decidirInsercao(comOsDois, resposta, vista)).toBe("perguntar");
      expect(decidirInsercao(choque, resposta, vista)).toBe("perguntar");
    }
    expect(decidirInsercao(comTruco, "outra", vista)).toBe("perguntar");
  });

  test("sem choque, a marca de um choque que já passou é recusada", () => {
    const livre = valido(
      planejarInsercao(retiro(), DATAS, {
        dia: SABADO,
        nome: "Pebolim",
        horaInicio: "16:10",
        horaFim: "16:20",
      }),
    );
    expect(decidirInsercao(livre, null, null)).toBe("gravar");
    expect(decidirInsercao(livre, "ao-mesmo-tempo", "[velha]")).toBe("recusar");
  });

  test("na exclusão: o mesmo, junto da conta das fotos à mão", () => {
    const aMao = { fotos: 2, videos: 0, dias: ["Dia 2"] };
    const comTruco = { ...exclusao, conferidos: [truco] };
    const comTrucoMaisTarde = { ...exclusao, conferidos: [maisTarde] };
    const marcas = [
      assinaturaDaExclusao(exclusao),
      assinaturaDaExclusao(comTruco),
      assinaturaDaExclusao(comTrucoMaisTarde),
      assinaturaDaExclusao(exclusao, aMao),
      assinaturaDaExclusao(comTruco, aMao),
    ];
    expect(new Set(marcas).size).toBe(5);
    expect(assinaturaDaExclusao({ ...exclusao, conferidos: [] })).toBe(marcas[0]);
    expect(decidirExclusao(comTruco, marcas[4], aMao)).toBe("gravar");
    expect(decidirExclusao(comTrucoMaisTarde, marcas[4], aMao)).toBe("recusar");
    expect(decidirExclusao(exclusao, marcas[4], aMao)).toBe("recusar");
  });

  test("ao soltar: a hora e a escolha de quem está do lado contam", () => {
    const marca = (...lado: MomentoGravado[]) => assinaturaDaOrdem([...retiro(), ...lado], 36);
    const outro = { ...pebolim(), dia: DOMINGO };
    expect(new Set([marca(), marca(truco), marca(maisTarde)]).size).toBe(3);
    expect(marca(outro)).toBe(marca());
  });
});
