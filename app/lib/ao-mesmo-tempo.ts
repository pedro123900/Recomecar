// Dois ao mesmo tempo (decisão do Pedro de 26/12/2026): a equipe tem uma programação enquanto
// os encontristas têm outra. A FILA é a corrente do dia, um momento depois do outro. DO LADO
// é quem acontece ao mesmo tempo que alguém dela. As contas de corrente.ts recebem só a fila,
// e o que é de quem está do lado mora aqui. As listas são de um dia só, já em ordem
// (ordenarDoDia).

import { milissegundosEntre, somarMilissegundos } from "./cronograma";

interface ComLado {
  ao_mesmo_tempo: 0 | 1;
}

interface NoDia extends ComLado {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

// O tipo não deixa passar para as contas da corrente uma lista que tenha gente do lado.
export type NaFila<M extends ComLado> = M & { ao_mesmo_tempo: 0 };

export const filaDe = <M extends ComLado>(momentos: M[]): NaFila<M>[] =>
  momentos.filter((m): m is NaFila<M> => m.ao_mesmo_tempo === 0);

export const doLadoEm = <M extends ComLado>(momentos: M[]): M[] =>
  momentos.filter((m) => m.ao_mesmo_tempo === 1);

// O momento da fila em que quem está do lado começa: o último que já começou ou, se nenhum
// começou, o primeiro do dia. É calculado na hora, nunca guardado: um id gravado seria uma
// segunda verdade, e mudaria a cada edição.
export function presoA<M extends { inicio: string }>(
  { inicio }: { inicio: string },
  fila: M[],
): M | undefined {
  return fila.filter((m) => m.inicio <= inicio).at(-1) ?? fila[0];
}

export interface Junto {
  id: number;
  nome: string;
  // a quem está preso
  com: string;
  inicio: string;
  fim: string;
}

// Quem está do lado anda o quanto andou o começo do momento a que está preso, início e fim
// juntos. `doDia` é o que havia antes da ação, e `mudancas`, o que ela muda na fila.
export function quemVaiJunto(
  doDia: NoDia[],
  mudancas: { id: number; nome: string; inicio: string }[],
): Junto[] {
  const fila = filaDe(doDia);
  return doLadoEm(doDia).flatMap((m) => {
    const preso = presoA(m, fila);
    const mudou = mudancas.find((x) => x.id === preso?.id);
    if (preso === undefined || mudou === undefined || mudou.inicio === preso.inicio) return [];
    const ms = milissegundosEntre(preso.inicio, mudou.inicio);
    const [inicio, fim] = [m.inicio, m.fim].map((x) => somarMilissegundos(x, ms));
    return [{ id: m.id, nome: m.nome, com: mudou.nome, inicio, fim }];
  });
}

// Com quem da fila um momento acontece ao mesmo tempo, e o horário que eles dividem: o do
// momento, sem passar do começo do primeiro nem do fim do último deles. Sem ninguém, o
// horário inteiro.
export interface HorarioDividido<M> {
  com: M[];
  de: string;
  ate: string;
}

export function horarioDividido<M extends { inicio: string; fim: string }>(
  { inicio, fim }: { inicio: string; fim: string },
  fila: M[],
): HorarioDividido<M> {
  const com = fila.filter((m) => m.inicio < fim && m.fim > inicio);
  if (com.length === 0) return { com, de: inicio, ate: fim };
  const comeca = com[0].inicio;
  const termina = com.reduce((ate, m) => (m.fim > ate ? m.fim : ate), "");
  return {
    com,
    de: comeca > inicio ? comeca : inicio,
    ate: termina < fim ? termina : fim,
  };
}

// Nunca existe um dia só com gente do lado. Se quem sai é o último da fila, vira fila quem
// começa primeiro e, depois, cada um que não cruza com quem já entrou nela.
export function quemViraFila(doDia: NoDia[], sai: number): number[] {
  if (filaDe(doDia).some((m) => m.id !== sai)) return [];
  const entram: number[] = [];
  let ate = "";
  for (const m of doLadoEm(doDia)) {
    if (m.inicio < ate) continue;
    entram.push(m.id);
    ate = m.fim;
  }
  return entram;
}
