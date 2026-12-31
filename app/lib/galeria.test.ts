import { describe, expect, test } from "vitest";
import {
  aberturaPelaGrade,
  acaoDeFechar,
  alvoDoFocoAoFechar,
  amostraEstavel,
  criarTravaDoVoltar,
  analisarFiltros,
  condicoesGrade,
  dataDoDia,
  dataPorExtensoPtBr,
  diasDoRetiro,
  itemGaleria,
  estadoAoAbrirFoto,
  momentosDaLinha,
  mudancasDoFiltro,
  nomePublicoDoDia,
  ordinalDoDia,
  novaMarcaDeAba,
  paginar,
  periodoPtBr,
  razaoNaGrade,
  sorteioEstavel,
  textoAlternativo,
  turnosDaFaixa,
  urlDaGrade,
  type LinhaFotoGaleria,
  type MomentoDoFiltro,
} from "./galeria";

describe("dataPorExtensoPtBr", () => {
  test("data do retiro por extenso com dia da semana", () => {
    // 25/09/2026 é a sexta-feira do 9 Recomeçar
    expect(dataPorExtensoPtBr("2026-09-25")).toBe(
      "sexta-feira, 25 de setembro de 2026",
    );
  });

  test("domingo e virada de mês", () => {
    expect(dataPorExtensoPtBr("2026-11-01")).toBe(
      "domingo, 1 de novembro de 2026",
    );
  });
});

describe("periodoPtBr: do primeiro ao último dia do retiro", () => {
  test("dado um retiro dentro do mês, então o mês e o ano aparecem uma vez", () => {
    expect(periodoPtBr("2099-01-02", "2099-01-04")).toBe("2 a 4 de janeiro de 2099");
  });

  test("dado um retiro que atravessa o mês, então os dois meses aparecem", () => {
    expect(periodoPtBr("2099-04-30", "2099-05-02")).toBe("30 de abril a 2 de maio de 2099");
  });

  test("dado um retiro que atravessa o ano, então os dois anos aparecem", () => {
    expect(periodoPtBr("2099-12-31", "2100-01-02")).toBe(
      "31 de dezembro de 2099 a 2 de janeiro de 2100",
    );
  });

  test("dado o mesmo mês em anos diferentes, então nada é resumido", () => {
    expect(periodoPtBr("2099-01-02", "2100-01-04")).toBe(
      "2 de janeiro de 2099 a 4 de janeiro de 2100",
    );
  });
});

describe("textoAlternativo", () => {
  test("foto com momento leva momento, dia lógico e título da edição", () => {
    expect(
      textoAlternativo({
        tipo: "foto",
        momentoNome: "Santa Missa",
        momentoDia: "2026-09-27",
        retiroTitulo: "9 Recomeçar",
      }),
    ).toBe(
      "Foto: Santa Missa, domingo, 27 de setembro de 2026, 9 Recomeçar",
    );
  });

  test("vídeo usa o prefixo Vídeo com o mesmo padrão", () => {
    expect(
      textoAlternativo({
        tipo: "video",
        momentoNome: "Luau",
        momentoDia: "2026-09-26",
        retiroTitulo: "9 Recomeçar",
      }),
    ).toBe("Vídeo: Luau, sábado, 26 de setembro de 2026, 9 Recomeçar");
  });

  test("sem momento vira Geral, sem dia lógico", () => {
    expect(
      textoAlternativo({
        tipo: "foto",
        momentoNome: null,
        momentoDia: null,
        retiroTitulo: "9 Recomeçar",
      }),
    ).toBe("Foto: Geral, 9 Recomeçar");
  });

  test("foto de evento de Preparação leva nome do evento e data", () => {
    expect(
      textoAlternativo({
        tipo: "foto",
        momentoNome: null,
        momentoDia: null,
        eventoNome: "Adoração",
        eventoData: "2098-08-07",
        retiroTitulo: "9 Recomeçar",
      }),
    ).toBe("Foto: Adoração, quinta-feira, 7 de agosto de 2098, 9 Recomeçar");
  });

  test("momento vence o evento no alt (sistema temporal único: nunca há os dois)", () => {
    expect(
      textoAlternativo({
        tipo: "foto",
        momentoNome: "Santa Missa",
        momentoDia: "2026-09-27",
        eventoNome: "Adoração",
        eventoData: "2098-08-07",
        retiroTitulo: "9 Recomeçar",
      }),
    ).toBe("Foto: Santa Missa, domingo, 27 de setembro de 2026, 9 Recomeçar");
  });
});

function linha(sobrescrever: Partial<LinhaFotoGaleria> = {}): LinhaFotoGaleria {
  return {
    id: 7,
    arquivo_r2: "_teste/9-recomecar/originais/01ABC.jpg",
    tipo: "foto",
    largura: 4000,
    altura: 3000,
    duracao: null,
    momento_nome: "Santa Missa",
    momento_dia: "2026-09-27",
    evento_nome: null,
    evento_data: null,
    ...sobrescrever,
  };
}

