// As edições como a tela /admin/retiros as lê, e como a ação dela confere ao gravar. Vêm todas: são
// poucas, e a série com o número, e o endereço, não se repetem entre elas. Das fotos só se pergunta
// se existe uma: contar leria todas, a cada vez que alguém abrisse a tela.

import type { EdicaoLida } from "./edicoes";
import { ler, type Leitura } from "./ler-e-gravar.server";
import type { Retiro } from "./tipos";

export const LEITURA_DAS_EDICOES: Leitura = {
  sql: `SELECT json_group_array(json_object('id', id, 'serie', serie, 'numero', numero,
      'slug', slug, 'titulo', titulo, 'data_pre', data_pre, 'data_dia1', data_dia1,
      'data_dia2', data_dia2, 'data_dia3', data_dia3, 'padroeiro_nome', padroeiro_nome,
      'padroeiro_invocacao', padroeiro_invocacao, 'link_drive', link_drive,
      'publicado', publicado,
      'momentos', (SELECT COUNT(*) FROM momentos WHERE retiro_id = r.id),
      'eventos', (SELECT COUNT(*) FROM eventos WHERE retiro_id = r.id),
      'albuns', (SELECT COUNT(*) FROM albuns WHERE retiro_id = r.id),
      'tem_foto', EXISTS (SELECT 1 FROM fotos WHERE retiro_id = r.id)))
     FROM (SELECT * FROM retiros ORDER BY data_dia1 DESC, id) r`,
  valores: [],
};

export const lerEdicoes = async (db: D1Database): Promise<EdicaoLida[]> =>
  JSON.parse(await ler(db, LEITURA_DAS_EDICOES));

// A edição do endereço da página. Nula quando outra pessoa a excluiu ou trocou o endereço dela: a
// ação responde isso, e a tela continua de pé, com o que foi digitado.
export const acharEdicao = (db: D1Database, slug: string): Promise<Retiro | null> =>
  db.prepare("SELECT * FROM retiros WHERE slug = ?").bind(slug).first<Retiro>();

// A do envio (acoesDoUpload): vale também com o endereço trocado. O número da linha sozinho não
// basta, porque o banco o dá à edição nova depois da última excluída.
export function acharEdicaoDoEnvio(
  db: D1Database,
  slug: string,
  { searchParams: quem }: URL,
): Promise<Retiro | null> {
  const id = quem.get("id");
  if (id === null) return acharEdicao(db, slug);
  return db
    .prepare("SELECT * FROM retiros WHERE id = ? AND (slug = ? OR (serie = ? AND numero = ?))")
    .bind(Number(id), slug, quem.get("serie"), Number(quem.get("numero")))
    .first<Retiro>();
}
