import { describe, expect, test } from "vitest";
import {
  amostraEstavel,
  analisarFiltros,
  blocosLinhaDoTempo,
  condicoesGrade,
  dataPorExtensoPtBr,
  diasDoRetiro,
  itemGaleria,
  mudancasDoFiltro,
  paginar,
  textoAlternativo,
  turnosDosChips,
  type LinhaFotoGaleria,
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
      "Foto — Santa Missa, domingo, 27 de setembro de 2026, 9 Recomeçar",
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
    ).toBe("Vídeo — Luau, sábado, 26 de setembro de 2026, 9 Recomeçar");
  });

  test("sem momento vira Geral, sem dia lógico", () => {
    expect(
      textoAlternativo({
        tipo: "foto",
        momentoNome: null,
        momentoDia: null,
        retiroTitulo: "9 Recomeçar",
      }),
    ).toBe("Foto — Geral, 9 Recomeçar");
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
    ).toBe("Foto — Adoração, quinta-feira, 7 de agosto de 2098, 9 Recomeçar");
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
    ).toBe("Foto — Santa Missa, domingo, 27 de setembro de 2026, 9 Recomeçar");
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
      "Foto — Santa Missa, domingo, 27 de setembro de 2026, 9 Recomeçar",
    );
  });

  test("vídeo: exibe o poster derivado", () => {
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
      "/midia/_teste/9-recomecar/derivadas/01DEF/poster",
    );
    expect(item.tipo).toBe("video");
    // lightbox: vídeo não tem média — o player toca o original
    expect(item.urlAmpliada).toBe(
      "/midia/_teste/9-recomecar/originais/01DEF.mp4",
    );
  });

  test("sem momento a legenda é Geral", () => {
    const item = itemGaleria(
      linha({ momento_nome: null, momento_dia: null }),
      "9 Recomeçar",
      "",
    );
    expect(item.legenda).toBe("Geral");
    expect(item.alt).toBe("Foto — Geral, 9 Recomeçar");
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
      "Foto — Ação social, sábado, 23 de agosto de 2098, 9 Recomeçar",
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

describe("analisarFiltros", () => {
  const dias = diasDoRetiro(RETIRO_DIAS);

  test("valores válidos passam normalizados", () => {
    expect(
      analisarFiltros({ dia: "dia-2", momento: "14", musica: "Aleluia" }, dias),
    ).toEqual({ dia: "dia-2", momento: 14, musica: "Aleluia" });
  });

  test("momento geral é o valor especial", () => {
    expect(analisarFiltros({ momento: "geral" }, dias)).toEqual({
      momento: "geral",
    });
  });

  test("valores inválidos são descartados em silêncio", () => {
    expect(
      analisarFiltros({ dia: "dia-9", momento: "abc", musica: "" }, dias),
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

  test("evento é excludente: descarta dia, momento e música", () => {
    expect(
      analisarFiltros(
        { evento: "51", dia: "dia-2", momento: "14", musica: "Aleluia" },
        dias,
      ),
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
          musica: "Aleluia",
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
      condicoesGrade({ momento: 14, musica: "Aleluia" }, faixas, dias),
    ).toEqual({
      sql: "f.momento_id = ? AND m.musica = ?",
      binds: [14, "Aleluia"],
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

describe("blocosLinhaDoTempo", () => {
  const momentos = [
    { id: 2, nome: "Vigília", dia: "2099-09-25", inicio: "2099-09-25 22:00:00", musica: null },
    { id: 1, nome: "Abertura", dia: "2099-09-25", inicio: "2099-09-25 18:00:00", musica: "Aleluia" },
    { id: 3, nome: "Missa", dia: "2099-09-26", inicio: "2099-09-26 08:00:00", musica: null },
  ];

  test("blocos em ordem cronológica, só momentos com fotos", () => {
    const blocos = blocosLinhaDoTempo(momentos, { 1: 5, 2: 0, 3: 2 });
    expect(blocos.map((b) => b.nome)).toEqual(["Abertura", "Missa"]);
    expect(blocos[0]).toEqual({
      momentoId: 1,
      nome: "Abertura",
      dia: "2099-09-25",
      musica: "Aleluia",
      total: 5,
    });
  });

  test("momento sem contagem registrada conta como zero", () => {
    expect(blocosLinhaDoTempo(momentos, {})).toEqual([]);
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

  test("dado ?dia=dia-1 com manhã ou tarde, então só o dia fica; com noite, o turno fica", () => {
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

describe("mudancasDoFiltro (URL dos chips)", () => {
  test("ligar, tirar ou trocar o dia tira o turno", () => {
    expect(mudancasDoFiltro("dia", "dia-2").turno).toBeNull();
    expect(mudancasDoFiltro("dia", null).turno).toBeNull();
  });

  test("ligar evento ou álbum tira o turno", () => {
    expect(mudancasDoFiltro("evento", "5").turno).toBeNull();
    expect(mudancasDoFiltro("album", "7").turno).toBeNull();
  });

  test("trocar o turno mantém o dia; trocar o momento mantém o turno", () => {
    const turno = mudancasDoFiltro("turno", "tarde");
    expect(turno.turno).toBe("tarde");
    expect("dia" in turno).toBe(false);
    expect("turno" in mudancasDoFiltro("momento", "14")).toBe(false);
  });

  test("toda troca volta à página 1 e fecha o lightbox", () => {
    for (const chave of ["dia", "turno", "momento", "musica", "evento", "album"]) {
      const m = mudancasDoFiltro(chave, "x");
      expect(m.pagina).toBeNull();
      expect(m.foto).toBeNull();
    }
  });
});

describe("turnosDosChips", () => {
  test("sem dia, nenhum chip", () => {
    expect(turnosDosChips(undefined, ["manha"], undefined)).toEqual([]);
  });

  test("dado o dia 2 com fotos de manhã e de noite, então Manhã e Noite", () => {
    expect(turnosDosChips("dia-2", ["manha", "noite"], undefined)).toEqual([
      "manha",
      "noite",
    ]);
  });

  test("dado o dia 1, então só Noite, mesmo que manhã ou tarde cheguem na lista", () => {
    expect(turnosDosChips("dia-1", ["manha", "noite"], "tarde")).toEqual(["noite"]);
  });

  test("dado ?turno=tarde ativo sem foto na tarde, então Manhã, Tarde e Noite, em ordem", () => {
    expect(turnosDosChips("dia-2", ["manha", "noite"], "tarde")).toEqual([
      "manha",
      "tarde",
      "noite",
    ]);
  });
});