describe("itemGaleria", () => {
  test("foto: exibe a thumb derivada e baixa o original", () => {
    const item = itemGaleria(linha(), "9 Recomeçar", "");
    expect(item.urlExibicao).toBe(
      "/midia/_teste/9-recomecar/derivadas/01ABC/thumb",
    );
    // lightbox: foto amplia para a média 1600
    expect(item.urlAmpliada).toBe(
      "/midia/_teste/9-recomecar/derivadas/01ABC/media",
    );
    expect(item.urlDownload).toBe(
      "/midia/_teste/9-recomecar/originais/01ABC.jpg",
    );
    expect(item.largura).toBe(4000);
    expect(item.altura).toBe(3000);
    expect(item.legenda).toBe("Santa Missa");
    expect(item.alt).toBe(
      "Foto: Santa Missa, domingo, 27 de setembro de 2026, 9 Recomeçar",
    );
  });

  test("vídeo: a grade usa a miniatura, e a foto aberta recebe o pôster", () => {
    const item = itemGaleria(
      linha({
        arquivo_r2: "_teste/9-recomecar/originais/01DEF.mp4",
        tipo: "video",
        duracao: 12.5,
      }),
      "9 Recomeçar",
      "",
    );
    expect(item.urlExibicao).toBe(
      "/midia/_teste/9-recomecar/derivadas/01DEF/thumb",
    );
    expect(item.urlPoster).toBe(
      "/midia/_teste/9-recomecar/derivadas/01DEF/poster",
    );
    expect(item.tipo).toBe("video");
    // lightbox: vídeo não tem média — o player toca o original
    expect(item.urlAmpliada).toBe(
      "/midia/_teste/9-recomecar/originais/01DEF.mp4",
    );
  });

  test("dado um vídeo com duração gravada, então ela chega à grade; sem duração gravada, chega vazia", () => {
    const video = { arquivo_r2: "_teste/9-recomecar/originais/01DEF.mp4", tipo: "video" as const };
    expect(itemGaleria(linha({ ...video, duracao: 66.2 }), "9 Recomeçar", "").duracao).toBe(66.2);
    expect(itemGaleria(linha({ ...video, duracao: null }), "9 Recomeçar", "").duracao).toBeNull();
  });

  test("dada uma foto, então não há pôster nem duração", () => {
    const item = itemGaleria(linha(), "9 Recomeçar", "");
    expect(item.urlPoster).toBeNull();
    expect(item.duracao).toBeNull();
  });

  test("sem momento a legenda é Geral", () => {
    const item = itemGaleria(
      linha({ momento_nome: null, momento_dia: null }),
      "9 Recomeçar",
      "",
    );
    expect(item.legenda).toBe("Geral");
    expect(item.alt).toBe("Foto: Geral, 9 Recomeçar");
  });

  test("foto de evento: legenda e alt vêm do evento", () => {
    const item = itemGaleria(
      linha({
        momento_nome: null,
        momento_dia: null,
        evento_nome: "Ação social",
        evento_data: "2098-08-23",
      }),
      "9 Recomeçar",
      "",
    );
    expect(item.legenda).toBe("Ação social");
    expect(item.alt).toBe(
      "Foto: Ação social, sábado, 23 de agosto de 2098, 9 Recomeçar",
    );
  });

  test("base pública entra nas duas URLs", () => {
    const item = itemGaleria(linha(), "9 Recomeçar", "https://midia.exemplo.com");
    expect(item.urlExibicao).toBe(
      "https://midia.exemplo.com/_teste/9-recomecar/derivadas/01ABC/thumb",
    );
    expect(item.urlDownload).toBe(
      "https://midia.exemplo.com/_teste/9-recomecar/originais/01ABC.jpg",
    );
  });
});

describe("razaoNaGrade (largura dividida pela altura, na fileira)", () => {
  test("dadas fotos de 1080x1920, 6000x4000 e 6000x2000, então as razões são 2:3, 3:2 e 16:9", () => {
    expect(razaoNaGrade(1080, 1920)).toBeCloseTo(2 / 3, 10);
    expect(razaoNaGrade(6000, 4000)).toBeCloseTo(3 / 2, 10);
    expect(razaoNaGrade(6000, 2000)).toBeCloseTo(16 / 9, 10);
  });
});

describe("amostraEstavel", () => {
  const itens = Array.from({ length: 20 }, (_, i) => i + 1);

  test("mesma semente devolve sempre a mesma amostra", () => {
    const a = amostraEstavel(itens, 3, "9-recomecar:7");
    const b = amostraEstavel(itens, 3, "9-recomecar:7");
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
  });

  test("amostra preserva a ordem original dos itens", () => {
    const a = amostraEstavel(itens, 5, "semente");
    expect([...a].sort((x, y) => x - y)).toEqual(a);
  });

  test("sementes diferentes dão amostras diferentes", () => {
    const a = amostraEstavel(itens, 3, "9-recomecar:7");
    const b = amostraEstavel(itens, 3, "9-recomecar:8");
    expect(a).not.toEqual(b);
  });

  test("n maior que a lista devolve a lista inteira", () => {
    expect(amostraEstavel([1, 2], 5, "s")).toEqual([1, 2]);
  });

  test("lista vazia devolve vazio", () => {
    expect(amostraEstavel([], 3, "s")).toEqual([]);
  });
});

const RETIRO_DIAS = {
  data_pre: "2099-09-19",
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
};

describe("diasDoRetiro", () => {
  test("com pré: quatro dias com ordinal, data e rótulo", () => {
    expect(diasDoRetiro(RETIRO_DIAS)).toEqual([
      { ordinal: "pre", data: "2099-09-19", rotulo: "Pré-retiro" },
      { ordinal: "dia-1", data: "2099-09-25", rotulo: "Dia 1" },
      { ordinal: "dia-2", data: "2099-09-26", rotulo: "Dia 2" },
      { ordinal: "dia-3", data: "2099-09-27", rotulo: "Dia 3" },
    ]);
  });

  test("sem pré: três dias", () => {
    const dias = diasDoRetiro({ ...RETIRO_DIAS, data_pre: null });
    expect(dias.map((d) => d.ordinal)).toEqual(["dia-1", "dia-2", "dia-3"]);
  });
});

describe("sorteioEstavel", () => {
  test("dada a mesma semente, então os números são os mesmos, na mesma ordem", () => {
    const [um, outro] = [sorteioEstavel("reserva:97-teste"), sorteioEstavel("reserva:97-teste")];
    expect([um(), um(), um()]).toEqual([outro(), outro(), outro()]);
  });

  test("dada outra semente, então os números mudam", () => {
    expect(sorteioEstavel("reserva:97-teste")()).not.toBe(sorteioEstavel("reserva:98-teste")());
  });
});

