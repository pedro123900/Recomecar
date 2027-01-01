// Envio de UM arquivo pelo navegador: derivadas -> assinar -> PUTs -> gravar. Quem manda
// três ao mesmo tempo, repete, espera a conexão e desiste é a fila (fila-do-envio.ts).
// Cada arquivo é assinado logo antes do envio dele e gravado logo depois: um lote longo não
// perde arquivo por URL vencida, e fechar a aba no meio deixa no R2 só os três que estavam
// subindo e os que esperavam a vez de gravar.

import { conferirConexao, pedirAoSite } from "./conexao.client";
import {
  derivadasDeFoto,
  derivadasDeVideo,
  SemConversor,
  type Derivada,
  type PipelineVideo,
} from "./derivadas.client";
import type { MetadadosExif } from "./exif";
import { SemResposta, Travou, type Causa, type Passo } from "./fila-do-envio";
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

// Fase do arquivo, para o modal do lote: "preparando" não tem bytes (derivadas, HEIC,
// pôster), e só o PUT do original informa fração. "subiu" é quem espera a vez de gravar.
export interface AndamentoDoArquivo {
  fase: "preparando" | "enviando" | "subiu";
  fracao: number;
  // recomeçou do zero depois de já ter subido um pedaço
  deNovo: boolean;
}

// O texto de cada arquivo continua indo para a lista "Arquivo por arquivo"; o
// andamento em número alimenta a barra de progresso do lote.
export type AoStatus = (texto: string, andamento: AndamentoDoArquivo) => void;

interface Dados {
  largura: number;
  altura: number;
  duracao: number | null;
  thumb: Derivada;
  // a media da foto ou o pôster do vídeo
  segunda: Derivada;
}

type Urls = { original: string; thumb: string; media?: string; poster?: string };
type Pedaco = "thumb" | "segunda" | "original";

// O que já andou de um arquivo. Vale de uma tentativa para a outra e, quando a pessoa para
// o envio, de um envio para o seguinte: o que subiu não sobe de novo.
export interface JaFeito {
  dados: Dados | null;
  assinatura: {
    bilhete: string;
    urls: Urls;
    feitaEm: number;
    // a escolha que o bilhete leva
    lugar: string;
  } | null;
  subiram: Set<Pedaco>;
  // um pedaço do original já subiu neste envio: se ele recomeçar, a barra volta
  andou: boolean;
  // um gravar foi pedido e a resposta não veio: o arquivo pode já estar no acervo, ou chegar lá
  // atrasado, e nenhuma recusa que venha depois desmente isso
  gravarSemResposta: boolean;
}

export const nadaFeito = (): JaFeito => ({
  dados: null,
  assinatura: null,
  subiram: new Set(),
  andou: false,
  gravarSemResposta: false,
});

function esquecerOEnvio(feito: JaFeito) {
  feito.assinatura = null;
  feito.subiram.clear();
  feito.gravarSemResposta = false;
}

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
  feito: JaFeito;
}

export type ResultadoEnvio =
  | { ok: true; texto: string }
  // lugarRecusado: o servidor não aceitou o lugar escolhido à mão
  | { ok: false; texto: string; lugarRecusado?: boolean };

// O que o envio pede ao navegador e à rede, cada coisa uma vez só.
export interface Rede {
  preparar(item: ArquivoParaEnviar, sinal: AbortSignal): Promise<Dados>;
  pedir(corpo: unknown, sinal: AbortSignal): Promise<Record<string, unknown>>;
  subir(
    url: string,
    corpo: Blob,
    headers: Record<string, string>,
    sinal: AbortSignal,
    aoAndar: (fracao: number) => void,
  ): Promise<void>;
  // o arquivo escolhido ainda está no computador, igual
  legivel(arquivo: File): Promise<boolean>;
}

export class FalhaPut extends Error {
  constructor(public status: number | null) {
    super(`PUT ${status ?? "sem resposta"}`);
  }
}

