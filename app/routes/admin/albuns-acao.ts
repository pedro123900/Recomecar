import { data } from "react-router";
import type { Route } from "./+types/albuns-acao";
import { type AlbumNaCuradoria, leituraDoAlbum } from "~/lib/albuns.server";
import { contextoCloudflare } from "~/lib/contexto";
import { albumExcluido, lerFotosMarcadas, recusaDeAdicionar } from "~/lib/curadoria";
import { acharEdicao } from "~/lib/edicoes.server";
import { fraseDoErro, type Gravar, lerEGravar } from "~/lib/ler-e-gravar.server";
import { esquecerLista } from "~/lib/lista-do-acervo.server";
import { edicaoSumiu } from "~/lib/outra-pessoa";

interface Recusa {
  erro: string;
  // a tela está velha
  reler?: true;
  // o álbum foi excluído, ou a edição não está mais no endereço
  sumiu?: "album" | "edicao";
}
const recusar = (erro: string, mais: Omit<Recusa, "erro"> = {}) =>
  data<Recusa>({ erro, ...mais }, { status: 400 });

// Resource route das ações de curadoria (vincular/desvincular/reordenar),
// chamada via useFetcher pela tela de curadoria — POST de documento em rota
// com componente devolve HTML re-renderizado no RR8 (beco registrado).
// Nada aqui mexe em momento_id/evento_id: álbum é sobreposição, o re-tag não
// tem papel; a exclusividade é computada nas consultas públicas.

export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await acharEdicao(db, params.edicao);
  if (retiro === null) return recusar(edicaoSumiu("Nada mudou."), { sumiu: "edicao" });
  const albumId = Number(params.album);

  const form = await request.formData();
  const intent = form.get("intent");
  const fotos = lerFotosMarcadas(form.getAll("foto"));
  const mostrava = {
    nome: String(form.get("era_nome") ?? ""),
    exclusivo: Number(form.get("era_exclusivo")),
  };

  const responder = async (album: AlbumNaCuradoria | null, gravar: Gravar) => {
    if (album === null) return recusar(albumExcluido(mostrava.nome), { sumiu: "album" });

    if (intent === "vincular") {
      if (fotos.length === 0) return recusar("Marque ao menos uma foto.");
      const recusa = recusaDeAdicionar(mostrava, album);
      if (recusa !== null) return recusar(recusa, { reler: true });
      // entram no fim da ordem manual, contada na própria gravação. O JOIN amarra
      // a foto ao retiro do álbum e ao arquivo que a tela mostrou (o banco dá à
      // foto nova o número da última apagada), e OR IGNORE torna o lote
      // idempotente (re-submissão não duplica nem embaralha)
      await gravar([
        db
          .prepare(
            `INSERT OR IGNORE INTO album_fotos (album_id, foto_id, ordem)
             SELECT ?1, f.id, l.key + 1 +
                    (SELECT COALESCE(MAX(ordem), -1) FROM album_fotos WHERE album_id = ?1)
               FROM json_each(?2) l JOIN fotos f
                 ON f.id = l.value ->> 0 AND f.arquivo_r2 = l.value ->> 1 AND f.retiro_id = ?3`,
          )
          .bind(albumId, JSON.stringify(fotos), retiro.id),
        esquecerLista(db, retiro.id),
      ]);
      return { ok: true };
    }

    if (intent === "desvincular") {
      if (fotos.length === 0) return recusar("Nenhuma foto indicada.");
      // As fotos vão num valor só: o D1 aceita no máximo 100 por consulta. A chave do arquivo é
      // conferida também aqui: a foto nova com o número da apagada pode estar neste álbum.
      await gravar([
        db
          .prepare(
            `DELETE FROM album_fotos WHERE album_id = ?
               AND foto_id IN (SELECT f.id FROM json_each(?) l JOIN fotos f
                     ON f.id = l.value ->> 0 AND f.arquivo_r2 = l.value ->> 1)`,
          )
          .bind(albumId, JSON.stringify(fotos)),
        esquecerLista(db, retiro.id),
      ]);
      return { ok: true };
    }

    if (intent === "mover") {
      const posicoes = album.ordem;
      const indice = posicoes.findIndex(
        ([id, chave]) => id === fotos[0]?.[0] && chave === fotos[0][1],
      );
      const alvo = form.get("direcao") === "subir" ? indice - 1 : indice + 1;
      // já na ponta (ou foto fora do álbum): nada a fazer
      if (indice < 0 || alvo < 0 || alvo >= posicoes.length) return { ok: true };
      [posicoes[indice], posicoes[alvo]] = [posicoes[alvo], posicoes[indice]];
      // regrava ordem = posição para a lista inteira: além do swap, normaliza
      // ordens duplicadas herdadas do DEFAULT 0 (auto-cura da ordenação)
      await gravar(
        posicoes.map(([id], i) =>
          db
            .prepare("UPDATE album_fotos SET ordem = ? WHERE album_id = ? AND foto_id = ?")
            .bind(i, albumId, id),
        ),
      );
      return { ok: true };
    }

    return recusar("Ação desconhecida.");
  };

  try {
    return await lerEGravar(db, leituraDoAlbum(albumId, retiro.id), responder);
  } catch (e) {
    return recusar(fraseDoErro(e));
  }
}
