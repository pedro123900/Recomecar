import { data } from "react-router";
import type { Route } from "./+types/albuns-acao";
import { carregarAlbumAdmin, leituraDaOrdem } from "~/lib/albuns.server";
import { contextoCloudflare } from "~/lib/contexto";
import { fraseDoErro, lerEGravar } from "~/lib/ler-e-gravar.server";
import { esquecerLista } from "~/lib/lista-do-acervo.server";

// Resource route das ações de curadoria (vincular/desvincular/reordenar),
// chamada via useFetcher pela tela de curadoria — POST de documento em rota
// com componente devolve HTML re-renderizado no RR8 (beco registrado).
// Nada aqui mexe em momento_id/evento_id: álbum é sobreposição, o re-tag não
// tem papel; a exclusividade é computada nas consultas públicas.

export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const { retiro, album } = await carregarAlbumAdmin(
    db,
    params.edicao,
    params.album,
  );

  const form = await request.formData();
  const intent = form.get("intent");
  const ids = form
    .getAll("foto")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);

  try {
    if (intent === "vincular") {
      if (ids.length === 0) {
        return data({ erro: "Marque ao menos uma foto." }, { status: 400 });
      }
      // entram no fim da ordem manual, contada na própria gravação: duas
      // pessoas pondo fotos ao mesmo tempo não repetem a posição. O JOIN amarra
      // a foto ao retiro do álbum (id estranho na URL não vincula nada), e OR
      // IGNORE torna o lote idempotente (re-submissão não duplica nem embaralha)
      await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO album_fotos (album_id, foto_id, ordem)
             SELECT ?1, f.id, l.key + 1 +
                    (SELECT COALESCE(MAX(ordem), -1) FROM album_fotos WHERE album_id = ?1)
               FROM json_each(?2) l JOIN fotos f ON f.id = l.value AND f.retiro_id = ?3`,
          )
          .bind(album.id, JSON.stringify(ids), retiro.id),
        esquecerLista(db, retiro.id),
      ]);
      return { ok: true };
    }

    if (intent === "desvincular") {
      if (ids.length === 0) {
        return data({ erro: "Nenhuma foto indicada." }, { status: 400 });
      }
      // os ids vão num valor só: o D1 aceita no máximo 100 por consulta
      await db.batch([
        db
          .prepare(
            `DELETE FROM album_fotos WHERE album_id = ?
               AND foto_id IN (SELECT value FROM json_each(?))`,
          )
          .bind(album.id, JSON.stringify(ids)),
        esquecerLista(db, retiro.id),
      ]);
      return { ok: true };
    }

    if (intent === "mover") {
      const fotoId = ids[0];
      const direcao = form.get("direcao");
      await lerEGravar(db, leituraDaOrdem(album.id), async (posicoes: number[], gravar) => {
        const indice = posicoes.indexOf(fotoId);
        const alvo = direcao === "subir" ? indice - 1 : indice + 1;
        // já na ponta (ou foto fora do álbum): nada a fazer
        if (indice < 0 || alvo < 0 || alvo >= posicoes.length) return;
        [posicoes[indice], posicoes[alvo]] = [posicoes[alvo], posicoes[indice]];
        // regrava ordem = posição para a lista inteira: além do swap, normaliza
        // ordens duplicadas herdadas do DEFAULT 0 (auto-cura da ordenação)
        await gravar(
          posicoes.map((id, i) =>
            db
              .prepare(
                "UPDATE album_fotos SET ordem = ? WHERE album_id = ? AND foto_id = ?",
              )
              .bind(i, album.id, id),
          ),
        );
      });
      return { ok: true };
    }

    return data({ erro: "Ação desconhecida." }, { status: 400 });
  } catch (e) {
    return data({ erro: fraseDoErro(e) }, { status: 400 });
  }
}