// Repetir não resolve: o arquivo falha na hora, sem segunda tentativa.
class Recusado extends Error {
  constructor(readonly falha: FalhaEnvio) {
    super(`recusado: ${falha.tipo}`);
  }
}

// A URL assinada vale 15 minutos. Trocada antes, o original de alguns GB não começa a subir
// para ser recusado.
const RENOVAR_DEPOIS_DE_MS = 10 * 60_000;

// Pedido demais, ou o armazenamento com problema: costuma passar.
const costumaPassar = (status: number) => status === 408 || status === 429 || status >= 500;

export async function enviarArquivo(
  item: ArquivoParaEnviar,
  passo: Passo,
  rede: Rede,
  aoStatus: AoStatus,
): Promise<ResultadoEnvio> {
  const { arquivo, mime, ehVideo, feito } = item;
  const lugar = JSON.stringify(item.escolha);
  const preparando = () =>
    aoStatus("Preparando", { fase: "preparando", fracao: 0, deNovo: false });
  const enviando = (fracao: number, deNovo: boolean) =>
    aoStatus(`${deNovo ? "Enviando de novo" : "Enviando"}: ${Math.floor(fracao * 100)}%`, {
      fase: "enviando",
      fracao,
      deNovo,
    });
  const antiga = feito.assinatura;
  const trocouDeLugar = antiga !== null && antiga.lugar !== lugar;

  // Ele conta desde que pega o lugar, também à espera da vez de ser aberto. Se já tinha
  // andado, a barra volta junto com a palavra que explica por quê.
  if (feito.subiram.has("original") && !trocouDeLugar) enviando(1, false);
  else if (feito.andou) enviando(0, true);
  else preparando();

  // Parado no meio, o arquivo ficou no lote e trocou de lugar: o bilhete dele leva o
  // antigo. Se o registro chegou ao banco, o arquivo já entrou, e é o que se diz. Com um
  // gravar sem resposta, a tela só pergunta, e nada é apagado, como no desistirDoArquivo.
  if (trocouDeLugar) {
    const { bilhete } = antiga;
    const soPerguntar = feito.gravarSemResposta;
    const descartado = await passo.pelaRede((sinal) =>
      rede.pedir({ intent: "descartar", bilhete, soPerguntar }, sinal),
    );
    const desfecho = desfechoSemDestino(null, descartado, null);
    if (desfecho.ok) return desfecho;
    esquecerOEnvio(feito);
  }

  // 1. Derivadas ANTES de assinar: arquivo que o navegador não abre falha
  // aqui, sem nada no R2.
  const dados = (feito.dados ??= await passo.umPorVez((sinal) => {
    preparando();
    return rede.preparar(item, sinal);
  }));

  // 2. Assinatura deste arquivo, com a escolha de lugar conferida no servidor.
  if (feito.assinatura === null) {
    const assinado = await passo.pelaRede((sinal) =>
      rede.pedir(pedidoDeAssinatura(item), sinal),
    );
    if (typeof assinado.recusa === "string") {
      return {
        ok: false,
        texto: textoRecusaLugar(assinado.recusa as RecusaLugar, item.nomeDoMomento),
        lugarRecusado: true,
      };
    }
    if (typeof assinado.erro === "string") return { ok: false, texto: assinado.erro };
    feito.assinatura = {
      bilhete: assinado.bilhete as string,
      urls: assinado.urls as Urls,
      feitaEm: Date.now(),
      lugar,
    };
  }
  const assinatura = feito.assinatura;
  const { bilhete } = assinatura;

  // URLs novas para as mesmas chaves. Se o site recusa a troca, ficam as que já havia, e quem
  // diz o motivo é o R2.
  async function renovar(sinal: AbortSignal): Promise<boolean> {
    const { urls } = await rede.pedir({ intent: "renovar", bilhete }, sinal);
    if (!urls) return false;
    assinatura.urls = urls as Urls;
    assinatura.feitaEm = Date.now();
    return true;
  }

  // 3. PUTs: derivadas primeiro (segundos), original por último (pode levar
  // muito): os três começam logo depois da assinatura. Headers extras viram
  // metadata do objeto no R2 (CLAUDE.md, "Como a mídia é servida").
  const daDerivada = (d: Derivada) => ({
    corpo: d.blob,
    headers: { "Content-Type": d.contentType, "Cache-Control": CACHE_IMUTAVEL },
  });
  const envios = [
    { pedaco: "thumb", url: (u: Urls) => u.thumb, ...daDerivada(dados.thumb) },
    {
      pedaco: "segunda",
      url: (u: Urls) => (ehVideo ? u.poster! : u.media!),
      ...daDerivada(dados.segunda),
    },
    {
      pedaco: "original",
      url: (u: Urls) => u.original,
      corpo: arquivo,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": disposicaoAnexo(arquivo.name),
        "Cache-Control": CACHE_IMUTAVEL,
      },
    },
  ] as const;
  let deNovo = false;
  for (const { pedaco, url, corpo, headers } of envios) {
    if (feito.subiram.has(pedaco)) continue;
    await passo.pelaRede(async (sinal, andou) => {
      const andar = (fracao: number) => {
        andou();
        // a barra só anda com o original
        const doOriginal = pedaco === "original" ? fracao : 0;
        feito.andou ||= doOriginal > 0;
        enviando(doOriginal, deNovo);
      };
      const mandar = () => {
        // o arquivo que largou o lugar durante a troca não sobe: nada pararia mais o PUT
        sinal.throwIfAborted();
        deNovo = feito.andou;
        andar(0);
        return rede.subir(url(assinatura.urls), corpo, headers, sinal, andar);
      };
      if (Date.now() - assinatura.feitaEm > RENOVAR_DEPOIS_DE_MS) await renovar(sinal);
      try {
        await mandar().catch(async (erro) => {
          // 403 = URL vencida, com o relógio do computador adiantado ou atrasado
          if (!(erro instanceof FalhaPut) || erro.status !== 403) throw erro;
          if (!(await renovar(sinal))) throw erro;
          await mandar();
        });
      } catch (erro) {
        if (!(erro instanceof FalhaPut)) throw erro;
        const { status } = erro;
        // o cartão de memória que saiu do computador falha igual a uma conexão que caiu
        if (status === null && !(await rede.legivel(arquivo))) {
          throw new Recusado({ tipo: "arquivo" });
        }
        const falha = { tipo: "put", status } as const;
        throw status === null || costumaPassar(status)
          ? new SemResposta(falha)
          : new Recusado(falha);
      }
    });
    feito.subiram.add(pedaco);
  }

  // 4. Registro no banco, logo depois dos PUTs. Repetir não duplica: a chave é única no
  // banco, e o segundo gravar devolve o destino do que já está lá.
  await passo.minhaVez(() =>
    aoStatus("Já subiu, e espera a vez de entrar na edição.", {
      fase: "subiu",
      fracao: 1,
      deNovo: false,
    }),
  );
  enviando(1, deNovo);
  const gravado = await passo.pelaRede(async (sinal) => {
    const haviaOutro = feito.gravarSemResposta;
    feito.gravarSemResposta = true;
    const resposta = await rede.pedir(
      {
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
      },
      sinal,
    );
    // para a fila, quem largou o lugar nessa hora ficou sem resposta
    sinal.throwIfAborted();
    feito.gravarSemResposta = haviaOutro;
    if (resposta.falha === "banco") throw new SemResposta({ tipo: "banco" });
    return resposta;
  });
  if (gravado.destino) {
    return {
      ok: true,
      texto: textoEnviado(gravado.destino as Destino, item.nomeDoMomento),
    };
  }
  throw new Recusado(
    typeof gravado.erro === "string"
      ? { tipo: "registro", motivo: gravado.erro }
      : { tipo: "banco" },
  );
}

