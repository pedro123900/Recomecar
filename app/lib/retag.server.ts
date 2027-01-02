import { leituraDoRetiro, type RetiroLido } from "./leitura-do-retiro.server";
import { type Gravar, lerEGravar, MudouNoMeio } from "./ler-e-gravar.server";
import { esquecerLista } from "./lista-do-acervo.server";
import { calcularRetag, type FotoParaRetag } from "./motor";

// Re-tag retroativo: toda mudança que pode afetar o match (janela salva no
// construtor, datas do retiro editadas, CRUD de eventos de Preparação)
// recalcula a atribuição das fotos do retiro via calcularRetag — única fonte
// do re-tag, nunca SQL nas rotas. Foto colocada à mão (manual = 1) não entra:
// calcularRetag pula, e o UPDATE leva manual = 0 como segunda trava.
// As duas colunas no MESMO statement: o CHECK de exclusividade do schema
// rejeita a troca de sistema feita em dois UPDATEs. A edição e a hora entram na
// condição porque a leitura e a escrita são separadas: o SQLite reusa o id da
// última linha apagada, e no intervalo o id lido pode ter passado a uma foto
// nova, até de outra edição (achado do CodeRabbit no PR #17). O lugar sai só da
// hora: se ela é a mesma, ele serve para a foto que estiver ali.
export const SQL_RETAG = `UPDATE fotos SET momento_id = ?, evento_id = ?
  WHERE id = ? AND manual = 0 AND retiro_id = ? AND capturada_em IS ?`;

// Se o cronograma muda enquanto as fotos são refeitas, a conta recomeça. A foto que entra no meio
// já entra no lugar certo: o gravar do upload confere o mesmo cronograma.
export async function aplicarRetag(db: D1Database, retiroId: number) {
  const refazer = async ({ momentos, eventos }: RetiroLido, gravar: Gravar) => {
    const { results: fotos } = await db
      .prepare(
        "SELECT id, capturada_em, momento_id, evento_id, manual FROM fotos WHERE retiro_id = ?",
      )
      .bind(retiroId)
      .all<FotoParaRetag>();
    const horas = new Map(fotos.map((f) => [f.id, f.capturada_em]));
    // a lista do site sai mesmo quando nenhuma foto muda de lugar, ou quando não há mais foto: o
    // nome ou o horário do momento pode ter mudado
    await gravar([
      ...calcularRetag(fotos, momentos, eventos).map((m) =>
        db
          .prepare(SQL_RETAG)
          .bind(m.momentoId, m.eventoId, m.fotoId, retiroId, horas.get(m.fotoId) ?? null),
      ),
      esquecerLista(db, retiroId),
    ]);
  };
  try {
    await lerEGravar(db, leituraDoRetiro(retiroId), refazer);
  } catch (erro) {
    // Quem não para de mudar o cronograma faz o re-tag dele depois de cada mudança. Quem chamou este
    // já salvou, e não pode ler que nada foi salvo.
    if (!(erro instanceof MudouNoMeio)) throw erro;
  }
}
