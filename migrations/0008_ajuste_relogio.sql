-- 0008 — Ajuste de relógio por aparelho.
--
-- Câmera com relógio errado coloca a foto no momento errado: no teste com
-- fotos reais de dezembro de 2026, 9 das 38 fotos caíram fora do momento certo
-- por isso. A tela /admin/retiros/:edicao/relogio corrige todas as fotos de
-- uma câmera a partir de uma foto que a pessoa sabe quando foi tirada.
--
-- capturada_em_arquivo: a hora como veio do arquivo, que NUNCA muda. É dela
-- que todo ajuste é recalculado, para refazer e tirar o ajuste sem somar em
-- cima do anterior. capturada_em continua sendo a hora que o site inteiro usa
-- (motor, faixa do dia, ordem, consultas públicas), agora já corrigida: assim
-- nenhuma consulta pública muda.
--
-- ADD COLUMN, e não recriar fotos: album_fotos referencia fotos com
-- ON DELETE CASCADE (0006) e o D1 aplica as FKs sempre, então DROP TABLE
-- apagaria os vínculos de álbum (a 0007 precisou guardar e devolver).
-- Medido em 19/12/2026: ADD COLUMN aceita CHECK, e o CHECK pega em linha nova.
ALTER TABLE fotos ADD COLUMN capturada_em_arquivo TEXT
  CHECK (capturada_em_arquivo IS NULL OR
    strftime('%Y-%m-%d %H:%M:%S', capturada_em_arquivo) IS capturada_em_arquivo);

-- nenhum ajuste existia: a hora de agora é a hora lida do arquivo
UPDATE fotos SET capturada_em_arquivo = capturada_em;

-- O ajuste é por câmera E por edição: o relógio pode ter sido acertado entre
-- um retiro e outro. minutos = o que se SOMA à hora do arquivo para chegar na
-- hora corrigida, então câmera 12 h adiantada guarda -720. origem, referencia
-- e criado_em são o fato que a tela conta de volta ("ajuste de 12 h para trás,
-- feito em ..., por uma foto que marcava ... e foi tirada ...").
CREATE TABLE ajustes_relogio (
  id               INTEGER PRIMARY KEY,
  retiro_id        INTEGER NOT NULL REFERENCES retiros (id) ON DELETE CASCADE,
  aparelho_marca   TEXT    NOT NULL,
  aparelho_modelo  TEXT    NOT NULL,
  aparelho_serial  TEXT,
  minutos          INTEGER NOT NULL CHECK (minutos <> 0),
  origem           TEXT    NOT NULL CHECK (origem IN ('foto', 'camera')),
  referencia_lida  TEXT    NOT NULL
                   CHECK (strftime('%Y-%m-%d %H:%M:%S', referencia_lida) IS referencia_lida),
  referencia_certa TEXT    NOT NULL
                   CHECK (strftime('%Y-%m-%d %H:%M:%S', referencia_certa) IS referencia_certa),
  criado_em        TEXT    NOT NULL
                   CHECK (strftime('%Y-%m-%d %H:%M:%S', criado_em) IS criado_em)
) STRICT;

-- Um ajuste por câmera por edição. IFNULL porque no SQLite NULL não conflita
-- com NULL num UNIQUE: sem isso, duas Sony sem número de série guardariam dois
-- ajustes para a mesma câmera (medido em 19/12/2026, com as duas formas). As
-- consultas comparam o número de série com IS, não =, pela mesma razão.
CREATE UNIQUE INDEX idx_ajustes_camera ON ajustes_relogio
  (retiro_id, aparelho_marca, aparelho_modelo, IFNULL(aparelho_serial, ''));
