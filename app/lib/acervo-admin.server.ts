// Grade do apagar, na tela de upload do admin: o acervo INTEIRO da edição.
// Diferente das consultas de retiro-publico.server.ts, esta NÃO leva a
// exclusão de álbum exclusivo: quem apaga precisa enxergar tudo. O filtro de
// dia é a mesma condição da pasta do dia no site (condicoesGrade), para a
// pessoa ver aqui o que vê lá, com a foto que só tem o dia à mão. A prova das
// duas coisas está em acervo-admin.server.test.ts.

import type { FaixaDia } from "./faixas";
import {
  analisarFiltros,
  condicoesGrade,
  type DiaDoRetiro,
  type FiltrosGrade,
  type LinhaFotoGaleria,
} from "./galeria";
import { ehOrdinal, rotuloDoOrdinal } from "./lugar";
import { COLUNAS_GRADE } from "./retiro-publico.server";

// em_album conta qualquer álbum: é o que a confirmação de apagar avisa.
export const COLUNAS_ACERVO = `${COLUNAS_GRADE}, f.manual, f.dia_manual,
  EXISTS (SELECT 1 FROM album_fotos af WHERE af.foto_id = f.id) AS em_album`;

export interface LinhaAcervo extends LinhaFotoGaleria {
  manual: number;
  dia_manual: string | null;
  em_album: number;
}

// Só dia e momento (com "geral"): música, evento e álbum não são filtros
// desta grade. Valor inválido é ignorado, como na grade do site.
export function consultaAcervoAdmin(
  retiroId: number,
  brutos: { dia?: string; momento?: string },
  faixas: FaixaDia[],
  dias: DiaDoRetiro[],
): { de: string; binds: (string | number)[]; filtros: FiltrosGrade } {
  const filtros = analisarFiltros(
    { dia: brutos.dia, momento: brutos.momento },
    dias,
  );
  const cond = condicoesGrade(filtros, faixas, dias);
  const onde = cond.sql ? ` AND ${cond.sql}` : "";
  return {
    de: `FROM fotos f
    LEFT JOIN momentos m ON m.id = f.momento_id
    LEFT JOIN eventos e ON e.id = f.evento_id
   WHERE f.retiro_id = ?${onde}`,
    binds: [retiroId, ...cond.binds],
    filtros,
  };
}

export function legendaAcervo(linha: {
  momento_nome: string | null;
  evento_nome: string | null;
  manual: number;
  dia_manual: string | null;
  em_album: number;
}): string {
  const lugar =
    linha.momento_nome ??
    linha.evento_nome ??
    (ehOrdinal(linha.dia_manual)
      ? `${rotuloDoOrdinal(linha.dia_manual)}, sem momento`
      : "Geral");
  const partes = [lugar];
  if (linha.manual === 1) partes.push("à mão");
  if (linha.em_album === 1) partes.push("em álbum");
  return partes.join(" · ");
}