describe("nomePublicoDoDia (o nome do dia nas telas públicas)", () => {
  test("dado um retiro que começa numa quinta, então o primeiro dia é Quinta, o rotulo do admin continua Dia 1 e o pré continua Pré-retiro", () => {
    const dias = diasDoRetiro({
      data_pre: "2099-09-19",
      data_dia1: "2099-09-24",
      data_dia2: "2099-09-25",
      data_dia3: "2099-09-26",
    });
    expect(nomePublicoDoDia(dias[1])).toBe("Quinta");
    expect(dias[1].rotulo).toBe("Dia 1");
    expect(nomePublicoDoDia(dias[0])).toBe("Pré-retiro");
  });

  test("dado um retiro de sexta a domingo, então Sexta, Sábado e Domingo", () => {
    expect(diasDoRetiro(RETIRO_DIAS).map(nomePublicoDoDia)).toEqual([
      "Pré-retiro",
      "Sexta",
      "Sábado",
      "Domingo",
    ]);
  });
});

describe("dataDoDia (a linha embaixo do nome do dia)", () => {
  test("dado um dia do retiro, então sai sem o dia da semana, que o nome já diz; dado o pré-retiro, então sai com ele", () => {
    const [pre, sexta] = diasDoRetiro(RETIRO_DIAS);
    expect(dataDoDia(sexta)).toBe("25 de setembro de 2099");
    expect(dataDoDia(pre)).toBe("sábado, 19 de setembro de 2099");
  });
});

describe("analisarFiltros", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);

  test("valores válidos passam normalizados", () => {
    expect(
      analisarFiltros({ dia: "dia-2", momento: "14" }, dias),
    ).toEqual({ dia: "dia-2", momento: 14 });
  });

  test("momento geral é o valor especial", () => {
    expect(analisarFiltros({ momento: "geral" }, dias)).toEqual({
      momento: "geral",
    });
  });

  test("valores inválidos são descartados em silêncio", () => {
    expect(
      analisarFiltros({ dia: "dia-9", momento: "abc" }, dias),
    ).toEqual({});
  });

  test("pre é ordinal válido só quando o retiro tem pré", () => {
    expect(analisarFiltros({ dia: "pre" }, dias)).toEqual({ dia: "pre" });
    const semPre = diasDoRetiro({ ...RETIRO_DIAS, data_pre: null });
    expect(analisarFiltros({ dia: "pre" }, semPre)).toEqual({});
  });

  test("evento válido passa normalizado", () => {
    expect(analisarFiltros({ evento: "51" }, dias)).toEqual({ evento: 51 });
  });

  test("evento é excludente: descarta dia e momento", () => {
    expect(
      analisarFiltros({ evento: "51", dia: "dia-2", momento: "14" }, dias),
    ).toEqual({ evento: 51 });
  });

  test("evento inválido é descartado em silêncio (demais filtros valem)", () => {
    expect(analisarFiltros({ evento: "abc", dia: "dia-2" }, dias)).toEqual({
      dia: "dia-2",
    });
  });

  test("album válido passa normalizado", () => {
    expect(analisarFiltros({ album: "7" }, dias)).toEqual({ album: 7 });
  });

  test("album é excludente: descarta os filtros temporais e o evento", () => {
    expect(
      analisarFiltros(
        {
          album: "7",
          evento: "51",
          dia: "dia-2",
          momento: "14",
        },
        dias,
      ),
    ).toEqual({ album: 7 });
  });

  test("album inválido é descartado em silêncio (demais filtros valem)", () => {
    expect(analisarFiltros({ album: "0", evento: "51" }, dias)).toEqual({
      evento: 51,
    });
  });
});

