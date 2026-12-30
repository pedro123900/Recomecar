-- 0009: momentos ao mesmo tempo, e id de momento que nunca volta.
--
-- ao_mesmo_tempo = 1: o momento acontece ao lado da fila do dia, que é a corrente. Fica
-- fora das contas da fila e anda junto com o momento da fila em que começa. Esse momento
-- se acha pela hora, e por isso não é guardado: um id guardado criaria uma segunda
-- verdade, e ela mudaria a cada edição. recebe_fotos: quem leva as fotos do horário
-- dividido. 1 = o do lado; 0 = a fila, e o do lado só recebe foto à mão. Momento da fila
-- sempre recebe.
--
-- AUTOINCREMENT: sem ele, o SQLite dá ao momento novo o id do último que foi excluído, e
-- uma aba de upload aberta antes da exclusão põe a foto no momento errado (limite 10 do
-- PR #16).
--
-- Por que recriar momentos: o SQLite não acrescenta AUTOINCREMENT numa tabela que já
-- existe. fotos.momento_id referencia momentos com ON DELETE SET NULL, e o D1 aplica as
-- FKs sempre: o DROP TABLE soltaria todas as fotos dos momentos, inclusive as colocadas à
-- mão, que o re-tag não traz de volta. Por isso o par foto e momento é guardado antes e
-- devolvido depois, como a 0007 fez com album_fotos.

CREATE TABLE fotos_momento_guarda (
  foto_id    INTEGER PRIMARY KEY,
  momento_id INTEGER NOT NULL
) STRICT;

INSERT INTO fotos_momento_guarda (foto_id, momento_id)
SELECT id, momento_id FROM fotos WHERE momento_id IS NOT NULL;

CREATE TABLE momentos_novo (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  retiro_id INTEGER NOT NULL REFERENCES retiros (id) ON DELETE CASCADE,
  nome      TEXT    NOT NULL,
  -- dia lógico (aba do construtor); não derivável de inicio: uma vigília pode
  -- cruzar a meia-noite e continuar pertencendo ao dia anterior
  dia       TEXT    NOT NULL CHECK (date(dia) IS dia),
  inicio    TEXT    NOT NULL CHECK (strftime('%Y-%m-%d %H:%M:%S', inicio) IS inicio),
  fim       TEXT    NOT NULL CHECK (strftime('%Y-%m-%d %H:%M:%S', fim) IS fim),
  musica    TEXT,
  ao_mesmo_tempo INTEGER NOT NULL DEFAULT 0 CHECK (ao_mesmo_tempo IN (0, 1)),
  recebe_fotos   INTEGER NOT NULL DEFAULT 1 CHECK (recebe_fotos IN (0, 1)),
  -- janela semiaberta: inicio <= capturada_em < fim
  CHECK (inicio < fim),
  CHECK (ao_mesmo_tempo = 1 OR recebe_fotos = 1)
) STRICT;

INSERT INTO momentos_novo (id, retiro_id, nome, dia, inicio, fim, musica)
SELECT id, retiro_id, nome, dia, inicio, fim, musica FROM momentos;

DROP TABLE momentos;

ALTER TABLE momentos_novo RENAME TO momentos;

CREATE INDEX idx_momentos_retiro_inicio ON momentos (retiro_id, inicio);

UPDATE fotos
   SET momento_id = (SELECT g.momento_id FROM fotos_momento_guarda g WHERE g.foto_id = fotos.id)
 WHERE id IN (SELECT foto_id FROM fotos_momento_guarda);

DROP TABLE fotos_momento_guarda;
