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
  lugarDaRecusa,
  lugarDoAviso,
  lugarDoAvisoDesfeito,
  planejarDesfazer,
  registrarDesfazer,
  assinaturaDaExclusao,
  assinaturaDaInsercao,
  decidirExclusao,
  decidirInsercao,
  ERRO_CONFIRMACAO_VELHA,
  duracaoDaEdicao,
  planejarEdicao,
  planejarExclusao,
  planejarInsercao,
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

// Onde a tela mostra a recusa (Pedro, 19/12/2026): logo abaixo da linha ou do
// formulário "Novo momento" que a causou; no topo, só a que não é de uma linha.
// A decisão é pelo tipo da recusa, nunca pelo texto, que pode mudar.
describe("lugarDaRecusa: a recusa aparece junto de quem a causou", () => {
  test("dado editar o momento 3, com recusa de janela, de ordem ou da corrente, então linha 3", () => {
    expect(lugarDaRecusa("editar", 3, "janela")).toBe(3);
    expect(lugarDaRecusa("editar", 3, "ordem")).toBe(3);
    expect(lugarDaRecusa("editar", 3, "corrente")).toBe(3);
  });

  test("dado editar o momento 3 sem nome ou sem hora, então linha 3", () => {
    expect(lugarDaRecusa("editar", 3, "formulario")).toBe(3);
  });

  test("dado excluir o momento 3, com recusa da corrente ou de confirmação velha, então linha 3", () => {
    expect(lugarDaRecusa("excluir", 3, "corrente")).toBe(3);
    expect(lugarDaRecusa("excluir", 3, "confirmacao-velha")).toBe(3);
  });

  test("dado adicionar, com recusa de janela, da corrente, de confirmação velha ou de formulário, então o formulário novo", () => {
    expect(lugarDaRecusa("adicionar", 0, "janela")).toBe("novo");
    expect(lugarDaRecusa("adicionar", 0, "corrente")).toBe("novo");
    expect(lugarDaRecusa("adicionar", 0, "confirmacao-velha")).toBe("novo");
    expect(lugarDaRecusa("adicionar", 0, "formulario")).toBe("novo");
  });

  test("dado editar ou excluir um momento que não está mais no cronograma, então topo", () => {
    expect(lugarDaRecusa("editar", 3, "momento-sumiu")).toBe("topo");
    expect(lugarDaRecusa("excluir", 3, "momento-sumiu")).toBe("topo");
  });

  test("dado adicionar num dia fora das datas do retiro, então topo", () => {
    expect(lugarDaRecusa("adicionar", 0, "dia-fora")).toBe("topo");
  });

  test("dado desfazer, qualquer recusa, então topo", () => {
    expect(lugarDaRecusa("desfazer", 0, "desfazer")).toBe("topo");
    expect(lugarDaRecusa("desfazer", 3, "corrente")).toBe("topo");
  });

  test("dado editar ou excluir sem id de momento válido, então topo", () => {
    expect(lugarDaRecusa("editar", Number.NaN, "janela")).toBe("topo");
    expect(lugarDaRecusa("excluir", 0, "corrente")).toBe("topo");
  });
});

