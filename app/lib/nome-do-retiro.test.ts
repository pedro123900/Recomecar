import { describe, expect, test } from "vitest";
import { tamanhoDoNome } from "./nome-do-retiro";

// o que o navegador faz com min() e vw, numa tela daquela largura
function emPx(css: string, tela: number): number {
  const partes = /^min\((\d+)px, \(100vw - (\d+)px\) \/ ([\d.]+)\)$/.exec(css);
  if (!partes) throw new Error(`forma inesperada: ${css}`);
  const [maximo, margens, largura] = partes.slice(1).map(Number);
  return Math.round(Math.min(maximo, (tela - margens) / largura));
}

describe("tamanhoDoNome: o número e a série cabem entre as margens", () => {
  test.each([
    // número, série, em 390, em 360 e em 320px
    [99, "Recomeçar", 122, 116, 101],
    [10, "Recomeçar", 122, 122, 106],
    [9, "Recomeçar", 122, 122, 122],
    [10, "Renascer", 122, 122, 118],
    [100, "Recomeçar", 109, 99, 87],
  ] as const)("dado %s %s, então o número mede o da tabela", (numero, serie, em390, em360, em320) => {
    const css = tamanhoDoNome(numero, serie);
    expect([emPx(css, 390), emPx(css, 360), emPx(css, 320)]).toEqual([em390, em360, em320]);
  });
});
