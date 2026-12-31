import { describe, expect, test } from "vitest";
import {
  DE_FOTOS,
  SEM_ALBUM_EXCLUSIVO,
  SQL_EVENTOS_COM_FOTOS,
  SQL_EVENTO_EXISTE,
  SQL_IDS_POR_MOMENTO,
  SQL_ITENS_POR_IDS,
  SQL_MOMENTOS_COM_FOTO_PUBLICA,
  SQL_MOMENTOS_DO_DIA,
  SQL_MOMENTOS_DO_RETIRO,
  SQL_RESERVA,
  SQL_TEM_GERAL,
} from "./retiro-publico.server";

// Exclusividade (Bloco C): foto em álbum exclusivo sai de TODAS as grades
// temporais públicas e existe só no álbum. A garantia estrutural é um único
// fragmento de exclusão embutido em cada consulta temporal deste módulo —
// estes testes provam a presença do fragmento em cada uma; o comportamento
// do SQL em si (some da grade; removida do álbum, reaparece) é provado na
// sanidade contra o banco local com as mesmas consultas.

describe("fragmento de exclusão", () => {
  test("é o NOT EXISTS sobre vínculo em álbum exclusivo da foto corrente", () => {
    expect(SEM_ALBUM_EXCLUSIVO).toContain("NOT EXISTS");
    expect(SEM_ALBUM_EXCLUSIVO).toContain("a.exclusivo = 1");
    expect(SEM_ALBUM_EXCLUSIVO).toContain("af.foto_id = f.id");
  });
});

describe("toda consulta temporal pública embute a exclusão", () => {
  const consultas: Record<string, string> = {
    "grade única e contagens (DE_FOTOS)": DE_FOTOS,
    "ids por momento (linha do tempo)": SQL_IDS_POR_MOMENTO,
    "fotos pelos ids (linha do tempo e página do retiro)": SQL_ITENS_POR_IDS,
    "eventos com fotos (abas da grade)": SQL_EVENTOS_COM_FOTOS,
    "fotos de reserva da página do retiro": SQL_RESERVA,
    "existe foto Geral (aba Geral, em Extras)": SQL_TEM_GERAL,
    "momentos do dia com fotos (pastas do dia)": SQL_MOMENTOS_DO_DIA,
    "momentos com foto pública (?momento= e abas da grade)": SQL_MOMENTOS_COM_FOTO_PUBLICA,
  };
  for (const [nome, sql] of Object.entries(consultas)) {
    test(nome, () => {
      expect(sql).toContain(SEM_ALBUM_EXCLUSIVO);
    });
  }
});

// O cronograma da edição é consulta ESTRUTURAL, não de conteúdo: ela dá as
// datas que montam as faixas dos dias, e nada dela vai para o navegador. Por
// isso não fala de fotos, e por isso não entra na tabela acima.
describe("cronograma da edição (faixas dos dias)", () => {
  test("lê momentos, sem tocar em fotos", () => {
    expect(SQL_MOMENTOS_DO_RETIRO).toContain("FROM momentos");
    expect(SQL_MOMENTOS_DO_RETIRO).not.toContain("fotos");
  });

  test("traz dia e início, que são o dia lógico e o turno do momento", () => {
    expect(SQL_MOMENTOS_DO_RETIRO).toContain("dia");
    expect(SQL_MOMENTOS_DO_RETIRO).toContain("inicio");
  });
});

// Também estrutural: diz se o evento do endereço, que ficou sem foto pública, ainda
// existe no retiro. O nome dele não pode sair, então a consulta nem o lê.
describe("evento que existe", () => {
  test("não toca em fotos nem lê o nome", () => {
    expect(SQL_EVENTO_EXISTE).not.toContain("fotos");
    expect(SQL_EVENTO_EXISTE).not.toContain("nome");
  });
});