// O aviso de sucesso, com o "Desfazer", segue a regra das recusas (Pedro,
// 19/12/2026): aparece com quem o causou. O topo fica só para o que não tem
// lugar na tela.
describe("lugarDoAviso: o aviso aparece junto de quem o causou", () => {
  const dia = [
    m(1, "Momento A", "09:00", "10:00"),
    m(2, "Momento B", "10:00", "11:00"),
    m(3, "Momento C", "11:00", "12:00"),
  ];

  test("dado editar o momento 3, então linha 3", () => {
    expect(lugarDoAviso("editar", 3, dia)).toBe(3);
  });

  test("dado adicionar, com ou sem modal, então o formulário novo", () => {
    expect(lugarDoAviso("adicionar", 0, dia)).toBe("novo");
  });

  test("dado excluir o momento do meio, então no lugar dele, depois do anterior", () => {
    expect(lugarDoAviso("excluir", 2, dia)).toEqual({ depoisDe: 1 });
  });

  test("dado excluir o primeiro do dia, então no começo da tabela", () => {
    expect(lugarDoAviso("excluir", 1, dia)).toEqual({ depoisDe: null });
  });

  test("dado excluir o primeiro de um dia lógico, então o momento de outro dia que veio antes não conta", () => {
    const doisDias = [
      m(1, "Momento A", "22:00", "+01:00"),
      m(5, "Momento P", "08:00", "09:00", "2099-01-02"),
      m(6, "Momento Q", "09:00", "10:00", "2099-01-02"),
    ];
    expect(lugarDoAviso("excluir", 5, doisDias)).toEqual({ depoisDe: null });
    expect(lugarDoAviso("excluir", 6, doisDias)).toEqual({ depoisDe: 5 });
  });

  test("dado excluir um momento que não está na lista, então topo", () => {
    expect(lugarDoAviso("excluir", 99, dia)).toBe("topo");
  });

  test("dado editar sem id válido ou uma ação desconhecida, então topo", () => {
    expect(lugarDoAviso("editar", Number.NaN, dia)).toBe("topo");
    expect(lugarDoAviso("outra", 3, dia)).toBe("topo");
  });
});

describe("lugarDoAvisoDesfeito: o aviso do desfazer fica onde estava o aviso da ação desfeita", () => {
  const retrato = (id: number, nome: string, inicio: string, fim: string) => ({
    id,
    nome,
    musica: null,
    inicio: `2099-01-01 ${inicio}:00`,
    fim: `2099-01-01 ${fim}:00`,
  });
  const antes = [
    retrato(1, "Momento A", "09:00", "10:00"),
    retrato(2, "Momento B", "10:00", "11:00"),
    retrato(3, "Momento C", "11:00", "12:00"),
  ];

  test("dado desfazer a edição do momento 2, então linha 2", () => {
    const desfazer: Desfazer = {
      tipo: "edicao",
      id: 2,
      dia: "2099-01-01",
      antes,
      depois: antes.map((x) => (x.id === 2 ? { ...x, nome: "Momento B2" } : x)),
    };
    expect(lugarDoAvisoDesfeito(desfazer)).toBe(2);
  });

  test("dado desfazer um momento novo, então o formulário novo", () => {
    const desfazer: Desfazer = {
      tipo: "insercao",
      id: 4,
      dia: "2099-01-01",
      antes,
      depois: [...antes, retrato(4, "Momento D", "12:00", "13:00")],
    };
    expect(lugarDoAvisoDesfeito(desfazer)).toBe("novo");
  });

  test("dado desfazer a exclusão do momento 2, então depois do momento 1, onde o aviso da exclusão estava", () => {
    const desfazer: Desfazer = {
      tipo: "exclusao",
      id: 2,
      dia: "2099-01-01",
      antes,
      depois: antes.filter((x) => x.id !== 2),
    };
    expect(lugarDoAvisoDesfeito(desfazer)).toEqual({ depoisDe: 1 });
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
): MomentoGravado {
  return { ...m(id, nome, inicio, fim, dia), musica };
}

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
  const plano = valido(planejarEdicao(antes, edicao));
  const alvo = { id: edicao.id, nome, musica, inicio: plano.inicio, fim: plano.fim };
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
  const plano = valido(planejarInsercao(antes, DIAS, { dia, ...novo }));
  const alvo = { id, dia, nome: novo.nome, musica, inicio: plano.inicio, fim: plano.fim };
  return {
    plano,
    banco: [...comMudancas(antes, plano.mudancas), alvo].sort(porInicio),
    desfazer: registrarDesfazer(antes, { tipo: "insercao", ...alvo }, plano.mudancas),
  };
}

function excluir(antes: MomentoGravado[], id: number) {
  const plano = valido(planejarExclusao(antes, id));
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
