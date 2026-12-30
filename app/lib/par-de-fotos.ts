// As duas fotos da página do retiro (decisões do Pedro de 21 a 30/12/2026): sorteadas a cada
// visita, e as mesmas enquanto a pessoa navega. Funções puras.

import type { ItemGaleria } from "./galeria";

interface ComMedida {
  largura: number;
  altura: number;
}

// Uma em pé, à esquerda, e uma deitada, quando há das duas: é o par do desenho. Quadrada
// conta como deitada. Só de um tipo, duas diferentes, na ordem da lista. Uma só, ela sozinha.
export function sortearPar<T extends ComMedida>(fotos: readonly T[], sorteio: () => number): T[] {
  if (fotos.length < 2) return [...fotos];
  const uma = (lista: readonly T[]) => lista[Math.floor(sorteio() * lista.length)];
  const emPe = fotos.filter((f) => f.altura > f.largura);
  const deitadas = fotos.filter((f) => f.altura <= f.largura);
  if (emPe.length > 0 && deitadas.length > 0) return [uma(emPe), uma(deitadas)];
  const primeira = uma(fotos);
  const outra = uma(fotos.filter((f) => f !== primeira));
  return fotos.indexOf(primeira) < fotos.indexOf(outra) ? [primeira, outra] : [outra, primeira];
}

export interface Par {
  // de onde as fotos saíram: nulo nas de reserva
  album: number | null;
  // duas; uma, se só há ela; nenhuma, no retiro sem foto
  fotos: ItemGaleria[];
  // a página da grade do álbum, só das que estão depois da primeira
  paginas: Record<number, string>;
}

// O servidor sorteia a cada leitura da página, e abrir uma foto e voltar é uma leitura nova.
// O navegador guarda o primeiro par de cada retiro enquanto o site está aberto, e é ele que
// vale; recarregar a página é uma visita nova. Se o servidor não tem mais foto para mostrar, as
// guardadas também saíram do ar: vale o que ele diz, e o par é esquecido, para não voltar
// quando chegarem outras.
export function parDaVisita(guardados: Map<string, Par>, edicao: string, novo: Par): Par {
  if (novo.fotos.length === 0) {
    guardados.delete(edicao);
    return novo;
  }
  const guardado = guardados.get(edicao);
  if (guardado) return guardado;
  guardados.set(edicao, novo);
  return novo;
}
