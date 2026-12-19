// Convenções da migration 0001: data 'YYYY-MM-DD', datetime
// 'YYYY-MM-DD HH:MM:SS', comparação lexicográfica válida nesses formatos.

export function adicionarDias(data: string, n: number): string {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Datetime canônico em milissegundos. É hora de parede, sem fuso: o UTC aqui
// é só o relógio da conta, para a diferença entre dois datetimes não depender
// do fuso de quem roda.
function emMs(datetime: string): number {
  return Date.parse(`${datetime.replace(" ", "T")}Z`);
}

// Milissegundos de `de` até `ate`, sem arredondar: é a conta para comparar
// durações. Negativo quando `ate` vem antes.
export function milissegundosEntre(de: string, ate: string): number {
  return emMs(ate) - emMs(de);
}

// Minutos de `de` até `ate`, arredondados: é a conta do construtor, que só
// grava hora cheia de minuto. Negativo quando `ate` vem antes.
export function minutosEntre(de: string, ate: string): number {
  return Math.round(milissegundosEntre(de, ate) / 60000);
}

export function somarMinutos(datetime: string, minutos: number): string {
  return somarMilissegundos(datetime, minutos * 60000);
}

// Soma exata, para a corrente deslocar janelas gravadas com segundos sem
// arredondar para minutos.
export function somarMilissegundos(datetime: string, ms: number): string {
  return new Date(emMs(datetime) + ms)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

// Dias lógicos do retiro: datas EXPLÍCITAS, uma por dia — pré-retiro
// opcional + três dias obrigatórios. Nenhuma inferência de intervalo: a
// função só lista o que está preenchido, na ordem dos campos. O buraco de
// ~uma semana entre o pré e a sexta é normal (fotos nele => "Geral").
export function listarDiasLogicos(retiro: {
  data_pre: string | null;
  data_dia1: string;
  data_dia2: string;
  data_dia3: string;
}): string[] {
  return [retiro.data_pre, retiro.data_dia1, retiro.data_dia2, retiro.data_dia3]
    .filter((d): d is string => d !== null && d !== "");
}

// Datas do retiro editadas com cronograma existente: momentos cujo dia lógico
// saiu do conjunto de dias são apontados para aviso (nunca bloqueio).
export function momentosForaDosDias<T extends { dia: string }>(
  momentos: T[],
  dias: string[],
): T[] {
  return momentos.filter((m) => !dias.includes(m.dia));
}

export interface MomentoJanela {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

export interface Aviso {
  tipo: "buraco" | "sobreposicao";
  entre: [string, string];
  // buraco: o intervalo sem momento; sobreposição: o trecho em que os dois
  // se cruzam
  de: string;
  ate: string;
}

// Avisos entre momentos adjacentes (ordenados por início) de um dia lógico.
// Encadeamento perfeito é fim === início do próximo (janela semiaberta).
// A sobreposição é entre vizinhos. O buraco conta do maior fim até ali, e não
// do fim do vizinho: um momento longo que contém outro continua cobrindo o
// intervalo depois que o curto termina.
export function calcularAvisos(momentos: MomentoJanela[]): Aviso[] {
  const ordenados = [...momentos].sort((a, b) =>
    a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id,
  );
  const avisos: Aviso[] = [];
  // o momento que termina mais tarde entre os que já passaram
  let alcance = ordenados[0];
  for (let i = 0; i < ordenados.length - 1; i++) {
    const atual = ordenados[i];
    const proximo = ordenados[i + 1];
    if (atual.fim > alcance.fim) alcance = atual;
    if (alcance.fim < proximo.inicio) {
      avisos.push({
        tipo: "buraco",
        entre: [alcance.nome, proximo.nome],
        de: alcance.fim,
        ate: proximo.inicio,
      });
    } else if (atual.fim > proximo.inicio) {
      avisos.push({
        tipo: "sobreposicao",
        entre: [atual.nome, proximo.nome],
        de: proximo.inicio,
        ate: atual.fim < proximo.fim ? atual.fim : proximo.fim,
      });
    }
  }
  return avisos;
}
