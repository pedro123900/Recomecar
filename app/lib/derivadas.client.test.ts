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

  test("dada a foto que larga o lugar enquanto o conversor é baixado, então ela não é convertida depois", async () => {
    const controle = new AbortController();
    const abrindo = derivadasDeFoto(new File([], "IMG_0001.HEIC"), "image/heic", controle.signal);
    controle.abort();
    await abrindo.catch(() => {});
    expect(conversor.heicTo).not.toHaveBeenCalled();
  });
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

describe("o arquivo que larga o lugar enquanto o navegador o abre", () => {
  test("dado o vídeo que não termina de abrir, então o navegador o solta", async () => {
    const video = { src: "", removeAttribute: vi.fn(), load: vi.fn() };
    vi.stubGlobal("document", { createElement: () => video });
    const soltar = vi.spyOn(URL, "revokeObjectURL");
    const controle = new AbortController();
    const largou = vi.fn();
    derivadasDeVideo(new File([], "VID_0001.mp4"), controle.signal).catch(largou);
    const endereco = video.src;
    controle.abort();
    await Promise.resolve();
    // sem endereço, e mandado carregar de novo, o <video> para de ler o arquivo
    expect(video.removeAttribute).toHaveBeenCalledWith("src");
    expect(video.load).toHaveBeenCalledOnce();
    expect(soltar).toHaveBeenCalledWith(endereco);
    expect(largou).toHaveBeenCalledOnce();
  });

  test("dada a foto que termina de abrir depois disso, então ela é fechada sem ser desenhada", async () => {
    const foto = { width: 6000, height: 4000, close: vi.fn() };
    let terminar!: (aberta: typeof foto) => void;
    nativo.mockReturnValue(new Promise((seguir) => (terminar = seguir)));
    const desenhar = vi.fn(canvasFalso);
    vi.stubGlobal("document", { createElement: desenhar });
    const controle = new AbortController();
    const abrindo = derivadasDeFoto(new File([], "IMG_0001.jpg"), "image/jpeg", controle.signal);
    controle.abort();
    terminar(foto);
    await abrindo.catch(() => {});
    expect(desenhar).not.toHaveBeenCalled();
    expect(foto.close).toHaveBeenCalledOnce();
  });

  // o arquivo larga o lugar enquanto o navegador grava a primeira derivada
  function largaNaPrimeira() {
    const controle = new AbortController();
    const canvas = vi.fn(() => ({
      ...canvasFalso(),
      toBlob: (entregar: (b: Blob) => void, tipo: string) => {
        controle.abort();
        entregar(new Blob([], { type: tipo }));
      },
    }));
    return { sinal: controle.signal, canvas };
  }

  test("dada a foto que larga o lugar entre uma derivada e a outra, então a segunda não é desenhada", async () => {
    const foto = { width: 6000, height: 4000, close: vi.fn() };
    nativo.mockResolvedValue(foto);
    const { sinal, canvas } = largaNaPrimeira();
    vi.stubGlobal("document", { createElement: canvas });
    await derivadasDeFoto(new File([], "IMG_0001.jpg"), "image/jpeg", sinal).catch(() => {});
    expect(canvas).toHaveBeenCalledOnce();
    expect(foto.close).toHaveBeenCalledOnce();
  });

  test("dado o vídeo que larga o lugar entre o pôster e a miniatura, então ela não é desenhada", async () => {
    const video = Object.assign(videoFalso(1920, 1080), { removeAttribute() {}, load() {} });
    const { sinal, canvas } = largaNaPrimeira();
    vi.stubGlobal("document", {
      createElement: (nome: string) => (nome === "video" ? video : canvas()),
    });
    await derivadasDeVideo(new File([], "VID_0001.mp4"), sinal).catch(() => {});
    // o que viria depois da recusa ainda tem a vez de acontecer
    await new Promise((seguir) => setTimeout(seguir));
    expect(canvas).toHaveBeenCalledOnce();
  });
});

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
