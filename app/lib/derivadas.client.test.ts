import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// O conversor de verdade (libheif em WebAssembly) só roda no navegador; aqui
// a fábrica do mock conta quantas vezes o módulo foi carregado.
const conversor = vi.hoisted(() => ({
  carregamentos: 0,
  bitmap: { origem: "conversor" },
  heicTo: vi.fn(),
}));
vi.mock("heic-to", () => {
  conversor.carregamentos++;
  conversor.heicTo.mockResolvedValue(conversor.bitmap);
  return { heicTo: conversor.heicTo };
});

import { abrirImagem } from "./derivadas.client";

const BITMAP_NATIVO = { origem: "navegador" };
const nativo = vi.fn();

beforeEach(() => {
  nativo.mockReset().mockResolvedValue(BITMAP_NATIVO);
  conversor.heicTo.mockClear();
  vi.stubGlobal("createImageBitmap", nativo);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// A ordem importa: o primeiro teste confere que o conversor nunca carregou.
describe("abrirImagem", () => {
  test("JPEG abre pelo navegador e não carrega o conversor", async () => {
    const arquivo = new File([new Uint8Array(4)], "IMG_0001.jpg");
    expect(await abrirImagem(arquivo, "image/jpeg")).toBe(BITMAP_NATIVO);
    expect(nativo).toHaveBeenCalledWith(arquivo);
    expect(conversor.carregamentos).toBe(0);
    expect(conversor.heicTo).not.toHaveBeenCalled();
  });

  test.for(["image/heic", "image/heif"])(
    "%s passa pelo conversor, que entrega o bitmap das derivadas",
    async (tipo) => {
      const arquivo = new File([new Uint8Array(4)], "IMG_0001.HEIC");
      expect(await abrirImagem(arquivo, tipo)).toBe(conversor.bitmap);
      expect(conversor.heicTo).toHaveBeenCalledWith({
        blob: arquivo,
        type: "bitmap",
      });
      expect(nativo).not.toHaveBeenCalled();
      expect(conversor.carregamentos).toBe(1);
    },
  );
});
