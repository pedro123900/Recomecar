// Consultas compartilhadas pelas rotas públicas da edição (Bloco A).
// Toda lógica de regra vive nas funções puras (faixas.ts, galeria.ts);
// aqui é só SQL com binds e montagem de itens. Desde o Bloco C, TODA consulta
// temporal pública vive neste módulo, com o SQL exportado — o teste
// (retiro-publico.test.ts) prova que cada uma embute a exclusão de álbum
// exclusivo; consulta temporal nova em rota, fora daqui, escapa da prova.

import { faixasDosDias, type FaixaDia } from "./faixas";
import {
  condicoesGrade,
  diasDoRetiro,
  itemGaleria,
  type DiaDoRetiro,
  type ItemGaleria,
  type LinhaFotoGaleria,
  type MomentoDoFiltro,
  type OrdinalDia,
} from "./galeria";
import { agruparPorTurno, type GrupoDoTurno } from "./turnos";
import type { Retiro } from "./tipos";

// Exclusividade (Bloco C, decisão fechada): foto em álbum exclusivo sai de
// todas as grades temporais públicas e existe só no álbum. momento_id e
// evento_id permanecem gravados — dado é fato, exibição é escolha; nada é
// desnormalizado, a exclusão é computada aqui. A curadoria do admin NÃO usa
// este módulo (precisa ver o acervo inteiro).
export const SEM_ALBUM_EXCLUSIVO = `NOT EXISTS (SELECT 1 FROM album_fotos af
    JOIN albuns a ON a.id = af.album_id AND a.exclusivo = 1
    WHERE af.foto_id = f.id)`;

export async function carregarRetiroPublicado(
  db: D1Database,
  slug: string,
): Promise<Retiro> {
  // página pública: edição não publicada não existe para fora
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ? AND publicado = 1")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

// Cronograma inteiro da edição, estrutural: serve as faixas dos dias (a
// herança de dia da foto Geral começa no primeiro momento do dia, tenha ele
// foto ou não). Não fala de fotos de propósito, e por isso NUNCA vai para o
// navegador: a grade usa só as datas dele.
export const SQL_MOMENTOS_DO_RETIRO = `SELECT id, nome, dia, inicio FROM momentos
  WHERE retiro_id = ? ORDER BY inicio, id`;

// Momentos com pelo menos uma foto pública (fora de álbum exclusivo): os únicos
// que a grade conhece para conferir o ?momento= da URL, completar o dia e
// montar os chips (decisão do Pedro em 21/12/2026, no PR #20). Momento sem foto
// pública não existe para fora, nem o nome: numa edição publicada antes do
// retiro, o cronograma inteiro revelaria as surpresas.
export const SQL_MOMENTOS_COM_FOTO_PUBLICA = `SELECT m.id, m.nome, m.dia, m.inicio
   FROM momentos m
  WHERE m.retiro_id = ?
    AND EXISTS (SELECT 1 FROM fotos f
                 WHERE f.momento_id = m.id AND ${SEM_ALBUM_EXCLUSIVO})
  ORDER BY m.inicio, m.id`;

export async function momentosComFotoPublica(
  db: D1Database,
  retiro: Retiro,
): Promise<MomentoDoFiltro[]> {
  const { results } = await db
    .prepare(SQL_MOMENTOS_COM_FOTO_PUBLICA)
    .bind(retiro.id)
    .all<MomentoDoFiltro>();
  return results;
}

export async function momentosDoRetiro(
  db: D1Database,
  retiro: Retiro,
): Promise<MomentoDoFiltro[]> {
  const { results } = await db
    .prepare(SQL_MOMENTOS_DO_RETIRO)
    .bind(retiro.id)
    .all<MomentoDoFiltro>();
  return results;
}

export async function faixasDoRetiro(
  db: D1Database,
  retiro: Retiro,
): Promise<FaixaDia[]> {
  return faixasDoCronograma(retiro, await momentosDoRetiro(db, retiro));
}

// As faixas a partir de um cronograma já lido: a grade lê o cronograma uma vez
// só e serve as duas coisas com ele.
export function faixasDoCronograma(
  retiro: Retiro,
  momentos: { dia: string; inicio: string }[],
): FaixaDia[] {
  return faixasDosDias(
    diasDoRetiro(retiro).map((d) => d.data),
    momentos,
  );
}

export const COLUNAS_GRADE = `f.id, f.arquivo_r2, f.tipo, f.largura, f.altura, f.duracao,
  m.nome AS momento_nome, m.dia AS momento_dia,
  e.nome AS evento_nome, e.data AS evento_data`;

// O topo da grade conta por tipo ("12 fotos e 2 vídeos"): serve a grade do
// tempo, junto de DE_FOTOS, e a do álbum (albuns.server).
export const CONTAGEM_POR_TIPO = `COUNT(*) AS total,
  COUNT(CASE WHEN f.tipo = 'video' THEN 1 END) AS videos`;

export const DE_FOTOS = `FROM fotos f LEFT JOIN momentos m ON m.id = f.momento_id
  LEFT JOIN eventos e ON e.id = f.evento_id
  WHERE f.retiro_id = ? AND ${SEM_ALBUM_EXCLUSIVO}`;

// vídeos desta fase não têm capturada_em: vão para o fim, ordem estável
export const ORDEM_CRONOLOGICA = `ORDER BY (f.capturada_em IS NULL), f.capturada_em, f.id`;

export async function itensPorIds(
  db: D1Database,
  retiro: Retiro,
  ids: number[],
  basePublica: string | undefined,
): Promise<ItemGaleria[]> {
  if (ids.length === 0) return [];
  const marcadores = ids.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      `SELECT ${COLUNAS_GRADE} ${DE_FOTOS} AND f.id IN (${marcadores}) ${ORDEM_CRONOLOGICA}`,
    )
    .bind(retiro.id, ...ids)
    .all<LinhaFotoGaleria>();
  return results.map((l) => itemGaleria(l, retiro.titulo, basePublica));
}

