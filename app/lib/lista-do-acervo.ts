// As contas em cima da lista pronta de um retiro (migration 0010): que fotos públicas ele tem, na
// ordem da grade, e onde cada uma está. As páginas públicas contam, filtram e paginam por aqui.
// Funções puras: quem lê e guarda a lista é lista-do-acervo.server.ts.

import type { AlbumPublico } from "./albuns.server";
import { diaDaFoto, faixasDosDias } from "./faixas";
import {
  diasDoRetiro,
  ordinalDoDia,
  type DiaDoRetiro,
  type FiltrosGrade,
  type MomentoDoFiltro,
  type OrdinalDia,
} from "./galeria";
import type { MomentoLido } from "./linha-do-tempo";
import { agruparPorTurno, turnoDoMomento } from "./turnos";

type MomentoDaLista = Omit<MomentoLido, "total" | "fotos" | "paginas">;

// O conteúdo guardado, como SQL_FAZER_LISTA o escreve.
interface FotosDaLista {
  ids: number[];
  // positivo é o momento, negativo é o evento, e zero é Geral
  lugares: number[];
  videos: number[];
  // só as de Geral, com o que diz em que dia cada uma aparece
  geral: [id: number, capturadaEm: string | null, diaManual: OrdinalDia | null][];
}
interface Conteudo {
  comData: FotosDaLista;
  semData: FotosDaLista;
  momentos: MomentoDaLista[];
  eventos: { id: number; nome: string; data: string }[];
  albuns: AlbumPublico[];
}

export interface FotoDoAcervo {
  id: number;
  video: boolean;
  momento: number | null;
  evento: number | null;
  // o dia do retiro em que ela aparece; nulo = nenhum
  dia: OrdinalDia | null;
}

export interface Acervo {
  dias: DiaDoRetiro[];
  // na ordem da grade: a hora, com as sem data no fim
  fotos: FotoDoAcervo[];
  // as fotos de cada momento, na mesma ordem; momento sem foto pública não está aqui
  idsDoMomento: Map<number, number[]>;
  // O cronograma inteiro, em ordem. É para as contas do servidor, e NUNCA vai para o navegador:
  // numa edição publicada antes do retiro, ele revelaria as surpresas.
  cronograma: MomentoDaLista[];
  // Só os momentos com foto pública, os únicos que existem para fora (decisão do Pedro em
  // 21/12/2026, no PR #20): sem ela, nem o nome aparece.
  momentos: MomentoDoFiltro[];
  // os da Preparação, também só os que têm foto
  eventos: { id: number; nome: string; data: string; total: number }[];
  albuns: AlbumPublico[];
  // se há foto fora dos dois sistemas temporais, que é a aba Geral
  geral: boolean;
}

export function abrirLista(conteudo: string, retiro: Parameters<typeof diasDoRetiro>[0]): Acervo {
  const { comData, semData, momentos, eventos, albuns } = JSON.parse(conteudo) as Conteudo;
  const dias = diasDoRetiro(retiro);
  const diaDoMomento = new Map(momentos.map((m) => [m.id, ordinalDoDia(dias, m.dia) ?? null]));
  const diaDaGeral = diasDasGerais([...comData.geral, ...semData.geral], dias, momentos);
  const videos = new Set([...comData.videos, ...semData.videos]);

  const fotos = [comData, semData].flatMap(({ ids, lugares }) =>
    ids.map((id, i): FotoDoAcervo => {
      const lugar = lugares[i];
      return {
        id,
        video: videos.has(id),
        momento: lugar > 0 ? lugar : null,
        evento: lugar < 0 ? -lugar : null,
        // foto de evento fica fora dos dias do retiro
        dia: (lugar > 0 ? diaDoMomento.get(lugar) : diaDaGeral.get(id)) ?? null,
      };
    }),
  );
  const idsDoMomento = new Map<number, number[]>();
  const doEvento = new Map<number, number>();
  for (const { id, momento, evento } of fotos) {
    if (evento !== null) doEvento.set(evento, (doEvento.get(evento) ?? 0) + 1);
    if (momento === null) continue;
    const ids = idsDoMomento.get(momento);
    if (ids) ids.push(id);
    else idsDoMomento.set(momento, [id]);
  }
  return {
    dias,
    fotos,
    idsDoMomento,
    cronograma: momentos,
    momentos: momentos
      .filter((m) => idsDoMomento.has(m.id))
      .map(({ id, nome, dia, inicio }) => ({ id, nome, dia, inicio })),
    eventos: eventos.flatMap((e) => {
      const total = doEvento.get(e.id);
      return total ? [{ ...e, total }] : [];
    }),
    albuns,
    geral: comData.geral.length + semData.geral.length > 0,
  };
}

// O dia de cada foto de Geral: o que a pessoa escolheu à mão ou, na que o motor deixou sem
// momento, o da faixa em que a hora dela cai (faixas.ts). É a regra de condicoesGrade, que a grade
// do admin faz em SQL.
function diasDasGerais(
  gerais: FotosDaLista["geral"],
  dias: DiaDoRetiro[],
  cronograma: { dia: string; inicio: string }[],
): Map<number, OrdinalDia | undefined> {
  const faixas = faixasDosDias(dias.map((d) => d.data), cronograma);
  return new Map(
    gerais.map(([id, capturadaEm, diaManual]) => {
      const herdado = diaDaFoto(faixas, capturadaEm);
      return [id, diaManual ?? (herdado ? ordinalDoDia(dias, herdado) : undefined)];
    }),
  );
}

// As fotos da grade com estes filtros, na ordem dela. O de álbum não passa por aqui: a ordem dele
// é a da curadoria, e a foto de álbum exclusivo não está na lista.
export function fotosDoFiltro(acervo: Acervo, filtros: FiltrosGrade): FotoDoAcervo[] {
  const { dia, turno, momento, evento } = filtros;
  // o turno é do momento: foto sem momento não tem
  const doTurno =
    dia && turno
      ? new Set(
          acervo.momentos
            .filter((m) => turnoDoMomento(dia, m.dia, m.inicio) === turno)
            .map((m) => m.id),
        )
      : null;
  return acervo.fotos.filter(
    (f) =>
      (!dia || f.dia === dia) &&
      (!doTurno || (f.momento !== null && doTurno.has(f.momento))) &&
      (momento === undefined ||
        (momento === "geral"
          ? f.momento === null && f.evento === null
          : f.momento === momento)) &&
      (!evento || f.evento === evento),
  );
}

// A pasta de um dia: os momentos com foto, por turno, e o total do dia, que conta também as fotos
// sem momento que caem nele.
export function pastaDoDia(acervo: Acervo, dia: DiaDoRetiro) {
  const momentos = acervo.momentos
    .filter((m) => m.dia === dia.data)
    .map(({ id, nome, inicio }) => ({
      id,
      nome,
      inicio,
      total: acervo.idsDoMomento.get(id)!.length,
    }));
  return {
    turnos: agruparPorTurno(dia.ordinal, dia.data, momentos),
    total: fotosDoFiltro(acervo, { dia: dia.ordinal }).length,
  };
}
