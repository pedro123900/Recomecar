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

import {
  abrirImagem,
  derivadasDeFoto,
  derivadasDeVideo,
} from "./derivadas.client";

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

test("o conversor que não foi baixado não é defeito da foto", async () => {
  vi.resetModules();
  vi.doMock("heic-to", () => {
    throw new TypeError("Failed to fetch dynamically imported module");
  });
  const { abrirImagem: abrir, SemConversor } = await import("./derivadas.client");
  const arquivo = new File([new Uint8Array(4)], "IMG_0001.HEIC");
  await expect(abrir(arquivo, "image/heic")).rejects.toBeInstanceOf(SemConversor);
});

// O canvas do navegador, só com o que as derivadas usam. O arquivo que ele
// devolve diz o tamanho em que a imagem foi desenhada.
function canvasFalso() {
  const canvas = {
    width: 0,
    height: 0,
    desenhado: "",
    getContext: () => ({
      drawImage: (_fonte: unknown, x: number, y: number, l: number, a: number) => {
        canvas.desenhado = `${l}x${a} em ${x},${y}`;
      },
    }),
    toBlob: (entregar: (b: Blob) => void, tipo: string) =>
      entregar(
        new Blob([`${canvas.width}x${canvas.height}, desenho de ${canvas.desenhado}`], {
          type: tipo,
        }),
      ),
  };
  return canvas;
}

const tamanho = async (derivada: { blob: Blob }) => {
  const [quadro, desenho] = (await derivada.blob.text()).split(", desenho de ");
  // a imagem ocupa o quadro inteiro, sem faixa vazia
  expect(desenho).toBe(`${quadro} em 0,0`);
  return quadro;
};

function fotoDe(largura: number, altura: number) {
  vi.stubGlobal("document", { createElement: canvasFalso });
  nativo.mockResolvedValue({ width: largura, height: altura, close: () => {} });
  return derivadasDeFoto(new File([], "IMG_0001.jpg"), "image/jpeg");
}

// O <video> do navegador: ao receber o endereço, avisa que carregou; ao mudar
// de instante, avisa que chegou nele.
function videoFalso(largura: number, altura: number) {
  const video = {
    videoWidth: largura,
    videoHeight: altura,
    duration: 12,
    onloadeddata: () => {},
    onseeked: () => {},
    set src(_: string) {
      queueMicrotask(() => video.onloadeddata());
    },
    set currentTime(_: number) {
      queueMicrotask(() => video.onseeked());
    },
  };
  return video;
}

function videoDe(largura: number, altura: number) {
  vi.stubGlobal("document", {
    createElement: (nome: string) =>
      nome === "video" ? videoFalso(largura, altura) : canvasFalso(),
  });
  return derivadasDeVideo(new File([], "VID_0001.mp4"));
}

describe("tamanho das derivadas", () => {
  test("dada uma foto de 6000x4000, então a miniatura sai com 600x400 e a média com 1600x1067", async () => {
    const foto = await fotoDe(6000, 4000);
    expect(await tamanho(foto.thumb)).toBe("600x400");
    expect(await tamanho(foto.media)).toBe("1600x1067");
  });

  test("dado um vídeo de 1920x1080, então a miniatura sai com 600x338 e o pôster com 1600x900", async () => {
    const video = await videoDe(1920, 1080);
    expect(await tamanho(video.thumb)).toBe("600x338");
    expect(await tamanho(video.poster)).toBe("1600x900");
  });

  test("dada uma foto com menos de 600px no lado maior, então a miniatura não amplia", async () => {
    const foto = await fotoDe(480, 320);
    expect(await tamanho(foto.thumb)).toBe("480x320");
    expect(await tamanho(foto.media)).toBe("480x320");
  });
});
