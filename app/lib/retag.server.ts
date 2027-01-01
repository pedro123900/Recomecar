import { esquecerLista } from "./lista-do-acervo.server";
import {
  COLUNAS_DA_JANELA,
  calcularRetag,
  type EventoDia,
  type FotoParaRetag,
  type JanelaMomento,
} from "./motor";

// Re-tag retroativo: toda mudança que pode afetar o match (janela salva no
// construtor, datas do retiro editadas, CRUD de eventos de Preparação)
// recalcula a atribuição das fotos do retiro via calcularRetag — única fonte
// do re-tag, nunca SQL nas rotas. Foto colocada à mão (manual = 1) não entra:
// calcularRetag pula, e o UPDATE leva manual = 0 como segunda trava.
// As duas colunas no MESMO statement: o CHECK de exclusividade do schema
// rejeita a troca de sistema feita em dois UPDATEs. A edição entra na condição
// porque a leitura e a escrita são separadas: o SQLite reusa o id da última
// linha apagada, e no intervalo o id lido pode ter passado a uma foto nova, até
// de outra edição (achado do CodeRabbit no PR #17).
export const SQL_RETAG =
  "UPDATE fotos SET momento_id = ?, evento_id = ? WHERE id = ? AND manual = 0 AND retiro_id = ?";

export async function aplicarRetag(db: D1Database, retiroId: number) {
  const { results: fotos } = await db
    .prepare(
      "SELECT id, capturada_em, momento_id, evento_id, manual FROM fotos WHERE retiro_id = ?",
    )
    .bind(retiroId)
    .all<FotoParaRetag>();
  const { results: momentos } = await db
    .prepare(`SELECT ${COLUNAS_DA_JANELA} FROM momentos WHERE retiro_id = ?`)
    .bind(retiroId)
    .all<JanelaMomento>();
  const { results: eventos } = await db
    .prepare("SELECT id, data, horario FROM eventos WHERE retiro_id = ?")
    .bind(retiroId)
    .all<EventoDia>();

  const mudancas = calcularRetag(fotos, momentos, eventos);
  // a lista do site sai mesmo quando nenhuma foto muda de lugar, ou quando não há mais foto: o
  // nome ou o horário do momento pode ter mudado
  await db.batch([
    ...mudancas.map((m) =>
      db.prepare(SQL_RETAG).bind(m.momentoId, m.eventoId, m.fotoId, retiroId),
    ),
    esquecerLista(db, retiroId),
  ]);
}
