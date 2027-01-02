// Apagar foto no admin: as contas e os textos. A rota lê as chaves do banco
// (nunca do navegador), apaga os registros e só depois os arquivos, pelo
// endpoint S3 do R2 (DeleteObjects). Registro antes do arquivo: nunca sobra
// foto quebrada na galeria; o que pode sobrar é arquivo sem registro, e a
// tela lista as chaves.

import { chavesDerivadas } from "./chaves-r2";
import { contarMidia } from "./formato";

// A tela seleciona no máximo uma página da grade (120). O teto do servidor
// mantém o pedido num só DeleteObjects: 250 fotos x 4 chaves = 1000.
export const MAX_FOTOS_POR_PEDIDO = 250;
// Limite por chamada do DeleteObjects (S3) e do delete() do binding do R2.
export const MAX_CHAVES_POR_LOTE = 1000;

export function lerIdsParaApagar(
  bruto: unknown,
): { ok: true; ids: number[] } | { ok: false; erro: string } {
  const valido =
    Array.isArray(bruto) &&
    bruto.every((id) => typeof id === "number" && Number.isInteger(id) && id > 0);
  if (!valido) {
    return {
      ok: false,
      erro: "Nada foi apagado: o pedido não trouxe a lista das fotos. Recarregue a página e selecione de novo.",
    };
  }
  const ids = [...new Set(bruto as number[])];
  if (ids.length === 0) {
    return { ok: false, erro: "Nada foi apagado: nenhuma foto estava selecionada." };
  }
  if (ids.length > MAX_FOTOS_POR_PEDIDO) {
    return {
      ok: false,
      erro: `Nada foi apagado: o pedido tinha ${ids.length} fotos, e o limite é ${MAX_FOTOS_POR_PEDIDO} por vez. Apague uma página de cada vez.`,
    };
  }
  return { ok: true, ids };
}

// A grade manda, junto de cada id, a chave do original que ela mostrou, e o
// servidor só apaga a linha em que os dois conferem. O id sozinho não basta:
// a tabela reutiliza o id da última foto apagada, e uma grade aberta há mais
// tempo em outra aba apagaria a foto nova que ficou com o número da antiga.
// A chave daqui é só conferência: o que sai do R2 continua vindo do banco.
export function lerChavesVistas(
  bruto: unknown,
  ids: number[],
): { ok: true; pares: [number, string][] } | { ok: false; erro: string } {
  const recusa = {
    ok: false as const,
    erro: "Nada foi apagado: o pedido não trouxe o arquivo de cada foto. Recarregue a página e selecione de novo.",
  };
  if (typeof bruto !== "object" || bruto === null || Array.isArray(bruto)) {
    return recusa;
  }
  const vistas = bruto as Record<string, unknown>;
  const pares: [number, string][] = [];
  for (const id of ids) {
    const chave = Object.hasOwn(vistas, String(id)) ? vistas[String(id)] : null;
    if (typeof chave !== "string" || chave === "") return recusa;
    pares.push([id, chave]);
  }
  return { ok: true, pares };
}

// Original + thumb + media + poster de cada foto. Foto não tem poster e vídeo
// não tem media: pedir a chave que não existe não é erro no R2, e assim o
// apagar não depende do tipo gravado.
export function chavesParaApagar(originais: string[]): string[] {
  const chaves: string[] = [];
  for (const original of originais) {
    chaves.push(original);
    try {
      const d = chavesDerivadas(original);
      chaves.push(d.thumb, d.media, d.poster);
    } catch {
      // chave fora da convenção: não há derivadas a deduzir
    }
  }
  return chaves;
}

// O apagar só alcança o prefixo do próprio ambiente ("_teste" em dev,
// "retiros" em produção). A chave vem do banco, e o banco local pode ser uma
// cópia do de produção: sem esta conferência, apagar uma foto no admin local
// tiraria do bucket o arquivo de produção. A chave de fora fica no bucket e
// volta na lista do que não saiu, para quem cuida do painel decidir.
export function separarPorPrefixo(
  originais: string[],
  prefixo: string,
): { dentro: string[]; fora: string[] } {
  const inicio = `${prefixo}/`;
  const dentro: string[] = [];
  const fora: string[] = [];
  for (const original of originais) {
    (original.startsWith(inicio) ? dentro : fora).push(original);
  }
  return { dentro, fora };
}

export function dividirEmLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    lotes.push(itens.slice(i, i + tamanho));
  }
  return lotes;
}