describe("condicoesGrade", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);
  const faixas = [
    { data: "2099-09-25", inicio: "2099-09-25 00:00:00", fim: "2099-09-26 08:00:00" },
  ];

  test("sem filtros: fragmento vazio", () => {
    expect(condicoesGrade({}, faixas, dias)).toEqual({ sql: "", binds: [] });
  });

  // Regra de 17/12/2026 (modo manual): a foto colocada à mão só no dia entra
  // pelo dia_manual, e a herança por faixa passa a valer só para a foto que
  // o motor deixou sem momento (manual = 0).
  test("dia filtra momentos do dia OU fotos Geral na faixa herdada (foto de evento fica fora)", () => {
    expect(condicoesGrade({ dia: "dia-1" }, faixas, dias)).toEqual({
      sql: "(m.dia = ? OR (f.momento_id IS NULL AND f.evento_id IS NULL AND ((f.manual = 0 AND f.capturada_em >= ? AND f.capturada_em < ?) OR f.dia_manual = ?)))",
      binds: ["2099-09-25", "2099-09-25 00:00:00", "2099-09-26 08:00:00", "dia-1"],
    });
  });

  test("dia sem faixa correspondente filtra só pelos momentos do dia", () => {
    expect(condicoesGrade({ dia: "dia-2" }, faixas, dias)).toEqual({
      sql: "(m.dia = ? OR (f.momento_id IS NULL AND f.dia_manual = ?))",
      binds: ["2099-09-26", "dia-2"],
    });
  });

  // Os quatro testes abaixo conferem o fragmento que decide cada caso. O
  // comportamento com linhas de verdade é medido no banco local, no relatório
  // da tarefa: a suíte não tem SQLite.
  test("foto à mão só com o Dia 2 e data na faixa do Dia 1: fora do Dia 1, dentro do Dia 2", () => {
    const faixasDosDois = [
      ...faixas,
      { data: "2099-09-26", inicio: "2099-09-26 08:00:00", fim: "2099-09-28 00:00:00" },
    ];
    const dia1 = condicoesGrade({ dia: "dia-1" }, faixasDosDois, dias);
    const dia2 = condicoesGrade({ dia: "dia-2" }, faixasDosDois, dias);
    // a data só conta para foto do motor: a foto à mão não entra pela faixa
    expect(dia1.sql).toContain(
      "(f.manual = 0 AND f.capturada_em >= ? AND f.capturada_em < ?)",
    );
    // e o dia guardado é comparado com o dia pedido, não com outro
    expect(dia1.sql).toContain("OR f.dia_manual = ?");
    expect(dia1.binds.at(-1)).toBe("dia-1");
    expect(dia2.binds.at(-1)).toBe("dia-2");
  });

  test("foto à mão num momento do Dia 2 aparece no Dia 2 e no filtro do momento", () => {
    const dia2 = condicoesGrade({ dia: "dia-2" }, faixas, dias);
    // entra pelo dia do momento, sem olhar se o lugar veio do motor ou da mão
    expect(dia2.sql.startsWith("(m.dia = ? OR ")).toBe(true);
    expect(dia2.binds[0]).toBe("2099-09-26");
    expect(condicoesGrade({ momento: 14 }, faixas, dias)).toEqual({
      sql: "f.momento_id = ?",
      binds: [14],
    });
  });

  test("foto do motor sem momento, na faixa do Dia 1, continua no Dia 1", () => {
    const dia1 = condicoesGrade({ dia: "dia-1" }, faixas, dias);
    expect(dia1.sql).toContain("f.capturada_em >= ? AND f.capturada_em < ?");
    expect(dia1.binds.slice(0, 3)).toEqual([
      "2099-09-25",
      "2099-09-25 00:00:00",
      "2099-09-26 08:00:00",
    ]);
  });

  test("foto à mão só com o Dia 2 aparece no filtro Geral, com a legenda Geral", () => {
    // o filtro Geral olha só momento e evento: a marca de à mão não tira a foto
    const geral = condicoesGrade({ momento: "geral" }, faixas, dias);
    expect(geral.sql).toBe("f.momento_id IS NULL AND f.evento_id IS NULL");
    expect(geral.sql).not.toContain("manual");
    const item = itemGaleria(
      {
        id: 9,
        arquivo_r2: "_teste/99-teste/originais/01JTESTE000000000000000000.jpg",
        tipo: "foto",
        largura: 1200,
        altura: 900,
        duracao: null,
        momento_nome: null,
        momento_dia: null,
        evento_nome: null,
        evento_data: null,
      },
      "99 Teste",
      undefined,
    );
    expect(item.legenda).toBe("Geral");
  });

  test("momento geral filtra fora dos DOIS sistemas (foto de evento não é Geral)", () => {
    expect(condicoesGrade({ momento: "geral" }, faixas, dias)).toEqual({
      sql: "f.momento_id IS NULL AND f.evento_id IS NULL",
      binds: [],
    });
  });

  test("filtro de evento filtra evento_id", () => {
    expect(condicoesGrade({ evento: 51 }, faixas, dias)).toEqual({
      sql: "f.evento_id = ?",
      binds: [51],
    });
  });

  test("filtros combinam com AND", () => {
    expect(
      condicoesGrade({ dia: "dia-2", momento: 14 }, faixas, dias),
    ).toEqual({
      sql: "(m.dia = ? OR (f.momento_id IS NULL AND f.dia_manual = ?)) AND f.momento_id = ?",
      binds: ["2099-09-26", "dia-2", 14],
    });
  });
});

describe("paginar", () => {
  test("primeira página por padrão", () => {
    expect(paginar(300, undefined)).toEqual({ pagina: 1, paginas: 3, offset: 0 });
  });

  test("página do meio", () => {
    expect(paginar(300, "2")).toEqual({ pagina: 2, paginas: 3, offset: 120 });
  });

  test("página fora do intervalo é grampeada", () => {
    expect(paginar(300, "99").pagina).toBe(3);
    expect(paginar(300, "0").pagina).toBe(1);
    expect(paginar(300, "lixo").pagina).toBe(1);
  });

  test("acervo vazio tem uma página vazia", () => {
    expect(paginar(0, undefined)).toEqual({ pagina: 1, paginas: 1, offset: 0 });
  });
});

