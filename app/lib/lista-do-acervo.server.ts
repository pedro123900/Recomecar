// A lista pronta das fotos públicas de um retiro (migration 0010): quem a lê, quem a faz e quem a
// joga fora. As contas em cima dela são de lista-do-acervo.ts.
//
// O D1 conta a linha PERCORRIDA, e contar as fotos de um retiro percorre todas. Por isso a página
// pública não conta nem filtra na tabela fotos: conta aqui, e de lá só lê as fotos que vai mostrar
// (itensPorIds, com a exclusão de álbum exclusivo conferida na hora).

import { SQL_ALBUNS_COM_FOTOS } from "./albuns.server";
import { abrirLista, type Acervo } from "./lista-do-acervo";
import { SEM_ALBUM_EXCLUSIVO } from "./retiro-publico.server";
import type { Retiro } from "./tipos";

// em segundos: o tempo que uma foto nova pode demorar para aparecer no site
export const VALE_POR = 5 * 60;
// Mudou o que vai dentro do conteúdo? Some um. A lista do formato de antes deixa de valer no mesmo
// deploy, em vez de quebrar a página até vencer.
const FORMATO = 1;
const AINDA_VALE = `l.formato = ${FORMATO} AND l.feita_em > unixepoch() - ${VALE_POR}`;

// O retiro e a lista dele, se ela ainda vale, numa ida só.
export const SQL_RETIRO_COM_LISTA = `SELECT r.*, l.conteudo AS lista
   FROM retiros r LEFT JOIN listas_do_acervo l ON l.retiro_id = r.id AND ${AINDA_VALE}
  WHERE r.slug = ? AND r.publicado = 1`;

// As fotos vêm em duas partes, as com data, na ordem da hora, e as sem data, na ordem em que
// entraram: assim cada uma já sai em ordem do índice do banco, e ele não percorre as fotos outra
// vez só para ordenar. O lugar é o momento, o evento com o sinal trocado, ou zero, que é Geral.
const parteDasFotos = (condicao: string, ordem: string) => `json((SELECT json_object(
      'ids', json_group_array(id),
      'lugares', json_group_array(lugar),
      'videos', json_group_array(id) FILTER (WHERE tipo = 'video'),
      'geral', json_group_array(json_array(id, capturada_em, dia_manual)) FILTER (WHERE lugar = 0))
     FROM (SELECT f.id, f.tipo, f.capturada_em, f.dia_manual,
                  COALESCE(f.momento_id, -f.evento_id, 0) AS lugar
             FROM fotos f
            WHERE f.retiro_id = ?1 AND ${condicao} AND ${SEM_ALBUM_EXCLUSIVO}
            ORDER BY ${ordem})))`;

// Faz a lista e a guarda, numa ida só. Se outra visita acabou de fazer, devolve a dela, e o banco
// não percorre foto nenhuma (o COALESCE para no primeiro valor): quando a lista vence com muita
// gente no site, só uma visita paga por ela.
export const SQL_FAZER_LISTA = `INSERT INTO listas_do_acervo (retiro_id, feita_em, formato, conteudo)
  SELECT ?1, COALESCE(l.feita_em, unixepoch()), ${FORMATO}, COALESCE(l.conteudo, json_object(
    'comData', ${parteDasFotos("f.capturada_em >= ''", "f.capturada_em, f.id")},
    'semData', ${parteDasFotos("f.capturada_em IS NULL", "f.id")},
    'momentos', json((SELECT json_group_array(json_object('id', id, 'nome', nome, 'dia', dia,
        'inicio', inicio, 'fim', fim, 'musica', musica, 'ao_mesmo_tempo', ao_mesmo_tempo))
       FROM (SELECT * FROM momentos WHERE retiro_id = ?1 ORDER BY inicio, id))),
    'eventos', json((SELECT json_group_array(json_object('id', id, 'nome', nome, 'data', data))
       FROM (SELECT * FROM eventos WHERE retiro_id = ?1 ORDER BY data, horario, id))),
    'albuns', json((SELECT json_group_array(json_object('id', id, 'nome', nome, 'grupo', grupo,
        'cor', cor, 'exclusivo', exclusivo, 'total', total))
       FROM (${SQL_ALBUNS_COM_FOTOS})))))
    FROM (SELECT 1) LEFT JOIN listas_do_acervo l ON l.retiro_id = ?1 AND ${AINDA_VALE}
   WHERE true
  ON CONFLICT (retiro_id) DO UPDATE SET feita_em = excluded.feita_em, formato = excluded.formato,
    conteudo = excluded.conteudo
  RETURNING conteudo`;

export async function carregarAcervo(
  db: D1Database,
  slug: string,
): Promise<{ retiro: Retiro; acervo: Acervo }> {
  const linha = await db
    .prepare(SQL_RETIRO_COM_LISTA)
    .bind(slug)
    .first<Retiro & { lista: string | null }>();
  // página pública: edição não publicada não existe para fora
  if (!linha) throw new Response("Retiro não encontrado", { status: 404 });
  const { lista, ...retiro } = linha;
  return { retiro, acervo: abrirLista(lista ?? (await fazerLista(db, retiro.id)), retiro) };
}

async function fazerLista(db: D1Database, retiroId: number): Promise<string> {
  const feita = await db.prepare(SQL_FAZER_LISTA).bind(retiroId).first<{ conteudo: string }>();
  return feita!.conteudo;
}

// Vai no fim do lote que muda um álbum ou o cronograma, ou que apaga foto, e a visita seguinte faz
// outra lista. Sem isso, o nome do momento que ficou sem foto pública continuaria nas abas até a
// lista vencer. Foto nova não passa por aqui, de propósito: num envio grande, cada foto que entra
// faria a visita seguinte percorrer o retiro inteiro.
export const esquecerLista = (db: D1Database, retiroId: number) =>
  db.prepare("DELETE FROM listas_do_acervo WHERE retiro_id = ?").bind(retiroId);
