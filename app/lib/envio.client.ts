// Envio de UM arquivo pelo navegador: derivadas -> assinar -> PUTs -> gravar.
// Cada arquivo é assinado logo antes do envio dele e gravado logo depois: um
// lote longo não perde arquivo por URL vencida, e fechar a aba no meio deixa
// no R2, no máximo, o arquivo que estava em envio.

import { derivadasDeFoto, derivadasDeVideo, type PipelineVideo } from "./derivadas.client";
import type { MetadadosExif } from "./exif";
import type { RecusaLugar } from "./lugar";
import { CACHE_IMUTAVEL, disposicaoAnexo } from "./midia";
import {
  desfechoSemDestino,
  pedidoDeAssinatura,
  textoEnviado,
  textoFalha,
  textoRecusaLugar,
  type Destino,
  type FalhaEnvio,
} from "./upload";

export type EscolhaLugar = { momentoId: number } | { dia: string };

// Fase do arquivo da vez, para o modal do lote: "preparando" não tem bytes
// (derivadas, HEIC, pôster), e só o PUT do original informa fração.
export interface AndamentoDoArquivo {
  fase: "preparando" | "enviando";
  fracao: number;
}

// O texto de cada arquivo continua indo para a lista "Arquivo por arquivo"; o
// andamento em número alimenta a barra de progresso do lote.
export type AoStatus = (texto: string, andamento: AndamentoDoArquivo) => void;

export interface ArquivoParaEnviar {
  arquivo: File;
  // tipo já resolvido (o navegador pode mandar vazio para .HEIC)
  mime: string;
  ehVideo: boolean;
  exif: MetadadosExif;
  // lugar escolhido à mão; null = segue o motor
  escolha: EscolhaLugar | null;
  // nome do momento escolhido, para as mensagens
  nomeDoMomento: string | null;
  // derivadas de vídeo já geradas para a miniatura do cartão, se houver
  video?: PipelineVideo;
}

export type ResultadoEnvio =
  | { ok: true; texto: string }
  // lugarRecusado: o servidor não aceitou o lugar escolhido à mão
  | { ok: false; texto: string; lugarRecusado?: boolean };

type Urls = { original: string; thumb: string; media?: string; poster?: string };

class FalhaPut extends Error {
  constructor(public status: number | null) {
    super(`PUT ${status ?? "sem resposta"}`);
  }
}

// PUT com XMLHttpRequest: o fetch não informa o progresso do envio, e um
// vídeo de alguns GB sem porcentagem parece travado.
function put(
  url: string,
  corpo: Blob,
  headers: Record<string, string>,
  aoProgresso?: (fracao: number) => void,
): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [nome, valor] of Object.entries(headers)) {
      xhr.setRequestHeader(nome, valor);
    }
    if (aoProgresso) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) aoProgresso(e.loaded / e.total);
      };
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolver()
        : rejeitar(new FalhaPut(xhr.status));
    xhr.onerror = () => rejeitar(new FalhaPut(null));
    xhr.onabort = () => rejeitar(new FalhaPut(null));
    xhr.send(corpo);
  });
}