// Turnos nas pastas (decisão do Pedro em 17/12/2026): ?turno= só vale junto
// de ?dia=, com um turno que o dia tem; o recorte sai de turnos.ts.
describe("filtro de turno", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);
  const faixas = [
    { data: "2099-09-26", inicio: "2099-09-26 08:00:00", fim: "2099-09-27 08:00:00" },
  ];

  test("dado ?dia=dia-2&turno=manha, então os filtros trazem dia e turno", () => {
    expect(analisarFiltros({ dia: "dia-2", turno: "manha" }, dias)).toEqual({
      dia: "dia-2",
      turno: "manha",
    });
  });

  test("dado ?turno=noite sem dia, então os filtros ficam vazios", () => {
    expect(analisarFiltros({ turno: "noite" }, dias)).toEqual({});
  });

  test("dado ?dia=dia-2&turno=madrugada, então só o dia fica", () => {
    expect(analisarFiltros({ dia: "dia-2", turno: "madrugada" }, dias)).toEqual({
      dia: "dia-2",
    });
  });

  test("sem os momentos informados, como no admin: dado ?dia=dia-1 com manhã ou tarde, então só o dia fica; com noite, o turno fica", () => {
    expect(analisarFiltros({ dia: "dia-1", turno: "manha" }, dias)).toEqual({ dia: "dia-1" });
    expect(analisarFiltros({ dia: "dia-1", turno: "tarde" }, dias)).toEqual({ dia: "dia-1" });
    expect(analisarFiltros({ dia: "dia-1", turno: "noite" }, dias)).toEqual({
      dia: "dia-1",
      turno: "noite",
    });
  });

  test("dado ?dia=pre&turno=manha num retiro sem pré-retiro, então os filtros ficam vazios", () => {
    const semPre = diasDoRetiro({ ...RETIRO_DIAS, data_pre: null });
    expect(analisarFiltros({ dia: "pre", turno: "manha" }, semPre)).toEqual({});
  });

  test("dado evento ou álbum com dia e turno, então só o evento ou o álbum fica", () => {
    expect(
      analisarFiltros({ evento: "5", dia: "dia-2", turno: "noite" }, dias),
    ).toEqual({ evento: 5 });
    expect(
      analisarFiltros({ album: "7", dia: "dia-2", turno: "noite" }, dias),
    ).toEqual({ album: 7 });
  });

  test("dado o dia 2 com o turno manhã, então a condição exige momento do dia que começa antes de 12:00", () => {
    const cond = condicoesGrade({ dia: "dia-2", turno: "manha" }, faixas, dias);
    expect(cond.sql.endsWith(" AND m.dia = ? AND m.inicio < ?")).toBe(true);
    expect(cond.binds.slice(-2)).toEqual(["2099-09-26", "2099-09-26 12:00:00"]);
  });

  test("dado o dia 2 com a tarde, então de 12:00 até antes de 18:00; com a noite, de 18:00 sem teto", () => {
    const tarde = condicoesGrade({ dia: "dia-2", turno: "tarde" }, faixas, dias);
    expect(tarde.sql.endsWith(" AND m.dia = ? AND m.inicio >= ? AND m.inicio < ?")).toBe(true);
    expect(tarde.binds.slice(-3)).toEqual([
      "2099-09-26",
      "2099-09-26 12:00:00",
      "2099-09-26 18:00:00",
    ]);
    const noite = condicoesGrade({ dia: "dia-2", turno: "noite" }, faixas, dias);
    expect(noite.sql.endsWith(" AND m.dia = ? AND m.inicio >= ?")).toBe(true);
    expect(noite.binds.slice(-2)).toEqual(["2099-09-26", "2099-09-26 18:00:00"]);
  });

  test("dado o dia 1 com a noite, então a condição exige momento do dia, sem corte de hora", () => {
    const cond = condicoesGrade({ dia: "dia-1", turno: "noite" }, [], dias);
    expect(cond.sql).toBe(
      "(m.dia = ? OR (f.momento_id IS NULL AND f.dia_manual = ?)) AND m.dia = ?",
    );
    expect(cond.binds).toEqual(["2099-09-25", "dia-1", "2099-09-25"]);
  });

  test("dados turno e momento, então os dois entram com AND", () => {
    const cond = condicoesGrade(
      { dia: "dia-2", turno: "manha", momento: 14 },
      faixas,
      dias,
    );
    expect(cond.sql.endsWith(" AND m.dia = ? AND m.inicio < ? AND f.momento_id = ?")).toBe(true);
    expect(cond.binds.at(-1)).toBe(14);
  });

  test("dado um filtro com turno e sem dia, então o turno é ignorado", () => {
    expect(condicoesGrade({ turno: "noite" }, faixas, dias)).toEqual({
      sql: "",
      binds: [],
    });
  });
});

describe("mudancasDoFiltro (URL das abas)", () => {
  test("ligar, tirar ou trocar o dia tira o turno", () => {
    expect(mudancasDoFiltro("dia", "dia-2").turno).toBeNull();
    expect(mudancasDoFiltro("dia", null).turno).toBeNull();
  });

  test("ligar evento ou álbum tira o turno", () => {
    expect(mudancasDoFiltro("evento", "5").turno).toBeNull();
    expect(mudancasDoFiltro("album", "7").turno).toBeNull();
  });

  test("ligar um álbum tira o evento, e ligar um evento tira o álbum", () => {
    expect(mudancasDoFiltro("album", "7")).toMatchObject({ album: "7", evento: null });
    expect(mudancasDoFiltro("evento", "5")).toMatchObject({ evento: "5", album: null });
  });

  test("trocar o turno mantém o dia; trocar o momento mantém o turno", () => {
    const turno = mudancasDoFiltro("turno", "tarde");
    expect(turno.turno).toBe("tarde");
    expect("dia" in turno).toBe(false);
    expect("turno" in mudancasDoFiltro("momento", "14")).toBe(false);
  });

  test("toda troca volta à página 1 e fecha o lightbox", () => {
    for (const chave of ["dia", "turno", "momento", "evento", "album"]) {
      const m = mudancasDoFiltro(chave, "x");
      expect(m.pagina).toBeNull();
      expect(m.foto).toBeNull();
    }
  });
});

