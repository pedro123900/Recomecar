// O que a aba Fotos e vídeos da edição mostra: o vazio, a contagem e o resultado do
// apagar. O componente guarda o estado; quem decide é aqui, sem React.

import type { Atraso, Novidade } from "./abas-do-upload";
import { textoApagado } from "./apagar";
import { contarMidia, milhar } from "./formato";

// Uma foto que se pediu para apagar, com a chave que a grade mostrou.
export interface Pedida {
  id: number;
  chave: string;
  tipo: "foto" | "video";
}

// O fim do apagar. A frase é só do apagar inteiro; erro, nada apagado e arquivo que
// ficou no armazenamento são problema, com a lista do que ficou. Sem resposta, fica a dúvida
// até o site dizer quais das pedidas ainda existem.
export type ResultadoDoApagar =
  | { tipo: "frase" | "problema"; texto: string; sobraram: string[] }
  | { tipo: "duvida"; pedidas: Pedida[] }
  | null;

export interface RespostaDoApagar {
  erro?: string;
  texto?: string;
  apagadas?: number;
  sobraram?: string[];
}

// O que muda o resultado na tela. A leitura do acervo não está aqui de propósito: o
// próprio apagar a pede, e a frase sumiria antes de alguém ler.
export type Acontecimento =
  | { tipo: "apagou"; resposta: RespostaDoApagar | null; pedidas: Pedida[] }
  | { tipo: "conferiu"; restam: number[] }
  | { tipo: "marcou" | "filtrou" | "trocou-de-pagina" | "enviou" | "terminou-o-envio" };

function foramApagadas(pedidas: Pedida[]): ResultadoDoApagar {
  const videos = pedidas.filter((p) => p.tipo === "video").length;
  const texto = textoApagado(pedidas.length - videos, videos, 0);
  return { tipo: "frase", texto, sobraram: [] };
}

export function resultadoDoApagar(
  antes: ResultadoDoApagar,
  acontecimento: Acontecimento,
): ResultadoDoApagar {
  const emDuvida = antes?.tipo === "duvida" ? antes.pedidas : [];
  if (acontecimento.tipo === "conferiu") {
    if (emDuvida.length === 0) return antes;
    if (acontecimento.restam.length === 0) return foramApagadas(emDuvida);
    return { tipo: "problema", texto: NAO_FORAM, sobraram: [] };
  }
  if (acontecimento.tipo !== "apagou" && emDuvida.length > 0) return antes;
  // A resposta do apagar pode chegar no meio do envio, atrás da janela. A frase já
  // fala de um acervo que mudou; a lista do que ficou no armazenamento, ninguém leu.
  if (acontecimento.tipo === "terminou-o-envio") {
    return antes?.tipo === "problema" ? antes : null;
  }
  if (acontecimento.tipo !== "apagou") return null;
  const { resposta, pedidas } = acontecimento;
  const { erro, texto, apagadas = 0, sobraram = [] } = resposta ?? {};
  if (erro !== undefined) return { tipo: "problema", texto: erro, sobraram };
  if (texto === undefined) {
    const novas = pedidas.filter((p) => !emDuvida.some((d) => d.id === p.id));
    return { tipo: "duvida", pedidas: [...emDuvida, ...novas] };
  }
  // Tentaram de novo, e não havia mais nada lá: a vez que ficou sem resposta deu certo.
  if (emDuvida.length > 0 && apagadas === 0) return foramApagadas(pedidas);
  const inteiro = apagadas > 0 && sobraram.length === 0;
  return { tipo: inteiro ? "frase" : "problema", texto, sobraram };
}

