import { describe, expect, test } from "vitest";
import type { ItemGaleria } from "./galeria";
import { parDaVisita, sortearPar, type Par } from "./par-de-fotos";

const emPe = (id: number) => ({ id, largura: 4000, altura: 6000 });
const deitada = (id: number) => ({ id, largura: 6000, altura: 4000 });

// um sorteio que devolve, em ordem, os números que o teste escolher
const sorteio = (...numeros: number[]) => () => {
  const n = numeros.shift();
  if (n === undefined) throw new Error("sorteou mais vezes do que o esperado");
  return n;
};
const ids = (fotos: { id: number }[]) => fotos.map((f) => f.id);

describe("sortearPar: as duas fotos da página do retiro", () => {
  test("dado um álbum com fotos em pé e deitadas, então sai uma de cada, com a em pé à esquerda", () => {
    const album = [deitada(1), emPe(2), deitada(3), emPe(4)];
    expect(ids(sortearPar(album, sorteio(0, 0)))).toEqual([2, 1]);
    expect(ids(sortearPar(album, sorteio(0.99, 0.99)))).toEqual([4, 3]);
  });

  test("dado cada número do sorteio, então toda foto do álbum pode sair", () => {
    const album = [emPe(1), emPe(2), emPe(3), deitada(4), deitada(5)];
    const sairam = new Set<number>();
    for (let a = 0; a < 1; a += 0.1) {
      for (let b = 0; b < 1; b += 0.1) ids(sortearPar(album, sorteio(a, b))).forEach((id) => sairam.add(id));
    }
    expect([...sairam].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  test("dado um álbum só com deitadas, então saem duas diferentes, na ordem do álbum", () => {
    const album = [deitada(1), deitada(2), deitada(3)];
    expect(ids(sortearPar(album, sorteio(0.99, 0)))).toEqual([1, 3]);
    expect(ids(sortearPar(album, sorteio(0, 0)))).toEqual([1, 2]);
    expect(ids(sortearPar(album, sorteio(0.5, 0.5)))).toEqual([2, 3]);
  });

  test("dado um álbum só com fotos em pé, então também saem duas diferentes", () => {
    expect(ids(sortearPar([emPe(1), emPe(2)], sorteio(0.99, 0)))).toEqual([1, 2]);
  });

  test("dada uma foto quadrada, então ela conta como deitada", () => {
    const quadrada = { id: 9, largura: 4000, altura: 4000 };
    expect(ids(sortearPar([quadrada, emPe(1)], sorteio(0, 0)))).toEqual([1, 9]);
  });

  test("dada uma foto só, então sai ela sozinha; dada nenhuma, então nenhuma", () => {
    expect(ids(sortearPar([emPe(1)], sorteio()))).toEqual([1]);
    expect(sortearPar([], sorteio())).toEqual([]);
  });
});

describe("parDaVisita: as mesmas duas enquanto a pessoa navega", () => {
  // o álbum tem as fotos de 1 a 10, todas no ar; sem foto no par, o retiro não tem nenhuma
  const par = (...fotos: number[]): Par => ({
    album: 7,
    fotos: fotos.map((id) => ({ id }) as ItemGaleria),
    paginas: {},
    possiveis: fotos.length > 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [],
  });

  test("dado um par já mostrado, quando a página é lida de novo, então vale o de antes", () => {
    const guardados = new Map<string, Par>();
    const primeiro = par(1, 2);
    expect(parDaVisita(guardados, "97-teste", primeiro)).toBe(primeiro);
    expect(parDaVisita(guardados, "97-teste", par(3, 4))).toBe(primeiro);
  });

  test("dados dois retiros, então cada um tem o seu", () => {
    const guardados = new Map<string, Par>();
    const [um, outro] = [par(1, 2), par(3, 4)];
    parDaVisita(guardados, "97-teste", um);
    expect(parDaVisita(guardados, "98-teste", outro)).toBe(outro);
    expect(parDaVisita(guardados, "97-teste", par(5, 6))).toBe(um);
  });

  test("dado um retiro sem foto, quando as fotos chegam, então elas aparecem na leitura seguinte", () => {
    const guardados = new Map<string, Par>();
    parDaVisita(guardados, "97-teste", par());
    const chegaram = par(1, 2);
    expect(parDaVisita(guardados, "97-teste", chegaram)).toBe(chegaram);
  });

  test("dado um par guardado, quando o retiro fica sem foto, então vale o que o servidor diz", () => {
    const guardados = new Map<string, Par>();
    parDaVisita(guardados, "97-teste", par(1, 2));
    expect(parDaVisita(guardados, "97-teste", par()).fotos).toEqual([]);
  });

  test("dado um retiro que ficou sem foto no meio da visita, quando chegam outras, então valem as novas", () => {
    const guardados = new Map<string, Par>();
    const doOutroRetiro = par(7, 8);
    parDaVisita(guardados, "98-teste", doOutroRetiro);
    parDaVisita(guardados, "97-teste", par(1, 2));
    parDaVisita(guardados, "97-teste", par());
    const novas = par(3, 4);
    expect(parDaVisita(guardados, "97-teste", novas)).toBe(novas);
    expect(parDaVisita(guardados, "97-teste", par(5, 6))).toBe(novas);
    expect(parDaVisita(guardados, "98-teste", par(9, 10))).toBe(doOutroRetiro);
  });
});