describe("turnosDaFaixa", () => {
  test("sem dia, nenhum turno", () => {
    expect(turnosDaFaixa(undefined, ["manha"], undefined)).toEqual([]);
  });

  test("dado o dia 2 com fotos de manhã e de noite, então Manhã e Noite", () => {
    expect(turnosDaFaixa("dia-2", ["manha", "noite"], undefined)).toEqual([
      "manha",
      "noite",
    ]);
  });

  test("dado o dia 1, então só Noite, mesmo que manhã ou tarde cheguem na lista", () => {
    expect(turnosDaFaixa("dia-1", ["manha", "noite"], "tarde")).toEqual(["noite"]);
  });

  test("dado ?turno=tarde ativo sem foto na tarde, então Manhã, Tarde e Noite, em ordem", () => {
    expect(turnosDaFaixa("dia-2", ["manha", "noite"], "tarde")).toEqual([
      "manha",
      "tarde",
      "noite",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Momento preso ao dia e ao turno (decisão do Pedro em 21/12/2026): cada
// momento é de um dia só, então momento de outro dia na URL não tem foto
// nenhuma. Momentos sintéticos, em 2099.

const MOMENTOS: MomentoDoFiltro[] = [
  { id: 11, nome: "Chegada", dia: "2099-09-19", inicio: "2099-09-19 09:00:00" },
  { id: 21, nome: "Abertura", dia: "2099-09-25", inicio: "2099-09-25 20:00:00" },
  { id: 31, nome: "Manhã do dia 2", dia: "2099-09-26", inicio: "2099-09-26 09:00:00" },
  { id: 32, nome: "Noite do dia 2", dia: "2099-09-26", inicio: "2099-09-26 19:00:00" },
  { id: 41, nome: "Envio", dia: "2099-09-27", inicio: "2099-09-27 10:00:00" },
  { id: 99, nome: "Momento solto", dia: "2099-10-10", inicio: "2099-10-10 10:00:00" },
];

describe("analisarFiltros: o momento depende do dia", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);

  test("dado o dia 2 e um momento do dia 2, então os dois valem", () => {
    expect(analisarFiltros({ dia: "dia-2", momento: "31" }, dias, MOMENTOS)).toEqual({
      dia: "dia-2",
      momento: 31,
    });
  });

  test("dado o dia 2 e um momento do dia 3, então o dia vale e o momento é descartado", () => {
    expect(analisarFiltros({ dia: "dia-2", momento: "41" }, dias, MOMENTOS)).toEqual({
      dia: "dia-2",
    });
  });

  test("dado um momento sem dia na URL, então o dia sai do próprio momento", () => {
    expect(analisarFiltros({ momento: "31" }, dias, MOMENTOS)).toEqual({
      dia: "dia-2",
      momento: 31,
    });
    expect(analisarFiltros({ momento: "11" }, dias, MOMENTOS)).toEqual({
      dia: "pre",
      momento: 11,
    });
  });

  test("dado um momento que não existe na edição, então nem momento nem dia entram", () => {
    expect(analisarFiltros({ momento: "4242" }, dias, MOMENTOS)).toEqual({});
  });

  test("dado ?momento=geral sem dia, então vale geral sem dia nenhum", () => {
    expect(analisarFiltros({ momento: "geral" }, dias, MOMENTOS)).toEqual({
      momento: "geral",
    });
  });

  test("dado o dia 2 com geral, então só o dia vale", () => {
    expect(analisarFiltros({ dia: "dia-2", momento: "geral" }, dias, MOMENTOS)).toEqual({
      dia: "dia-2",
    });
  });

  test("dado o dia 2 com geral e nenhum momento informado (grade do apagar, no admin), então os dois valem", () => {
    expect(analisarFiltros({ dia: "dia-2", momento: "geral" }, dias)).toEqual({
      dia: "dia-2",
      momento: "geral",
    });
  });

  test("dado um momento cujo dia não é dia lógico nenhum, então ele vale sem dia", () => {
    expect(analisarFiltros({ momento: "99" }, dias, MOMENTOS)).toEqual({
      momento: 99,
    });
  });

  test("dado o dia 2 e um momento solto, então o dia vale e o momento é descartado", () => {
    expect(analisarFiltros({ dia: "dia-2", momento: "99" }, dias, MOMENTOS)).toEqual({
      dia: "dia-2",
    });
  });

  test("dado o turno da noite e um momento da manhã do mesmo dia, então o momento é descartado", () => {
    expect(
      analisarFiltros({ dia: "dia-2", turno: "noite", momento: "31" }, dias, MOMENTOS),
    ).toEqual({ dia: "dia-2", turno: "noite" });
  });

  test("dado o turno da noite e um momento da noite do mesmo dia, então os três valem", () => {
    expect(
      analisarFiltros({ dia: "dia-2", turno: "noite", momento: "32" }, dias, MOMENTOS),
    ).toEqual({ dia: "dia-2", turno: "noite", momento: 32 });
  });

  test("dado um turno ligado e geral, então geral é descartado: foto sem momento não tem turno", () => {
    expect(
      analisarFiltros({ dia: "dia-2", turno: "manha", momento: "geral" }, dias, MOMENTOS),
    ).toEqual({ dia: "dia-2", turno: "manha" });
  });

  // Um dia com foto num turno só não tem a faixa dos turnos (decisão do Pedro em
  // 24/12/2026): não haveria onde mostrar o X do turno.
  test("dado um dia com foto num turno só, então ?turno= cai em silêncio", () => {
    expect(analisarFiltros({ dia: "dia-3", turno: "manha" }, dias, MOMENTOS)).toEqual({
      dia: "dia-3",
    });
  });

  test("dado esse dia, com ?turno= e um momento dele, então o turno cai e o momento fica", () => {
    expect(
      analisarFiltros({ dia: "dia-1", turno: "noite", momento: "21" }, dias, MOMENTOS),
    ).toEqual({ dia: "dia-1", momento: 21 });
  });

  test("dado um dia com foto em dois turnos e ?turno= do terceiro, que ficou sem foto, então o turno vale", () => {
    expect(analisarFiltros({ dia: "dia-2", turno: "tarde" }, dias, MOMENTOS)).toEqual({
      dia: "dia-2",
      turno: "tarde",
    });
  });

  test("dado um dia que não existe com geral, então o geral vale sem dia", () => {
    expect(analisarFiltros({ dia: "dia-9", momento: "geral" }, dias, MOMENTOS)).toEqual({
      momento: "geral",
    });
  });

  test("dado nenhum momento informado (grade do apagar, no admin), então dia e momento valem como antes", () => {
    expect(analisarFiltros({ dia: "dia-2", momento: "41" }, dias)).toEqual({
      dia: "dia-2",
      momento: 41,
    });
  });
});

describe("mudancasDoFiltro: o momento cai junto com o dia e com o turno", () => {
  test("dado um momento ligado, quando ligo outro dia, então o momento é limpo", () => {
    expect(mudancasDoFiltro("dia", "dia-3", { turno: "manha" }).momento).toBeNull();
  });

  test("dado um momento ligado, quando desligo o dia, então o momento é limpo", () => {
    expect(mudancasDoFiltro("dia", null, { turno: "manha" }).momento).toBeNull();
  });

  test("dado um momento da manhã, quando ligo a tarde, então o momento é limpo", () => {
    expect(mudancasDoFiltro("turno", "tarde", { turno: "manha" }).momento).toBeNull();
  });

  test("dado um momento da manhã, quando ligo a manhã, então o momento fica", () => {
    expect("momento" in mudancasDoFiltro("turno", "manha", { turno: "manha" })).toBe(
      false,
    );
  });

  test("dado geral ligado, que não tem turno, quando ligo qualquer turno, então ele é limpo", () => {
    expect(mudancasDoFiltro("turno", "noite", { turno: null }).momento).toBeNull();
  });

  // O X desliga aquele nível e o que está dentro dele (decisão do Pedro em
  // 24/12/2026).
  test("dado um momento ligado, quando desligo o turno, então o momento sai", () => {
    expect(mudancasDoFiltro("turno", null, { turno: "manha" }).momento).toBeNull();
  });

  // O Geral é do retiro inteiro: vale só sem dia (decisão do Pedro em 24/12/2026).
  test("dados um dia, um turno e um momento ligados, quando ligo o Geral, então os três saem", () => {
    expect(
      urlDaGrade(
        "/retiros/99-recomecar/fotos",
        { dia: "dia-2", turno: "manha", momento: 31 },
        {},
        mudancasDoFiltro("momento", "geral", { turno: "manha" }),
      ),
    ).toBe("/retiros/99-recomecar/fotos?momento=geral");
  });

  test("dado nenhum momento ligado, quando ligo um turno, então a mudança nem cita o momento", () => {
    expect("momento" in mudancasDoFiltro("turno", "tarde")).toBe(false);
  });

  test("desligar o momento mantém o dia e o turno", () => {
    const m = mudancasDoFiltro("momento", null, { turno: "manha" });
    expect("dia" in m).toBe(false);
    expect("turno" in m).toBe(false);
  });
});

describe("momentosDaLinha", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);
  const dia2 = dias.find((d) => d.ordinal === "dia-2")!;

  test("sem dia, nenhum momento", () => {
    expect(momentosDaLinha(MOMENTOS, undefined, undefined, undefined)).toEqual([]);
  });

  test("dado o dia 2, então só os momentos do dia 2, em ordem de início", () => {
    // fora de ordem, para a ordem sair da função e não de quem chama
    expect(momentosDaLinha([...MOMENTOS].reverse(), dia2, undefined, undefined)).toEqual([
      { id: 31, nome: "Manhã do dia 2" },
      { id: 32, nome: "Noite do dia 2" },
    ]);
  });

  test("dado o turno da manhã, então só os momentos da manhã daquele dia", () => {
    expect(momentosDaLinha(MOMENTOS, dia2, "manha", undefined)).toEqual([
      { id: 31, nome: "Manhã do dia 2" },
    ]);
  });

  test("dado um momento solto ligado, sem dia nenhum, então ele aparece sozinho, para poder ser desligado", () => {
    expect(momentosDaLinha(MOMENTOS, undefined, undefined, 99)).toEqual([
      { id: 99, nome: "Momento solto" },
    ]);
  });

  test("dado geral ligado, então nenhum momento aparece", () => {
    expect(momentosDaLinha(MOMENTOS, undefined, undefined, "geral")).toEqual([]);
  });
});

describe("acaoDeFechar (o voltar do navegador)", () => {
  test("dado o estado de uma foto aberta pela grade nesta aba, então fechar desfaz o passo", () => {
    const marca = novaMarcaDeAba();
    expect(acaoDeFechar(estadoAoAbrirFoto(marca), marca)).toBe("voltar");
  });

  test("dado estado nenhum (endereço direto, capa ou linha do tempo), então fechar troca no lugar", () => {
    const marca = novaMarcaDeAba();
    expect(acaoDeFechar(null, marca)).toBe("substituir");
    expect(acaoDeFechar(undefined, marca)).toBe("substituir");
  });

  test("dado o estado de outra carga da página (recarregamento ou aba duplicada), então troca no lugar", () => {
    expect(acaoDeFechar(estadoAoAbrirFoto(novaMarcaDeAba()), novaMarcaDeAba())).toBe(
      "substituir",
    );
  });

  test("dado estado de outro formato, então troca no lugar: fechar nunca leva para fora do site", () => {
    const marca = novaMarcaDeAba();
    expect(acaoDeFechar("qualquer coisa", marca)).toBe("substituir");
    expect(acaoDeFechar({ outraCoisa: marca }, marca)).toBe("substituir");
  });

  test("cada carga da página tem a sua marca", () => {
    expect(novaMarcaDeAba()).not.toBe(novaMarcaDeAba());
  });

  test("dada marca vazia, que é o que o servidor tem, então troca no lugar", () => {
    // o servidor não sorteia marca (o Worker proíbe sortear no escopo global),
    // e marca vazia nunca pode casar com marca vazia e virar um voltar
    expect(acaoDeFechar(estadoAoAbrirFoto(""), "")).toBe("substituir");
  });
});

describe("ordinalDoDia", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);

  test("dada a data de um dia lógico, então o ordinal dele", () => {
    expect(ordinalDoDia(dias, "2099-09-26")).toBe("dia-2");
    expect(ordinalDoDia(dias, "2099-09-19")).toBe("pre");
  });

  test("dada uma data que não é dia lógico nenhum, então indefinido", () => {
    expect(ordinalDoDia(dias, "2099-10-10")).toBeUndefined();
  });
});

