// Consultas públicas CURADAS (Bloco C): álbuns são sobreposição fora do
// tempo, e por isso este módulo é deliberadamente separado de
// retiro-publico.server.ts — lá, toda consulta temporal embute o fragmento
// SEM_ALBUM_EXCLUSIVO (com prova por teste); aqui, NENHUMA consulta o embute,
// porque o álbum é justamente o único lugar onde a foto de álbum exclusivo
// aparece (prova espelhada em albuns.server.test.ts). A curadoria do admin
// não usa nem um módulo nem o outro: enxerga o acervo inteiro.

import { ehInstagramaveis } from "./albuns";
import {
  FOTOS_POR_PAGINA,
  itemGaleria,
  type ItemGaleria,
  type LinhaFotoGaleria,
} from "./galeria";
import type { Leitura } from "./ler-e-gravar.server";
import { sortearPar, type Par } from "./par-de-fotos";
import { COLUNAS_GRADE } from "./retiro-publico.server";
import type { Retiro } from "./tipos";

// Álbum vazio some do público (mesma regra do evento de Preparação): o JOIN
// estrito com album_fotos só devolve álbum com pelo menos um vínculo. Vai dentro da lista
// pronta do retiro (lista-do-acervo.server.ts), onde o ?1 é o id dele.
export const SQL_ALBUNS_COM_FOTOS = `SELECT a.id, a.nome, a.grupo, a.cor, a.exclusivo,
    COUNT(af.foto_id) AS total
   FROM albuns a JOIN album_fotos af ON af.album_id = a.id
  WHERE a.retiro_id = ?1
  GROUP BY a.id
  ORDER BY a.ordem, a.id`;

export interface AlbumPublico {
  id: number;
  nome: string;
  grupo: string | null;
  cor: string | null;
  exclusivo: number;
  total: number;
}

// A ordem é a manual da curadoria (af.ordem), nunca a cronológica: álbum é
// narrativa montada pela Holly. O filtro por retiro_id barra id de álbum de
// outra edição colado na URL.
export const SQL_FOTOS_DO_ALBUM = `SELECT ${COLUNAS_GRADE}
   FROM album_fotos af
   JOIN fotos f ON f.id = af.foto_id
   LEFT JOIN momentos m ON m.id = f.momento_id
   LEFT JOIN eventos e ON e.id = f.evento_id
  WHERE af.album_id = ? AND f.retiro_id = ?
  ORDER BY af.ordem, af.foto_id`;

export async function itensDoAlbum(
  db: D1Database,
  retiro: Retiro,
  albumId: number,
  basePublica: string | undefined,
  limite: number,
  offset = 0,
): Promise<ItemGaleria[]> {
  const { results } = await db
    .prepare(`${SQL_FOTOS_DO_ALBUM} LIMIT ? OFFSET ?`)
    .bind(albumId, retiro.id, limite, offset)
    .all<LinhaFotoGaleria>();
  return results.map((l) => itemGaleria(l, retiro.titulo, basePublica));
}

// O topo da grade conta por tipo ("12 fotos e 2 vídeos").
export const SQL_CONTAR_FOTOS_DO_ALBUM = `SELECT COUNT(*) AS total,
    COUNT(CASE WHEN f.tipo = 'video' THEN 1 END) AS videos
   FROM album_fotos af JOIN fotos f ON f.id = af.foto_id
  WHERE af.album_id = ? AND f.retiro_id = ?`;

export async function contarFotosDoAlbum(
  db: D1Database,
  retiro: Retiro,
  albumId: number,
): Promise<{ total: number; videos: number }> {
  const linha = await db
    .prepare(SQL_CONTAR_FOTOS_DO_ALBUM)
    .bind(albumId, retiro.id)
    .first<{ total: number; videos: number }>();
  return linha ?? { total: 0, videos: 0 };
}

// Separa o álbum que ficou sem foto do que não existe mais neste retiro. Sem o
// nome de propósito: o que não tem foto não aparece para fora.
export const SQL_ALBUM_EXISTE = `SELECT 1 FROM albuns WHERE id = ? AND retiro_id = ?`;

export async function albumExiste(
  db: D1Database,
  retiro: Retiro,
  albumId: number,
): Promise<boolean> {
  const linha = await db.prepare(SQL_ALBUM_EXISTE).bind(albumId, retiro.id).first();
  return linha !== null;
}

// Lightbox aberto por URL compartilhada: a foto pedida pode estar fora da
// página atual do álbum — busca isolada, ainda no contexto do álbum.
export const SQL_FOTO_DO_ALBUM = `SELECT ${COLUNAS_GRADE}
   FROM album_fotos af
   JOIN fotos f ON f.id = af.foto_id
   LEFT JOIN momentos m ON m.id = f.momento_id
   LEFT JOIN eventos e ON e.id = f.evento_id
  WHERE af.album_id = ? AND f.retiro_id = ? AND f.id = ?`;

export async function itemDoAlbumPorId(
  db: D1Database,
  retiro: Retiro,
  albumId: number,
  fotoId: number,
  basePublica: string | undefined,
): Promise<ItemGaleria | null> {
  const linha = await db
    .prepare(SQL_FOTO_DO_ALBUM)
    .bind(albumId, retiro.id, fotoId)
    .first<LinhaFotoGaleria>();
  return linha ? itemGaleria(linha, retiro.titulo, basePublica) : null;
}