// Tira do R2 o que já subiu deste arquivo (melhor esforço).
async function descartar(feito: JaFeito, rede: Rede, sinal: AbortSignal) {
  if (feito.assinatura === null) return null;
  const { bilhete } = feito.assinatura;
  esquecerOEnvio(feito);
  return rede.pedir({ intent: "descartar", bilhete }, sinal).catch(() => null);
}

// O fim de um arquivo que não foi. Com um gravar sem resposta, nada é apagado: ele pode
// chegar ao banco atrasado, e o registro ficaria sem arquivo. O bilhete fica, e "Enviar de
// novo" pergunta ao banco pelo mesmo arquivo, em vez de criar um segundo. Nos outros casos, o
// descartar confere no banco antes de apagar (upload.ts, desfechoSemDestino).
export async function desistirDoArquivo(
  { feito, nomeDoMomento }: Pick<ArquivoParaEnviar, "feito" | "nomeDoMomento">,
  erro: unknown,
  rede: Rede,
  sinal: AbortSignal,
): Promise<ResultadoEnvio> {
  const descartado = feito.gravarSemResposta ? null : await descartar(feito, rede, sinal);
  const conhecido =
    erro instanceof SemResposta || erro instanceof Travou || erro instanceof Recusado;
  const motivo = textoFalha(conhecido ? erro.falha : { tipo: "pagina" });
  return desfechoSemDestino({ erro: motivo }, descartado, nomeDoMomento);
}