const ESCAPES: [RegExp, string][] = [
  [/&/g, "&amp;"],
  [/</g, "&lt;"],
  [/>/g, "&gt;"],
  [/"/g, "&quot;"],
  [/'/g, "&apos;"],
];

function escaparXml(texto: string): string {
  return ESCAPES.reduce((t, [de, para]) => t.replace(de, para), texto);
}

// Nulo se sobrar um "&" que não é uma das cinco entidades: o leitor não adivinha.
function desescaparXml(texto: string): string | null {
  if (/&(?!(?:lt|gt|quot|apos|amp);)/.test(texto)) return null;
  return texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// O modo quieto pede só os erros na resposta. Medido em 19/12/2026: o R2
// ignora o pedido e lista também o que apagou.
export function corpoDeleteObjects(chaves: string[]): string {
  const objetos = chaves
    .map((c) => `<Object><Key>${escaparXml(c)}</Key></Object>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>${objetos}</Delete>`;
}

// A forma da resposta do DeleteObjects, e só ela: a declaração (opcional), a
// raiz DeleteResult (com o xmlns ou sem atributo nenhum), filhos Deleted e
// Error sem atributo, e dentro deles só folhas simples, como Key, Code e
// Message. Espaço e quebra de linha entre os elementos passam.
const DECLARACAO = /\s*(?:<\?xml[^<>]*\?>\s*)?/y;
const ABRE_RAIZ = /<DeleteResult(?: xmlns="[^"<>]*")?(\/?)>/y;
const ITEM =
  /\s*<(Deleted|Error)>((?:\s*<([A-Za-z][A-Za-z0-9]*)>[^<]*<\/\3>)*)\s*<\/\1>/y;
const FOLHA = /<([A-Za-z][A-Za-z0-9]*)>([^<]*)<\/\1>/g;
const FECHA_RAIZ = /\s*<\/DeleteResult>\s*$/y;
const FIM = /\s*$/y;

// As chaves dos Error de um DeleteResult, lidas no mesmo passo que confere a
// forma. Nulo se qualquer pedaço do corpo sair da forma acima, ou se um Error
// não trouxer exatamente uma Key legível. Não é um leitor de XML: é um leitor
// desta resposta, e o que ele não reconhece não é lido pela metade.
function chavesComErro(xml: string): string[] | null {
  let pos = 0;
  const casar = (forma: RegExp) => {
    forma.lastIndex = pos;
    const achou = forma.exec(xml);
    if (achou) pos = forma.lastIndex;
    return achou;
  };
  casar(DECLARACAO);
  const raiz = casar(ABRE_RAIZ);
  if (!raiz) return null;
  if (raiz[1]) return casar(FIM) ? [] : null;
  const chaves: string[] = [];
  for (let item = casar(ITEM); item; item = casar(ITEM)) {
    if (item[1] !== "Error") continue;
    const keys = [...item[2].matchAll(FOLHA)].filter((f) => f[1] === "Key");
    if (keys.length !== 1) return null;
    const chave = desescaparXml(keys[0][2]);
    if (chave === null) return null;
    chaves.push(chave);
  }
  return casar(FECHA_RAIZ) ? chaves : null;
}

// Do status e do corpo da resposta para as chaves que continuam no bucket.
// Na dúvida (status que não é 200, corpo fora da forma conhecida, erro numa
// chave que não estava no pedido), o lote inteiro: a tela prefere listar
// arquivo que já saiu a esconder um que ficou.
export function chavesQueSobraram(
  status: number,
  xml: string,
  lote: string[],
): string[] {
  if (status !== 200) return lote;
  const chaves = chavesComErro(xml);
  if (chaves === null) return lote;
  const pedidas = new Set(lote);
  if (chaves.some((c) => !pedidas.has(c))) return lote;
  return chaves;
}

export function tituloApagar(fotos: number, videos: number): string {
  return `Apagar ${contarMidia(fotos, videos)}?`;
}

// As chaves das que a pergunta conta como em álbum: as que a lista mostrou ou, quando ela volta, as
// que o site acabou de dizer.
export const emAlbumNaPergunta = (
  marcadas: { chave: string; emAlbum: boolean }[],
  agora: string[] | null,
): string[] =>
  marcadas.filter((m) => (agora === null ? m.emAlbum : agora.includes(m.chave))).map((m) => m.chave);

// Falso: entrou em álbum uma foto que a pergunta não contou. A tela manda as chaves, e não quantas
// eram: com uma que saiu e outra que entrou, a conta fica igual. Sem a lista, a pergunta não contou
// nenhuma.
export const contouTodas = (emAlbum: string[], contou: unknown): boolean =>
  emAlbum.every((chave) => Array.isArray(contou) && contou.includes(chave));

// A pergunta voltou: ela não tinha contado uma foto em álbum.
export const VOLTOU_A_PERGUNTA =
  "Nada foi apagado. Outra pessoa pôs foto em álbum. A janela mostra como está agora.";

export function textoConfirmacaoApagar(emAlbuns: number): string {
  const albuns =
    emAlbuns === 0
      ? ""
      : emAlbuns === 1
        ? " 1 está em álbum e sai dele."
        : ` ${emAlbuns} estão em álbuns e saem deles.`;
  return `O original e as miniaturas saem do armazenamento e do site.${albuns} Para voltar, só enviando de novo.`;
}

export function textoApagado(
  fotos: number,
  videos: number,
  sobraram: number,
): string {
  const total = fotos + videos;
  if (total === 0) {
    return "Nada foi apagado: as fotos escolhidas já não estavam na edição.";
  }
  const midia = contarMidia(fotos, videos);
  if (sobraram > 0) {
    const arquivos =
      sobraram === 1 ? "1 arquivo continua" : `${sobraram} arquivos continuam`;
    return `${midia} ${total === 1 ? "saiu" : "saíram"} do site, mas ${arquivos} no armazenamento. Mande esta lista a quem cuida do painel da Cloudflare:`;
  }
  const feminino = videos === 0;
  return `${midia} apagad${feminino ? "a" : "o"}${total === 1 ? "" : "s"}.`;
}