// ---------------------------------------------------------------------------
// Admin (curadoria): carregamento compartilhado pela tela de curadoria e pela
// resource route de ações — retiro por slug SEM exigir publicado, álbum
// amarrado ao retiro (id de outra edição na URL → 404).

export interface AlbumAdmin {
  id: number;
  nome: string;
  grupo: string | null;
  cor: string | null;
  ordem: number;
  exclusivo: number;
}

export async function carregarAlbumAdmin(
  db: D1Database,
  slug: string,
  albumBruto: string,
): Promise<{ retiro: Retiro; album: AlbumAdmin }> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  const album = await db
    .prepare("SELECT * FROM albuns WHERE id = ? AND retiro_id = ?")
    .bind(Number(albumBruto), retiro.id)
    .first<AlbumAdmin>();
  if (!album) throw new Response("Álbum não encontrado", { status: 404 });
  return { retiro, album };
}

// O que o admin confere antes de gravar (lerEGravar): os álbuns da edição, com quantas fotos cada um
// tem, e, na curadoria, o álbum com a ordem das fotos dele.
export interface AlbumLido extends AlbumAdmin {
  // foto e vídeo
  total: number;
  videos: number;
}
export const leituraDosAlbuns = (retiroId: number): Leitura => ({
  sql: `SELECT json_group_array(json_object('id', id, 'nome', nome, 'grupo', grupo, 'cor', cor,
      'ordem', ordem, 'exclusivo', exclusivo,
      'total', (SELECT COUNT(*) FROM album_fotos WHERE album_id = a.id),
      'videos', (SELECT COUNT(*) FROM album_fotos JOIN fotos f ON f.id = foto_id
                  WHERE album_id = a.id AND f.tipo = 'video')))
     FROM (SELECT * FROM albuns WHERE retiro_id = ?1 ORDER BY id) a`,
  valores: [retiroId],
});

export interface AlbumNaCuradoria extends Pick<AlbumAdmin, "nome" | "exclusivo"> {
  // o número e a chave do arquivo de cada foto
  ordem: [id: number, chave: string][];
}
// nula quando o álbum não existe
export const leituraDoAlbum = (albumId: number, retiroId: number): Leitura => ({
  sql: `SELECT COALESCE((SELECT json_object('nome', nome, 'exclusivo', exclusivo, 'ordem',
      json((SELECT json_group_array(json_array(foto_id, arquivo_r2))
         FROM (SELECT foto_id, arquivo_r2 FROM album_fotos JOIN fotos f ON f.id = foto_id
                WHERE album_id = ?1 ORDER BY album_fotos.ordem, foto_id))))
     FROM albuns WHERE id = ?1 AND retiro_id = ?2), 'null')`,
  valores: [albumId, retiroId],
});

// O álbum "Instagramáveis" para o sorteio da página do retiro, na ordem da curadoria: só o que
// ele precisa saber de cada item. Os vídeos não saem, mas contam na página da grade.
export const SQL_FOTOS_DO_SORTEIO = `SELECT f.id, f.tipo, f.largura, f.altura
   FROM album_fotos af JOIN fotos f ON f.id = af.foto_id
  WHERE af.album_id = ? AND f.retiro_id = ?
  ORDER BY af.ordem, af.foto_id`;

// As duas fotos da página do retiro, sorteadas no álbum. Ele é achado pelo nome
// normalizado em JS (o NOCASE do SQL não dobra acento). Nulo = o álbum não existe ou não tem
// foto, e a página usa as de reserva (retiro-publico.server.ts).
export async function parDoAlbum(
  db: D1Database,
  retiro: Retiro,
  basePublica: string | undefined,
  sorteio: () => number = Math.random,
): Promise<Par | null> {
  const { results: albuns } = await db
    .prepare("SELECT id, nome FROM albuns WHERE retiro_id = ?")
    .bind(retiro.id)
    .all<{ id: number; nome: string }>();
  const album = albuns.find((a) => ehInstagramaveis(a.nome));
  if (!album) return null;
  const { results: naCuradoria } = await db
    .prepare(SQL_FOTOS_DO_SORTEIO)
    .bind(album.id, retiro.id)
    .all<Pick<LinhaFotoGaleria, "id" | "tipo" | "largura" | "altura">>();
  const candidatas = naCuradoria
    .map((f, i) => ({ ...f, pagina: Math.floor(i / FOTOS_POR_PAGINA) + 1 }))
    .filter((f) => f.tipo === "foto");
  const sorteadas = sortearPar(candidatas, sorteio);
  const itens = await Promise.all(
    sorteadas.map((f) => itemDoAlbumPorId(db, retiro, album.id, f.id, basePublica)),
  );
  // nulo aqui é a foto apagada entre uma leitura e outra
  const fotos = itens.filter((f) => f !== null);
  if (fotos.length === 0) return null;
  const paginas = Object.fromEntries(
    sorteadas.filter((f) => f.pagina > 1).map((f) => [f.id, String(f.pagina)]),
  );
  return { album: album.id, fotos, paginas, possiveis: candidatas.map((f) => f.id) };
}
