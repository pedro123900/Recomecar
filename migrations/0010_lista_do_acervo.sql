-- 0010: a lista das fotos públicas de cada retiro, guardada pronta.
--
-- O D1 conta a linha que a consulta percorre, e não a que ela devolve. Contar as fotos de um
-- retiro percorre todas: com 7.000, cada toque na página de fotos lia 42.671 linhas, e o plano
-- gratuito dá 5 milhões por dia. Com a lista pronta, uma linha só diz quantas são, em que
-- ordem e onde cada uma está.
--
-- É uma cópia, e nunca a verdade: a primeira visita depois de 5 minutos faz outra
-- (app/lib/lista-do-acervo.server.ts), e apagar uma linha daqui não perde nada. O que a página
-- mostra de cada foto continua vindo da tabela fotos, na hora.
CREATE TABLE listas_do_acervo (
  retiro_id INTEGER PRIMARY KEY REFERENCES retiros (id) ON DELETE CASCADE,
  -- em segundos desde 1970, no relógio do banco
  feita_em  INTEGER NOT NULL,
  -- o desenho do conteúdo: a lista de outro formato não vale, e a próxima visita faz outra
  formato   INTEGER NOT NULL,
  conteudo  TEXT    NOT NULL CHECK (json_valid(conteudo))
) STRICT;