// O que continua marcado quando chega outra lista: nada ou, na dúvida do apagar, o que a
// pessoa marcou. O banco reaproveita o número da última foto apagada: o que agora é de outra
// foto sai, porque essa ninguém marcou.
export function marcadasNaListaNova(
  marcadas: ReadonlySet<number>,
  resultado: ResultadoDoApagar,
  itens: Pedida[],
): Set<number> {
  if (resultado?.tipo !== "duvida") return new Set();
  const deOutra = itens.filter((i) =>
    resultado.pedidas.some((p) => p.id === i.id && p.chave !== i.chave),
  );
  return new Set([...marcadas].filter((id) => !deOutra.some((i) => i.id === id)));
}

// O que a pessoa marcou, sem o que o site disse que já não existe.
export function continuaMarcado(
  marcadas: ReadonlySet<number>,
  pedidas: Pedida[],
  restam: number[],
): Set<number> {
  const sairam = new Set(pedidas.map((p) => p.id).filter((id) => !restam.includes(id)));
  return new Set([...marcadas].filter((id) => !sairam.has(id)));
}

const SOZINHA = "A lista se atualiza sozinha quando a conexão voltar.";
const NAO_FORAM =
  "O site não respondeu, e as fotos selecionadas não foram apagadas. Tente de novo.";
const DUVIDA = `O site não respondeu, e não dá para saber se as fotos foram apagadas. ${SOZINHA}`;
const TROCA =
  "O site não respondeu, e a lista continua como estava. Confira a internet e tente de novo.";
const FALTA: Record<Novidade, string> = {
  envio: `O último envio ainda não aparece aqui: o site não respondeu. ${SOZINHA}`,
  apagar: `As fotos apagadas ainda aparecem aqui: o site não respondeu. ${SOZINHA}`,
};

// A linha do problema, na faixa e no pé. É uma só: todas começam pelo mesmo fato, e duas
// não se leriam. Vale o apagar, depois a troca que a pessoa pediu, depois a lista de antes.
// `esperando`: ela já pediu de novo, e a frase da vez que falhou sai até a resposta.
export function problemaDaEdicao(
  resultado: ResultadoDoApagar,
  atraso: Atraso | null,
  esperando: boolean,
): { texto: string; sobraram: string[] } | null {
  if (resultado?.tipo === "problema") {
    const { texto, sobraram } = resultado;
    return { texto, sobraram };
  }
  if (resultado?.tipo === "duvida") return { texto: DUVIDA, sobraram: [] };
  if (atraso?.troca && !esperando) return { texto: TROCA, sobraram: [] };
  if (atraso?.falta) return { texto: FALTA[atraso.falta], sobraram: [] };
  return null;
}

export function fraseDaFaixa(
  fotos: number,
  videos: number,
  resultado: ResultadoDoApagar,
): string {
  if (fotos + videos > 0) return `${contarMidia(fotos, videos)} na seleção`;
  return resultado?.tipo === "frase" ? resultado.texto : "";
}

// O pé no celular: sem nada marcado e sem nada para contar, ele não existe. Com a grade
// vazia também não: o que há para contar vai para cima da frase de vazio.
export function barraDaEdicao(
  temGrade: boolean,
  marcadas: number,
  temOQueContar: boolean,
): "botoes" | "resultado" | null {
  if (!temGrade) return null;
  if (marcadas > 0) return "botoes";
  return temOQueContar ? "resultado" : null;
}

// `faltaAlgo`: a edição já tem o que a lista ainda não mostra, e dizer que ela está vazia
// seria falso.
export function telaDaEdicao(
  naEdicao: number,
  quantas: number,
  temFiltro: boolean,
  faltaAlgo: boolean,
): { filtros: boolean; noFiltro: string | null; grade: boolean; vazio: string | null } {
  if (naEdicao === 0) {
    return {
      filtros: false,
      noFiltro: null,
      grade: false,
      vazio: faltaAlgo ? null : "Esta edição ainda não tem foto nem vídeo.",
    };
  }
  return {
    filtros: true,
    noFiltro: temFiltro && quantas > 0 ? `${milhar(quantas)} neste filtro` : null,
    grade: quantas > 0,
    vazio: quantas === 0 ? "Nenhuma foto neste filtro." : null,
  };
}
