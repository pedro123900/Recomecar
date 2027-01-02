// Duas pessoas no admin ao mesmo tempo. Toda ação lê o banco, faz a conta e só depois grava, e o
// db.batch só cobre a gravação. O que outra pessoa gravava no intervalo ficava fora da conta, e as
// horas antigas voltavam por cima das dela.
//
// Aqui, o que foi lido vai junto com a gravação, e o banco confere se ainda é o que está lá. Se
// mudou, nada é gravado, e a ação recomeça com o que está lá agora. O resultado é sempre o de uma
// pessoa depois da outra.

// Uma consulta que devolve um texto JSON só. A conta sai desse texto, e é ele que o banco confere:
// o que a conta usa não tem como ficar fora da conferência.
export interface Leitura {
  sql: string;
  valores: (string | number)[];
}

// Grava o lote inteiro, ou nada, e devolve o resultado de cada comando dele.
export type Gravar = (lote: D1PreparedStatement[]) => Promise<D1Result[]>;

// Cinco mudanças seguidas no meio não acontecem com gente clicando. O limite é para a ação não
// ficar presa.
const VEZES = 5;

export class MudouNoMeio extends Error {
  constructor() {
    super("Nada foi salvo. Outra pessoa está salvando ao mesmo tempo. Tente de novo.");
  }
}

// O que a pessoa lê quando a ação termina em erro.
export const fraseDoErro = (erro: unknown): string =>
  erro instanceof MudouNoMeio ? erro.message : `Erro do banco: ${String(erro)}`;

export async function ler(db: D1Database, { sql, valores }: Leitura): Promise<string> {
  const linha = await db
    .prepare(`SELECT (${sql}) AS lido`)
    .bind(...valores)
    .first<{ lido: string }>();
  return linha!.lido;
}

// A ação pode rodar mais de uma vez: antes do gravar, ela só lê e faz conta. Depois dele, nunca
// recomeça.
export async function lerEGravar<Lido, R>(
  db: D1Database,
  leitura: Leitura,
  acao: (lido: Lido, gravar: Gravar) => Promise<R>,
): Promise<R> {
  const { sql, valores } = leitura;
  // No D1, só um erro desfaz o lote. 'mudou' não é JSON, e o json() recusa.
  const conferir = `SELECT json(CASE WHEN (${sql}) IS ?${valores.length + 1} THEN '0' ELSE 'mudou' END)`;

  for (let vez = 1; vez <= VEZES; vez++) {
    const lido = await ler(db, leitura);
    let mudou = false;
    const gravar: Gravar = async (lote) => {
      const conferencia = db.prepare(conferir).bind(...valores, lido);
      try {
        const [, ...gravados] = await db.batch([conferencia, ...lote]);
        return gravados;
      } catch (erro) {
        mudou = String(erro).includes("malformed JSON");
        throw erro;
      }
    };
    try {
      return await acao(JSON.parse(lido), gravar);
    } catch (erro) {
      if (!mudou) throw erro;
    }
  }
  throw new MudouNoMeio();
}
