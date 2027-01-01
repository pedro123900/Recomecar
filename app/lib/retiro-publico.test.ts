import { describe, expect, test } from "vitest";
import { SQL_FAZER_LISTA } from "./lista-do-acervo.server";
import {
  SEM_ALBUM_EXCLUSIVO,
  SQL_EVENTO_EXISTE,
  SQL_ITENS_POR_IDS,
  SQL_RESERVA,
} from "./retiro-publico.server";

// Exclusividade (Bloco C): foto em álbum exclusivo sai de TODAS as grades
// temporais públicas e existe só no álbum. A garantia estrutural é um único
// fragmento de exclusão embutido em cada consulta temporal pública. Estes testes
// provam a presença dele em cada uma; o comportamento do SQL em si (some da
// grade; removida do álbum, reaparece) é de lista-do-acervo.test.ts e de
// routes/admin/lista-esquecida.test.ts.

describe("fragmento de exclusão", () => {
  test("é o NOT EXISTS sobre vínculo em álbum exclusivo da foto corrente", () => {
    expect(SEM_ALBUM_EXCLUSIVO).toContain("NOT EXISTS");
    expect(SEM_ALBUM_EXCLUSIVO).toContain("a.exclusivo = 1");
    expect(SEM_ALBUM_EXCLUSIVO).toContain("af.foto_id = f.id");
  });
});

describe("toda consulta temporal pública embute a exclusão", () => {
  const consultas: Record<string, string> = {
    "a lista pronta do retiro (grade, abas, pastas e linha do tempo)": SQL_FAZER_LISTA,
    "fotos pelos ids (grade, linha do tempo e página do retiro)": SQL_ITENS_POR_IDS,
    "fotos de reserva da página do retiro": SQL_RESERVA,
  };
  // a cada leitura da tabela, e não uma vez por consulta: a lista lê as fotos em duas partes
  const quantas = (sql: string, trecho: string) => sql.split(trecho).length - 1;
  for (const [nome, sql] of Object.entries(consultas)) {
    test(nome, () => {
      expect(quantas(sql, "fotos f")).toBeGreaterThan(0);
      expect(quantas(sql, SEM_ALBUM_EXCLUSIVO)).toBe(quantas(sql, "fotos f"));
    });
  }
});

// Consulta estrutural, e não de conteúdo: diz se o evento do endereço, que ficou sem foto
// pública, ainda existe no retiro. O nome dele não pode sair, então a consulta nem o lê.
describe("evento que existe", () => {
  test("não toca em fotos nem lê o nome", () => {
    expect(SQL_EVENTO_EXISTE).not.toContain("fotos");
    expect(SQL_EVENTO_EXISTE).not.toContain("nome");
  });
});