export async function enviarArquivo(
  item: ArquivoParaEnviar,
  enderecoDaAcao: string,
  aoStatus: AoStatus,
): Promise<ResultadoEnvio> {
  const falhou = (falha: FalhaEnvio): ResultadoEnvio => ({
    ok: false,
    texto: textoFalha(falha),
  });
  const acao = async (payload: unknown): Promise<Record<string, unknown> | null> => {
    try {
      const r = await fetch(enderecoDaAcao, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return (await r.json()) as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  // 1. Derivadas ANTES de assinar: arquivo que o navegador não abre falha
  // aqui, sem nada no R2.
  aoStatus("Preparando", { fase: "preparando", fracao: 0 });
  const { arquivo, mime, ehVideo } = item;
  let dados: {
    largura: number;
    altura: number;
    duracao: number | null;
    thumb: { blob: Blob; contentType: string };
    segunda: { blob: Blob; contentType: string };
  };
  try {
    if (ehVideo) {
      const d = item.video ?? (await derivadasDeVideo(arquivo));
      dados = { ...d, segunda: d.poster };
    } else {
      const d = await derivadasDeFoto(arquivo, mime);
      dados = { ...d, duracao: null, segunda: d.media };
    }
  } catch {
    return falhou({ tipo: ehVideo ? "video" : "foto" });
  }

  // 2. Assinatura deste arquivo, com a escolha de lugar conferida no servidor.
  const assinado = await acao(pedidoDeAssinatura(item));
  if (!assinado) return falhou({ tipo: "servidor" });
  if (typeof assinado.recusa === "string") {
    return {
      ok: false,
      texto: textoRecusaLugar(assinado.recusa as RecusaLugar, item.nomeDoMomento),
      lugarRecusado: true,
    };
  }
  if (typeof assinado.erro === "string") return { ok: false, texto: assinado.erro };
  const bilhete = assinado.bilhete as string;
  let urls = assinado.urls as Urls;

  // 3. PUTs: derivadas primeiro (segundos), original por último (pode levar
  // muito): os três começam logo depois da assinatura. Headers extras viram
  // metadata do objeto no R2 (CLAUDE.md, "Como a mídia é servida").
  const headersDerivada = (tipo: string) => ({
    "Content-Type": tipo,
    "Cache-Control": CACHE_IMUTAVEL,
  });
  const envios: {
    url: (u: Urls) => string;
    corpo: Blob;
    headers: Record<string, string>;
    progresso: boolean;
  }[] = [
    {
      url: (u) => u.thumb,
      corpo: dados.thumb.blob,
      headers: headersDerivada(dados.thumb.contentType),
      progresso: false,
    },
    {
      url: (u) => (ehVideo ? u.poster! : u.media!),
      corpo: dados.segunda.blob,
      headers: headersDerivada(dados.segunda.contentType),
      progresso: false,
    },
    {
      url: (u) => u.original,
      corpo: arquivo,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": disposicaoAnexo(arquivo.name),
        "Cache-Control": CACHE_IMUTAVEL,
      },
      progresso: true,
    },
  ];
  aoStatus("Enviando: 0%", { fase: "enviando", fracao: 0 });
  let renovou = false;
  try {
    for (const envio of envios) {
      const enviar = () =>
        put(
          envio.url(urls),
          envio.corpo,
          envio.headers,
          envio.progresso
            ? (fracao) =>
                aoStatus(`Enviando: ${Math.floor(fracao * 100)}%`, {
                  fase: "enviando",
                  fracao,
                })
            : undefined,
        );
      try {
        await enviar();
      } catch (e) {
        // 403 = URL vencida (computador dormiu, fila parada): URLs novas para
        // as mesmas chaves, uma vez por arquivo
        if (!(e instanceof FalhaPut) || e.status !== 403 || renovou) throw e;
        renovou = true;
        const renovado = await acao({ intent: "renovar", bilhete });
        if (!renovado?.urls) throw e;
        urls = renovado.urls as Urls;
        await enviar();
      }
    }
  } catch (e) {
    // tira do R2 o que já subiu deste arquivo (melhor esforço)
    await acao({ intent: "descartar", bilhete });
    return falhou({ tipo: "put", status: e instanceof FalhaPut ? e.status : null });
  }

  // 4. Registro no banco, logo depois dos PUTs.
  const gravado = await acao({
    intent: "gravar",
    bilhete,
    foto: {
      capturadaEm: item.exif.capturadaEm,
      largura: dados.largura,
      altura: dados.altura,
      duracao: dados.duracao,
      marca: item.exif.marca,
      modelo: item.exif.modelo,
      serial: item.exif.serial,
    },
  });
  if (!gravado?.destino) {
    // sem destino na resposta, o registro pode ter sido gravado mesmo assim:
    // o descartar confere no banco antes de apagar qualquer coisa e, se achar
    // o registro, devolve o destino dele (upload.ts, desfechoSemDestino)
    const descartado = await acao({ intent: "descartar", bilhete });
    return desfechoSemDestino(gravado, descartado, item.nomeDoMomento);
  }
  return {
    ok: true,
    texto: textoEnviado(gravado.destino as Destino, item.nomeDoMomento),
  };
}