// A URL das abas sai dos filtros JÁ NORMALIZADOS, não da query crua: senão o
// que a grade descartou (momento de outro turno) ou completou (o dia que veio
// do momento) continua na query e reaparece no clique seguinte.
describe("urlDaGrade", () => {
  const CAMINHO = "/retiros/99-recomecar/fotos";

  test("dado o dia completado a partir do momento, quando ligo o turno dele, então a URL leva o dia junto", () => {
    expect(
      urlDaGrade(
        CAMINHO,
        { dia: "dia-2", momento: 31 },
        {},
        mudancasDoFiltro("turno", "manha", { turno: "manha" }),
      ),
    ).toBe(`${CAMINHO}?dia=dia-2&turno=manha&momento=31`);
  });

  test("dado um momento descartado por ser de outro turno, quando desligo o turno, então ele não ressuscita", () => {
    expect(
      urlDaGrade(CAMINHO, { dia: "dia-2", turno: "manha" }, {}, mudancasDoFiltro("turno", null)),
    ).toBe(`${CAMINHO}?dia=dia-2`);
  });

  test("dado o filtro de álbum, que é excludente com tudo, então a URL leva só ele", () => {
    expect(urlDaGrade(CAMINHO, { album: 7 }, {}, {})).toBe(`${CAMINHO}?album=7`);
  });

  test("página e foto são preservadas, e a mudança manda nelas", () => {
    expect(urlDaGrade(CAMINHO, { dia: "dia-2" }, { pagina: "3", foto: "12" }, {})).toBe(
      `${CAMINHO}?dia=dia-2&pagina=3&foto=12`,
    );
    expect(
      urlDaGrade(CAMINHO, { dia: "dia-2" }, { pagina: "3", foto: "12" }, { foto: null }),
    ).toBe(`${CAMINHO}?dia=dia-2&pagina=3`);
  });

  test("sem filtro nenhum, então a URL é só o caminho", () => {
    expect(urlDaGrade(CAMINHO, {}, {}, {})).toBe(CAMINHO);
  });

  test("geral entra como está nos filtros", () => {
    expect(urlDaGrade(CAMINHO, { momento: "geral" }, {}, {})).toBe(`${CAMINHO}?momento=geral`);
  });

  // O filtro de música saiu do site (decisão do Pedro em 24/12/2026). Um link
  // antigo com ele abre a página, sem erro.
  test("dado ?musica= no endereço, então ele é ignorado e não volta em nenhum link", () => {
    const query = Object.fromEntries(
      new URLSearchParams("dia=dia-2&musica=Canção Aurora"),
    );
    const filtros = analisarFiltros(query, diasDoRetiro(RETIRO_DIAS), MOMENTOS);
    expect(filtros).toEqual({ dia: "dia-2" });
    expect(urlDaGrade(CAMINHO, filtros, {}, mudancasDoFiltro("turno", "manha"))).toBe(
      `${CAMINHO}?dia=dia-2&turno=manha`,
    );
  });
});