// Eventos de Preparação COM fotos (o público mostra o que tem; evento vazio
// só aparece no admin), na ordem do dia: data, depois horário.
export const SQL_EVENTOS_COM_FOTOS = `SELECT e.id, e.nome, e.data, COUNT(f.id) AS total
   FROM eventos e JOIN fotos f ON f.evento_id = e.id AND ${SEM_ALBUM_EXCLUSIVO}
  WHERE e.retiro_id = ?
  GROUP BY e.id
  ORDER BY e.data, e.horario, e.id`;

export async function eventosComFotos(
  db: D1Database,
  retiro: Retiro,
): Promise<{ id: number; nome: string; data: string; total: number }[]> {
  const { results } = await db
    .prepare(SQL_EVENTOS_COM_FOTOS)
    .bind(retiro.id)
    .all<{ id: number; nome: string; data: string; total: number }>();
  return results;
}

// Ids das fotos de evento em ordem cronológica — base barata (só inteiros)
// para as amostras estáveis da seção Preparação da capa.
export const SQL_IDS_POR_EVENTO = `SELECT f.id, f.evento_id FROM fotos f
  WHERE f.retiro_id = ? AND f.evento_id IS NOT NULL AND ${SEM_ALBUM_EXCLUSIVO}
  ORDER BY (f.capturada_em IS NULL), f.capturada_em, f.id`;

export async function idsPorEvento(
  db: D1Database,
  retiro: Retiro,
): Promise<{ id: number; evento_id: number }[]> {
  const { results } = await db
    .prepare(SQL_IDS_POR_EVENTO)
    .bind(retiro.id)
    .all<{ id: number; evento_id: number }>();
  return results;
}

// Ids de todas as fotos do retiro em ordem cronológica, com o momento —
// base barata (só inteiros) para amostras estáveis e agrupamentos.
export const SQL_IDS_POR_MOMENTO = `SELECT f.id, f.momento_id FROM fotos f
  WHERE f.retiro_id = ? AND ${SEM_ALBUM_EXCLUSIVO}
  ORDER BY (f.capturada_em IS NULL), f.capturada_em, f.id`;

export async function idsPorMomento(
  db: D1Database,
  retiro: Retiro,
): Promise<{ id: number; momento_id: number | null }[]> {
  const { results } = await db
    .prepare(SQL_IDS_POR_MOMENTO)
    .bind(retiro.id)
    .all<{ id: number; momento_id: number | null }>();
  return results;
}

