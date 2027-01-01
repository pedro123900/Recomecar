// O que as contas do admin leem de um retiro: as datas, o cronograma, os eventos da Preparação e os
// ajustes de relógio. É uma leitura só para tudo o que alimenta o motor: o re-tag, a prévia do
// relógio, a tela e o gravar do upload. O tipo do D1 é só uma promessa: uma consulta à parte, sem
// uma das colunas, passaria no typecheck e mandaria a foto para o lugar errado só naquele caminho.
//
// Com lerEGravar, se qualquer parte muda entre a leitura e a gravação, a conta é refeita.

import { ler, type Leitura } from "./ler-e-gravar.server";
import type { AjusteRelogio, Evento, Momento, Retiro } from "./tipos";

export interface RetiroLido {
  // nulo só se a edição foi excluída no meio
  datas: Pick<Retiro, "data_pre" | "data_dia1" | "data_dia2" | "data_dia3"> | null;
  // na ordem da hora, como a tela do cronograma lê
  momentos: Momento[];
  eventos: Evento[];
  ajustes: AjusteRelogio[];
}

// O json() em volta das subconsultas: sem ele, a lista entra no objeto como texto.
const SQL = `SELECT json_object(
  'datas', json((SELECT json_object('data_pre', data_pre, 'data_dia1', data_dia1,
      'data_dia2', data_dia2, 'data_dia3', data_dia3)
     FROM retiros WHERE id = ?1)),
  'momentos', json((SELECT json_group_array(json_object('id', id, 'retiro_id', retiro_id,
      'nome', nome, 'dia', dia, 'inicio', inicio, 'fim', fim, 'musica', musica,
      'ao_mesmo_tempo', ao_mesmo_tempo, 'recebe_fotos', recebe_fotos))
     FROM (SELECT * FROM momentos WHERE retiro_id = ?1 ORDER BY inicio, id))),
  'eventos', json((SELECT json_group_array(json_object('id', id, 'retiro_id', retiro_id,
      'nome', nome, 'data', data, 'horario', horario))
     FROM (SELECT * FROM eventos WHERE retiro_id = ?1 ORDER BY id))),
  'ajustes', json((SELECT json_group_array(json_object('id', id, 'retiro_id', retiro_id,
      'aparelho_marca', aparelho_marca, 'aparelho_modelo', aparelho_modelo,
      'aparelho_serial', aparelho_serial, 'minutos', minutos, 'origem', origem,
      'referencia_lida', referencia_lida, 'referencia_certa', referencia_certa,
      'criado_em', criado_em))
     FROM (SELECT * FROM ajustes_relogio WHERE retiro_id = ?1 ORDER BY id))))`;

export const leituraDoRetiro = (retiroId: number): Leitura => ({
  sql: SQL,
  valores: [retiroId],
});

export const lerRetiro = async (db: D1Database, retiroId: number): Promise<RetiroLido> =>
  JSON.parse(await ler(db, leituraDoRetiro(retiroId)));