// --- O navegador ----------------------------------------------------------

async function legivel(arquivo: File): Promise<boolean> {
  try {
    await arquivo.slice(0, 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

async function preparar(item: ArquivoParaEnviar, sinal: AbortSignal): Promise<Dados> {
  const { arquivo, mime, ehVideo } = item;
  try {
    if (ehVideo) {
      const d = item.video ?? (await derivadasDeVideo(arquivo, sinal));
      return { ...d, segunda: d.poster };
    }
    const d = await derivadasDeFoto(arquivo, mime, sinal);
    return { ...d, duracao: null, segunda: d.media };
  } catch (erro) {
    if (erro instanceof SemConversor) throw new SemResposta({ tipo: "conversor" });
    if (!(await legivel(arquivo))) throw new Recusado({ tipo: "arquivo" });
    throw new Recusado({ tipo: ehVideo ? "video" : "foto" });
  }
}

// PUT com XMLHttpRequest: o fetch não informa o progresso do envio, e um
// vídeo de alguns GB sem porcentagem parece travado.
const subir: Rede["subir"] = (url, corpo, headers, sinal, aoAndar) =>
  new Promise((resolver, rejeitar) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [nome, valor] of Object.entries(headers)) {
      xhr.setRequestHeader(nome, valor);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) aoAndar(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolver()
        : rejeitar(new FalhaPut(xhr.status));
    xhr.onerror = () => rejeitar(new FalhaPut(null));
    xhr.onabort = () => rejeitar(new FalhaPut(null));
    sinal.addEventListener("abort", () => xhr.abort());
    xhr.send(corpo);
  });

// Onde fica o bucket: é o segundo endereço que separa "a internet caiu" de "o site caiu". Quem
// diz é a primeira assinatura, e ele vale até a página sair. O envio de quem parou e continua
// começa com os bilhetes que já tinha, sem assinatura nova.
let armazenamento: string | null = null;

// A rede de verdade, para um lote.
export function redeDoNavegador(
  enderecoDaAcao: string,
): Rede & { conferir: () => Promise<Causa | null> } {
  return {
    preparar,
    legivel,
    subir,
    async pedir(corpo, sinal) {
      const resposta = await pedirAoSite(enderecoDaAcao, corpo, sinal);
      const { urls } = resposta as { urls?: Urls };
      if (urls) armazenamento = new URL(urls.original).origin;
      return resposta;
    },
    conferir: () => conferirConexao(enderecoDaAcao, armazenamento),
  };
}