// ---------------------------------------------------------------------------
// Dados dos chips e das pastas — só o que existe no acervo público.

// Geral = fora dos DOIS sistemas temporais (foto de evento não conta)
export const SQL_TEM_GERAL = `SELECT COUNT(*) AS total FROM fotos f
  WHERE f.retiro_id = ? AND f.momento_id IS NULL AND f.evento_id IS NULL
    AND ${SEM_ALBUM_EXCLUSIVO}`;

export async function temGeral(db: D1Database, retiro: Retiro): Promise<boolean> {
  const linha = await db
    .prepare(SQL_TEM_GERAL)
    .bind(retiro.id)
    .first<{ total: number }>();
  return (linha?.total ?? 0) > 0;
}

// "Geral" de um dia: as fotos fora de momento e de evento que aquele dia
// mostra, que são a Geral herdada pela faixa e a colocada à mão só no dia. Sai
// da MESMA condicoesGrade da grade com ?dia= e ?momento=geral, então o chip
// nunca aparece sem foto nem some com foto. A exclusão de álbum exclusivo vem
// do DE_FOTOS.
export function consultaGeralDoDia(
  retiroId: number,
  dia: OrdinalDia,
  faixas: FaixaDia[],
  dias: DiaDoRetiro[],
): { sql: string; binds: (string | number)[] } {
  const cond = condicoesGrade({ dia, momento: "geral" }, faixas, dias);
  return {
    sql: `SELECT COUNT(*) AS total ${DE_FOTOS} AND ${cond.sql}`,
    binds: [retiroId, ...cond.binds],
  };
}

export async function temGeralDoDia(
  db: D1Database,
  retiro: Retiro,
  dia: OrdinalDia,
  faixas: FaixaDia[],
  dias: DiaDoRetiro[],
): Promise<boolean> {
  const consulta = consultaGeralDoDia(retiro.id, dia, faixas, dias);
  const linha = await db
    .prepare(consulta.sql)
    .bind(...consulta.binds)
    .first<{ total: number }>();
  return (linha?.total ?? 0) > 0;
}

export const SQL_MUSICAS_COM_FOTOS = `SELECT DISTINCT m.musica
   FROM momentos m JOIN fotos f ON f.momento_id = m.id AND ${SEM_ALBUM_EXCLUSIVO}
  WHERE m.retiro_id = ? AND m.musica IS NOT NULL ORDER BY m.musica`;

export async function musicasComFotos(
  db: D1Database,
  retiro: Retiro,
): Promise<string[]> {
  const { results } = await db
    .prepare(SQL_MUSICAS_COM_FOTOS)
    .bind(retiro.id)
    .all<{ musica: string }>();
  return results.map((m) => m.musica);
}

// pastas de momento do dia: só as que têm fotos (o público mostra o que tem)
export const SQL_MOMENTOS_DO_DIA = `SELECT m.id, m.nome, m.inicio, COUNT(f.id) AS total
   FROM momentos m JOIN fotos f ON f.momento_id = m.id AND ${SEM_ALBUM_EXCLUSIVO}
  WHERE m.retiro_id = ? AND m.dia = ?
  GROUP BY m.id
  ORDER BY m.inicio`;

export async function momentosDoDiaComFotos(
  db: D1Database,
  retiro: Retiro,
  dia: string,
): Promise<{ id: number; nome: string; inicio: string; total: number }[]> {
  const { results } = await db
    .prepare(SQL_MOMENTOS_DO_DIA)
    .bind(retiro.id, dia)
    .all<{ id: number; nome: string; inicio: string; total: number }>();
  return results;
}

// Turnos da pasta do dia (e dos chips de turno da grade): os mesmos momentos
// com foto, agrupados por turnoDoMomento. Sem SQL próprio: a exclusão de
// álbum exclusivo vem de SQL_MOMENTOS_DO_DIA.
export async function turnosDoDiaComFotos(
  db: D1Database,
  retiro: Retiro,
  dia: DiaDoRetiro,
): Promise<
  GrupoDoTurno<{ id: number; nome: string; inicio: string; total: number }>[]
> {
  const momentos = await momentosDoDiaComFotos(db, retiro, dia.data);
  return agruparPorTurno(dia.ordinal, dia.data, momentos);
}
