// Miniaturas dos cartões do lote, na tela de upload: geradas no navegador,
// uma por vez e só quando o cartão chega perto da tela. Um lote tem centenas
// de arquivos, com HEIC (conversão lenta) e vídeos de GB no meio: gerar tudo
// de uma vez travaria a tela.

import { abrirImagem, derivadasDeVideo, type PipelineVideo } from "./derivadas.client";

// o cartão chega a 261px de largura: sobra para a tela de densidade maior
const LADO = 480;

// Fila única: cada miniatura espera a anterior terminar, e entre uma e outra
// o navegador atende cliques e rolagem.
let fila: Promise<unknown> = Promise.resolve();

export function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const proxima = fila.then(
    () => new Promise<void>((r) => setTimeout(r, 0)).then(tarefa),
  );
  fila = proxima.catch(() => undefined);
  return proxima;
}

export async function miniaturaDeFoto(arquivo: File, tipo: string): Promise<Blob> {
  const bitmap = await abrirImagem(arquivo, tipo);
  try {
    const escala = Math.min(1, LADO / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolver, rejeitar) =>
      canvas.toBlob(
        (b) => (b ? resolver(b) : rejeitar(new Error("canvas.toBlob falhou"))),
        "image/jpeg",
        0.7,
      ),
    );
  } finally {
    bitmap.close();
  }
}

// O vídeo já sai com as derivadas do envio (poster e thumb são pequenos): o
// cartão usa a thumb e a duração, e o envio reaproveita o resultado.
export function miniaturaDeVideo(arquivo: File): Promise<PipelineVideo> {
  return derivadasDeVideo(arquivo);
}
