-- 0007: lugar escolhido à mão no upload ("Organizar manualmente").
--
-- manual = 1: quem subiu escolheu o lugar (um momento ou só um dia), e o
-- re-tag não toca na foto. dia_manual: posição do dia lógico; preenchido em
-- toda foto à mão, inclusive quando a escolha foi um momento (é o dia daquele
-- momento, tirado do momento pelo servidor). Assim o ON DELETE SET NULL da
-- exclusão do momento deixa a foto no dia, e todo CHECK continua verdadeiro.
--
-- Posição, e não data: se as datas do retiro mudarem, a foto do "Dia 2"
-- continua no Dia 2. Guardada como data, ela ficaria presa numa data que não
-- é mais dia nenhum, e o re-tag não a alcança.
--
-- Por que recriar fotos: o CHECK "sem data não tem momento" (0005) precisa de
-- uma exceção para a foto à mão, e o SQLite não muda CHECK de tabela sem
-- recriar. album_fotos referencia fotos com ON DELETE CASCADE (0006), e o D1
-- aplica as FKs sempre: o DROP TABLE apagaria os vínculos de álbum. Por isso
-- a cópia de album_fotos antes e a devolução depois (medido: sem a cópia, os
-- vínculos somem; com ela, voltam, e a cascata continua funcionando).

CREATE TABLE album_fotos_guarda (
  album_id INTEGER NOT NULL,
  foto_id  INTEGER NOT NULL,
  ordem    INTEGER NOT NULL
) STRICT;

INSERT INTO album_fotos_guarda (album_id, foto_id, ordem)
SELECT album_id, foto_id, ordem FROM album_fotos;

CREATE TABLE fotos_novo (
  id           INTEGER PRIMARY KEY,
  retiro_id    INTEGER NOT NULL REFERENCES retiros (id) ON DELETE RESTRICT,
  arquivo_r2   TEXT    NOT NULL UNIQUE,
  tipo         TEXT    NOT NULL CHECK (tipo IN ('foto', 'video')),
  capturada_em TEXT             CHECK (capturada_em IS NULL OR
                                strftime('%Y-%m-%d %H:%M:%S', capturada_em) IS capturada_em),
  -- SET NULL: apagar um momento manda as fotos do motor para "Geral" até o
  -- re-tag seguinte; a foto à mão fica no dia de dia_manual
  momento_id   INTEGER          REFERENCES momentos (id) ON DELETE SET NULL,
  evento_id    INTEGER          REFERENCES eventos (id) ON DELETE SET NULL,
  largura      INTEGER NOT NULL CHECK (largura > 0),
  altura       INTEGER NOT NULL CHECK (altura > 0),
  duracao      REAL             CHECK (duracao IS NULL OR (tipo = 'video' AND duracao > 0)),
  aparelho_marca  TEXT,
  aparelho_modelo TEXT,
  aparelho_serial TEXT,
  manual       INTEGER NOT NULL DEFAULT 0 CHECK (manual IN (0, 1)),
  dia_manual   TEXT             CHECK (dia_manual IS NULL OR
                                dia_manual IN ('pre', 'dia-1', 'dia-2', 'dia-3')),
  -- afrouxado, não tirado: sem data só tem momento a foto à mão
  CHECK (manual = 1 OR capturada_em IS NOT NULL OR momento_id IS NULL),
  CHECK (capturada_em IS NOT NULL OR evento_id IS NULL),
  CHECK (momento_id IS NULL OR evento_id IS NULL),
  -- foto à mão vive no tempo do retiro, nunca em evento de Preparação
  CHECK (manual = 0 OR evento_id IS NULL),
  -- à mão sempre guarda o dia; foto do motor nunca guarda
  CHECK ((manual = 1) = (dia_manual IS NOT NULL))
) STRICT;

-- cópia fiel: toda foto que já existe foi colocada pelo motor
INSERT INTO fotos_novo (id, retiro_id, arquivo_r2, tipo, capturada_em,
                        momento_id, evento_id, largura, altura, duracao,
                        aparelho_marca, aparelho_modelo, aparelho_serial,
                        manual, dia_manual)
SELECT id, retiro_id, arquivo_r2, tipo, capturada_em,
       momento_id, evento_id, largura, altura, duracao,
       aparelho_marca, aparelho_modelo, aparelho_serial, 0, NULL
FROM fotos;

DROP TABLE fotos;

ALTER TABLE fotos_novo RENAME TO fotos;

CREATE INDEX idx_fotos_retiro_capturada ON fotos (retiro_id, capturada_em);
CREATE INDEX idx_fotos_momento ON fotos (momento_id);
CREATE INDEX idx_fotos_evento ON fotos (evento_id);

INSERT INTO album_fotos (album_id, foto_id, ordem)
SELECT album_id, foto_id, ordem FROM album_fotos_guarda;

DROP TABLE album_fotos_guarda;
