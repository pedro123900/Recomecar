// Consultas compartilhadas pelas rotas públicas da edição (Bloco A).
// Toda lógica de regra vive nas funções puras; aqui é só SQL com binds e
// montagem de itens. Desde o Bloco C, TODA consulta temporal pública vive neste
// módulo ou em lista-do-acervo.server.ts, com o SQL exportado: o teste
// (retiro-publico.test.ts) prova que cada uma embute a exclusão de álbum
// exclusivo; consulta temporal nova em rota, fora daqui, escapa da prova.
//
// Nenhuma daqui percorre as fotos do retiro: o D1 conta a linha percorrida, e
// contar e filtrar é da lista pronta (lista-do-acervo.server.ts).

import type { EdicaoNoAr } from "./card-de-edicao";
import { itemGaleria, sorteioEstavel, type ItemGaleria, type LinhaFotoGaleria } from "./galeria";
import { sortearPar } from "./par-de-fotos";
import { CORTE_TARDE } from "./turnos";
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

export const COLUNAS_GRADE = `f.id, f.arquivo_r2, f.tipo, f.largura, f.altura, f.duracao,
  m.nome AS momento_nome, m.dia AS momento_dia,
  e.nome AS evento_nome, e.data AS evento_data`;

// vídeos desta fase não têm capturada_em: vão para o fim, ordem estável
export const ORDEM_CRONOLOGICA = `ORDER BY (f.capturada_em IS NULL), f.capturada_em, f.id`;

// Os ids vão num valor só: o D1 aceita no máximo 100 por consulta, e a grade pede 120. O CROSS
// JOIN faz o banco partir deles; sem ele, o banco percorre todas as fotos do retiro para achar as
// pedidas.
export const SQL_ITENS_POR_IDS = `SELECT ${COLUNAS_GRADE}
   FROM json_each(?) pedida CROSS JOIN fotos f ON f.id = pedida.value
   LEFT JOIN momentos m ON m.id = f.momento_id LEFT JOIN eventos e ON e.id = f.evento_id
  WHERE f.retiro_id = ? AND ${SEM_ALBUM_EXCLUSIVO} ${ORDEM_CRONOLOGICA}`;

export async function itensPorIds(
  db: D1Database,
  retiro: Retiro,
  ids: number[],
  basePublica: string | undefined,
): Promise<ItemGaleria[]> {
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(SQL_ITENS_POR_IDS)
    .bind(JSON.stringify(ids), retiro.id)
    .all<LinhaFotoGaleria>();
  return results.map((l) => itemGaleria(l, retiro.titulo, basePublica));
}

// Separa o evento que ficou sem foto do que não existe mais neste retiro. Sem o
// nome de propósito: o que não tem foto não aparece para fora.
export const SQL_EVENTO_EXISTE = `SELECT 1 FROM eventos WHERE id = ? AND retiro_id = ?`;

export async function eventoExiste(
  db: D1Database,
  retiro: Retiro,
  eventoId: number,
): Promise<boolean> {
  const linha = await db.prepare(SQL_EVENTO_EXISTE).bind(eventoId, retiro.id).first();
  return linha !== null;
}

// ---------------------------------------------------------------------------
// A página do retiro enquanto o álbum "Instagramáveis" não existe ou está vazio.

// As candidatas: as 60 primeiras fotos com data, a partir de uma hora. É a página mais aberta
// do site, e o que ela lê do banco não pode crescer com o retiro.
export const SQL_RESERVA = `SELECT f.id, f.largura, f.altura FROM fotos f
  WHERE f.retiro_id = ? AND f.tipo = 'foto' AND f.capturada_em >= ? AND ${SEM_ALBUM_EXCLUSIVO}
  ORDER BY f.capturada_em, f.id LIMIT 60`;

// Sempre as mesmas duas, da tarde do segundo dia em diante, que é quando há mais luz. Sem duas
// ali, das primeiras do retiro. Vazio = o retiro não tem foto com data.
export async function parDeReserva(
  db: D1Database,
  retiro: Retiro,
  basePublica: string | undefined,
): Promise<ItemGaleria[]> {
  let ids: number[] = [];
  for (const desde of [`${retiro.data_dia2} ${CORTE_TARDE}`, ""]) {
    const { results } = await db
      .prepare(SQL_RESERVA)
      .bind(retiro.id, desde)
      .all<{ id: number; largura: number; altura: number }>();
    ids = sortearPar(results, sorteioEstavel(`reserva:${retiro.slug}`)).map((f) => f.id);
    if (ids.length === 2) break;
  }
  const itens = await itensPorIds(db, retiro, ids, basePublica);
  // a em pé primeiro, como o sorteio devolveu
  return itens.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

// Se o retiro já tem alguma foto ou vídeo, em qualquer lugar: sem nada, os caminhos da
// página dele levariam a páginas vazias.
export const SQL_TEM_MIDIA = `SELECT 1 FROM fotos WHERE retiro_id = ? LIMIT 1`;

export async function temMidia(db: D1Database, retiro: Retiro): Promise<boolean> {
  return (await db.prepare(SQL_TEM_MIDIA).bind(retiro.id).first()) !== null;
}

// As edições da página Retiros: as publicadas, da mais nova para a mais velha. De cada uma lê só
// a primeira foto, no índice.
export const SQL_EDICOES_NO_AR = `SELECT r.serie, r.numero, r.slug, r.link_drive, r.tema,
    EXISTS (SELECT 1 FROM fotos WHERE retiro_id = r.id) AS tem_midia
  FROM retiros r WHERE r.publicado = 1 ORDER BY r.data_dia1 DESC`;

export async function edicoesNoAr(db: D1Database): Promise<EdicaoNoAr[]> {
  return (await db.prepare(SQL_EDICOES_NO_AR).all<EdicaoNoAr>()).results;
}