describe("aberturaPelaGrade (abrir outra foto com uma já aberta)", () => {
  test("dado nenhuma foto aberta, quando a pessoa abre uma pela grade, então é passo novo com a marca da aba", () => {
    const marca = novaMarcaDeAba();
    const abertura = aberturaPelaGrade(false, null, marca);
    expect(abertura.substituir).toBe(false);
    expect(acaoDeFechar(abertura.estado, marca)).toBe("voltar");
  });

  test("dada uma foto aberta pela grade, quando o teclado alcança outra miniatura e a abre, então troca no lugar e leva a marca adiante", () => {
    const marca = novaMarcaDeAba();
    const estadoAtual = estadoAoAbrirFoto(marca);
    const abertura = aberturaPelaGrade(true, estadoAtual, marca);
    expect(abertura.substituir).toBe(true);
    // fechar a segunda foto continua desfazendo um passo só, e cai na grade
    expect(acaoDeFechar(abertura.estado, marca)).toBe("voltar");
  });

  test("dada uma foto aberta por endereço direto, quando outra é aberta pela grade, então troca no lugar sem ganhar a marca", () => {
    const marca = novaMarcaDeAba();
    const abertura = aberturaPelaGrade(true, null, marca);
    expect(abertura.substituir).toBe(true);
    // sem marca, fechar troca no lugar e nunca manda para fora do site
    expect(acaoDeFechar(abertura.estado, marca)).toBe("substituir");
  });
});

describe("criarTravaDoVoltar (Fechar ativado duas vezes)", () => {
  test("dado um voltar já pedido, quando Esc e Fechar disparam de novo antes de a rota mudar, então só um voltar acontece", () => {
    const trava = criarTravaDoVoltar();
    let voltas = 0;
    trava.voltar(() => voltas++);
    trava.voltar(() => voltas++);
    trava.voltar(() => voltas++);
    expect(voltas).toBe(1);
  });

  test("dado que a rota mudou, quando a trava é solta, então o próximo Fechar volta de novo", () => {
    const trava = criarTravaDoVoltar();
    let voltas = 0;
    trava.voltar(() => voltas++);
    trava.soltar();
    trava.voltar(() => voltas++);
    expect(voltas).toBe(2);
  });

  test("dadas duas travas, quando uma está presa, então a outra não é afetada", () => {
    const a = criarTravaDoVoltar();
    const b = criarTravaDoVoltar();
    let voltas = 0;
    a.voltar(() => voltas++);
    b.voltar(() => voltas++);
    expect(voltas).toBe(2);
  });
});

describe("criarTravaDoVoltar: trocar de foto durante o voltar pendente", () => {
  test("dado um voltar pendente, quando seta, Próxima, Anterior ou swipe pedem troca, então a troca não acontece", () => {
    const trava = criarTravaDoVoltar();
    const feito: string[] = [];
    trava.voltar(() => feito.push("voltar"));
    trava.trocar(() => feito.push("troca"));
    expect(feito).toEqual(["voltar"]);
    expect(trava.presa()).toBe(true);
  });

  test("dado nenhum voltar pendente, quando a troca é pedida, então ela acontece e não prende a trava", () => {
    const trava = criarTravaDoVoltar();
    const feito: string[] = [];
    trava.trocar(() => feito.push("troca"));
    trava.trocar(() => feito.push("troca"));
    expect(feito).toEqual(["troca", "troca"]);
    expect(trava.presa()).toBe(false);
  });

  test("dado que a rota mudou depois do voltar, quando a trava é solta, então a troca volta a acontecer", () => {
    const trava = criarTravaDoVoltar();
    const feito: string[] = [];
    trava.voltar(() => feito.push("voltar"));
    trava.soltar();
    trava.trocar(() => feito.push("troca"));
    expect(feito).toEqual(["voltar", "troca"]);
  });
});

describe("alvoDoFocoAoFechar (para onde o foco vai quando a foto fecha)", () => {
  test("dada a foto fechada com a miniatura na página, então o foco vai para a miniatura dela", () => {
    expect(alvoDoFocoAoFechar(152, [151, 152, 153])).toBe(152);
  });

  test("dada a foto fechada fora da página, então o foco vai para o começo da grade", () => {
    expect(alvoDoFocoAoFechar(900, [151, 152, 153])).toBe(151);
  });

  test("dada a grade vazia, então não há para onde levar o foco", () => {
    expect(alvoDoFocoAoFechar(152, [])).toBeNull();
  });
});
