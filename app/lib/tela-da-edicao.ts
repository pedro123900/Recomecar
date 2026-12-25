// O que a aba Fotos e vídeos da edição mostra: o vazio, a contagem e o resultado do
// apagar. O componente guarda o estado; quem decide é aqui, sem React.

import { contarMidia, milhar } from "./formato";

// O fim do apagar. A frase é só do apagar inteiro; erro, nada apagado e arquivo que
// ficou no armazenamento são problema, com a lista do que ficou.
export type ResultadoDoApagar = {
  tipo: "frase" | "problema";
  texto: string;
  sobraram: string[];
} | null;

export interface RespostaDoApagar {
  erro?: string;
  texto?: string;
  apagadas?: number;
  sobraram?: string[];
}

export const SEM_RESPOSTA =
  "O site não respondeu, e não dá para saber se as fotos foram apagadas. Recarregue a página e confira a grade.";

// O que muda o resultado na tela. A leitura do acervo não está aqui de propósito: o
// próprio apagar a pede, e a frase sumiria antes de alguém ler.
export type Acontecimento =
  | { tipo: "apagou"; resposta: RespostaDoApagar | null }
  | { tipo: "marcou" | "filtrou" | "trocou-de-pagina" | "enviou" | "terminou-o-envio" };

export function resultadoDoApagar(
  antes: ResultadoDoApagar,
  acontecimento: Acontecimento,
): ResultadoDoApagar {
  // A resposta do apagar pode chegar no meio do envio, atrás da janela. A frase já
  // fala de um acervo que mudou; a lista do que ficou no armazenamento, ninguém leu.
  if (acontecimento.tipo === "terminou-o-envio") {
    return antes?.tipo === "problema" ? antes : null;
  }
  if (acontecimento.tipo !== "apagou") return null;
  const { erro, texto, apagadas = 0, sobraram = [] } = acontecimento.resposta ?? {};
  const inteiro =
    erro === undefined && texto !== undefined && apagadas > 0 && sobraram.length === 0;
  return {
    tipo: inteiro ? "frase" : "problema",
    texto: erro ?? texto ?? SEM_RESPOSTA,
    sobraram,
  };
}

export function fraseDaFaixa(
  fotos: number,
  videos: number,
  resultado: ResultadoDoApagar,
): string {
  if (fotos + videos > 0) return `${contarMidia(fotos, videos)} na seleção`;
  return resultado?.tipo === "frase" ? resultado.texto : "";
}

// O pé no celular: sem nada marcado e sem resultado para contar, ele não existe. Com a
// grade vazia também não: o resultado vai para cima da frase de vazio.
export function barraDaEdicao(
  temGrade: boolean,
  marcadas: number,
  resultado: ResultadoDoApagar,
): "botoes" | "resultado" | null {
  if (!temGrade) return null;
  if (marcadas > 0) return "botoes";
  return resultado ? "resultado" : null;
}

export function telaDaEdicao(
  naEdicao: number,
  quantas: number,
  temFiltro: boolean,
): { filtros: boolean; noFiltro: string | null; vazio: string | null } {
  if (naEdicao === 0) {
    return {
      filtros: false,
      noFiltro: null,
      vazio: "Esta edição ainda não tem foto nem vídeo.",
    };
  }
  return {
    filtros: true,
    noFiltro: temFiltro && quantas > 0 ? `${milhar(quantas)} neste filtro` : null,
    vazio: quantas === 0 ? "Nenhuma foto neste filtro." : null,
  };
}
