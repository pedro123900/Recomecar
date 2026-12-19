import { describe, expect, test } from "vitest";
import {
  COLUNAS_ACERVO,
  consultaAcervoAdmin,
  legendaAcervo,
} from "./acervo-admin.server";
import { condicoesGrade, diasDoRetiro } from "./galeria";
import { SEM_ALBUM_EXCLUSIVO } from "./retiro-publico.server";

// Grade do apagar (tela de upload do admin): mostra TODAS as fotos da edição,
// inclusive as de álbum exclusivo, e o filtro de dia é a mesma condição da
// pasta do dia no site (condicoesGrade), sem a exclusão de álbum exclusivo.
// Como em retiro-publico.test.ts, a prova aqui é estrutural (o SQL montado);
// o comportamento contra o banco é conferido no dev.

const dias = diasDoRetiro({
  data_pre: "2099-09-19",
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
});
const faixas = [
  { data: "2099-09-25", inicio: "2099-09-25 00:00:00", fim: "2099-09-26 08:00:00" },
  { data: "2099-09-26", inicio: "2099-09-26 08:00:00", fim: "2099-09-27 08:00:00" },
];

describe("consultaAcervoAdmin", () => {
  const combinacoes = [
    {},
    { dia: "dia-1" },
    { dia: "dia-3" },
    { momento: "14" },
    { momento: "geral" },
    { dia: "dia-2", momento: "geral" },
  ];

  test("nenhuma combinação de filtros leva a exclusão de álbum exclusivo", () => {
    for (const brutos of combinacoes) {
      const { de } = consultaAcervoAdmin(7, brutos, faixas, dias);
      expect(de).not.toContain(SEM_ALBUM_EXCLUSIVO);
      expect(de).not.toContain("exclusivo");
      expect(de).not.toContain("NOT EXISTS");
    }
  });

  test("sem filtro: todas as fotos do retiro, e só dele", () => {
    const { de, binds } = consultaAcervoAdmin(7, {}, faixas, dias);
    expect(de).toContain("FROM fotos f");
    expect(de.endsWith("WHERE f.retiro_id = ?")).toBe(true);
    expect(binds).toEqual([7]);
  });

  test("o filtro de dia é a condição da pasta do dia no site, com faixa", () => {
    const pasta = condicoesGrade({ dia: "dia-2" }, faixas, dias);
    const { de, binds } = consultaAcervoAdmin(7, { dia: "dia-2" }, faixas, dias);
    expect(de.endsWith(`WHERE f.retiro_id = ? AND ${pasta.sql}`)).toBe(true);
    expect(binds).toEqual([7, ...pasta.binds]);
  });

  test("o filtro de dia é a condição da pasta do dia no site, sem faixa", () => {
    const pasta = condicoesGrade({ dia: "dia-3" }, faixas, dias);
    const { de, binds } = consultaAcervoAdmin(7, { dia: "dia-3" }, faixas, dias);
    expect(de.endsWith(`WHERE f.retiro_id = ? AND ${pasta.sql}`)).toBe(true);
    expect(binds).toEqual([7, ...pasta.binds]);
  });

  test("filtros de momento e de Geral são os da grade do site", () => {
    for (const momento of ["14", "geral"]) {
      const filtro = momento === "geral" ? ("geral" as const) : Number(momento);
      const grade = condicoesGrade({ momento: filtro }, faixas, dias);
      const { de, binds } = consultaAcervoAdmin(7, { momento }, faixas, dias);
      expect(de.endsWith(`WHERE f.retiro_id = ? AND ${grade.sql}`)).toBe(true);
      expect(binds).toEqual([7, ...grade.binds]);
    }
  });

  test("filtro inválido é ignorado", () => {
    const { binds, filtros } = consultaAcervoAdmin(
      7,
      { dia: "dia-9", momento: "abc" },
      faixas,
      dias,
    );
    expect(binds).toEqual([7]);
    expect(filtros).toEqual({});
  });

  test("as colunas trazem a marca de foto à mão, o dia à mão e se está em álbum", () => {
    expect(COLUNAS_ACERVO).toContain("f.manual");
    expect(COLUNAS_ACERVO).toContain("f.dia_manual");
    expect(COLUNAS_ACERVO).toContain("AS em_album");
    // em_album conta qualquer álbum, exclusivo ou não
    expect(COLUNAS_ACERVO).not.toContain("exclusivo");
  });
});

describe("legendaAcervo: o lugar de cada item na grade do apagar", () => {
  const linha = {
    momento_nome: null as string | null,
    evento_nome: null as string | null,
    manual: 0,
    dia_manual: null as string | null,
    em_album: 0,
  };

  test("foto do motor num momento", () => {
    expect(legendaAcervo({ ...linha, momento_nome: "Momento A" })).toBe("Momento A");
  });

  test("foto à mão num momento, em álbum", () => {
    expect(
      legendaAcervo({ ...linha, momento_nome: "Momento A", manual: 1, dia_manual: "dia-2", em_album: 1 }),
    ).toBe("Momento A · à mão · em álbum");
  });

  test("foto à mão só com o dia", () => {
    expect(legendaAcervo({ ...linha, manual: 1, dia_manual: "dia-2" })).toBe(
      "Dia 2, sem momento · à mão",
    );
  });

  test("evento de Preparação e Geral", () => {
    expect(legendaAcervo({ ...linha, evento_nome: "Ação B" })).toBe("Ação B");
    expect(legendaAcervo(linha)).toBe("Geral");
  });
});
