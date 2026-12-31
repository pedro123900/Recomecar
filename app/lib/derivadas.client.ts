// Derivadas no navegador (Workers não rodam binário nativo — CLAUDE.md).
// WebP quando o canvas souber codificar; senão JPEG. O Content-Type vai no
// metadata do R2 (derivadas não têm extensão na chave).

import { ehHeic } from "./tipo-arquivo";

export interface Derivada {
  blob: Blob;
  contentType: string;
}

async function paraBlob(canvas: HTMLCanvasElement): Promise<Derivada> {
  const tentar = (tipo: string, q: number) =>
    new Promise<Blob | null>((res) => canvas.toBlob(res, tipo, q));
  const webp = await tentar("image/webp", 0.8);
  if (webp && webp.type === "image/webp") {
    return { blob: webp, contentType: "image/webp" };
  }
  const jpeg = await tentar("image/jpeg", 0.82);
  if (!jpeg) throw new Error("canvas.toBlob falhou");
  return { blob: jpeg, contentType: "image/jpeg" };
}

function desenhar(
  fonte: CanvasImageSource,
  largura: number,
  altura: number,
  maxLado: number,
): HTMLCanvasElement {
  const escala = Math.min(1, maxLado / Math.max(largura, altura));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(largura * escala));
  canvas.height = Math.max(1, Math.round(altura * escala));
  canvas.getContext("2d")!.drawImage(fonte, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Em tela de celular 3x, a foto que ocupa meia largura na grade pede 579px.
const LADO_DA_MINIATURA = 600;

// Uma derivada, se o arquivo ainda não largou o lugar.
async function derivar(
  fonte: CanvasImageSource,
  largura: number,
  altura: number,
  maxLado: number,
  sinal?: AbortSignal,
): Promise<Derivada> {
  sinal?.throwIfAborted();
  return paraBlob(desenhar(fonte, largura, altura, maxLado));
}

export interface PipelineFoto {
  largura: number;
  altura: number;
  thumb: Derivada;
  media: Derivada;
}

// HEIC: o Chrome não decodifica (só o Safari). O conversor (heic-to, libheif
// em WebAssembly, ~3 MB) entrega o ImageBitmap; o import dinâmico o mantém
// num arquivo próprio, baixado só quando o lote tem HEIC. Vale em qualquer
// navegador: um caminho só. O original enviado ao R2 continua o HEIC.
export async function abrirImagem(
  arquivo: File,
  tipo: string,
  sinal?: AbortSignal,
): Promise<ImageBitmap> {
  if (!ehHeic(tipo)) return createImageBitmap(arquivo);
  const { heicTo } = await import("heic-to").catch(() => {
    throw new SemConversor();
  });
  sinal?.throwIfAborted();
  return heicTo({ blob: arquivo, type: "bitmap" });
}

// O conversor não foi baixado: quem falhou foi a conexão, e não a foto.
export class SemConversor extends Error {}

// Abrir uma foto não tem como ser interrompido. A que termina depois de o arquivo largar o
// lugar é só fechada: o navegador já está abrindo a seguinte.
export async function derivadasDeFoto(
  arquivo: File,
  tipo: string,
  sinal?: AbortSignal,
): Promise<PipelineFoto> {
  const bitmap = await abrirImagem(arquivo, tipo, sinal);
  const { width: largura, height: altura } = bitmap;
  try {
    return {
      largura,
      altura,
      thumb: await derivar(bitmap, largura, altura, LADO_DA_MINIATURA, sinal),
      media: await derivar(bitmap, largura, altura, 1600, sinal),
    };
  } finally {
    bitmap.close();
  }
}

export interface PipelineVideo {
  largura: number;
  altura: number;
  duracao: number;
  poster: Derivada;
  thumb: Derivada;
}

export function derivadasDeVideo(
  arquivo: File,
  sinal?: AbortSignal,
): Promise<PipelineVideo> {
  return new Promise((resolver, rejeitar) => {
    const url = URL.createObjectURL(arquivo);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.src = url;
    // Quem largou o lugar solta o arquivo: o navegador já vai abrir o seguinte, e continuaria
    // lendo este ao lado dele.
    sinal?.addEventListener("abort", () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      rejeitar(sinal.reason);
    });
    video.onerror = () => {
      URL.revokeObjectURL(url);
      rejeitar(new Error("vídeo ilegível no navegador"));
    };
    video.onloadeddata = () => {
      video.currentTime = Math.min(0.1, video.duration / 2);
    };
    video.onseeked = async () => {
      const { videoWidth: largura, videoHeight: altura, duration: duracao } = video;
      try {
        const poster = await derivar(video, largura, altura, 1600, sinal);
        const thumb = await derivar(video, largura, altura, LADO_DA_MINIATURA, sinal);
        resolver({ largura, altura, duracao, poster, thumb });
      } catch (e) {
        rejeitar(e as Error);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
  });
}
