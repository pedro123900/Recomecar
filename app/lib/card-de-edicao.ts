// O card de uma edição, na página Retiros: o nome, para onde ele leva e o que muda de uma
// edição para a outra, que vem do campo tema do banco. Funções puras.

import { AZUL, contraste } from "./coracoes";
import { chavePermitida, urlMidia } from "./midia";
import type { Retiro } from "./tipos";

export interface Tema {
  cor: string | null;
  // a chave do arquivo no R2: o card inteiro, 1080 por 1412, com o fundo transparente
  arte: string | null;
  // o meio do nome, em % da altura do card, contada do alto
  alturaDoNome: number | null;
}

// O banco só garante que o tema é um JSON (CHECK da migration 0001). O que não tem a forma
// certa vale como ausente, cada um por si: a cor vai para o style, e a arte, para o src.
export function lerTema(json: string | null): Tema {
  const lido = JSON.parse(json ?? "{}") ?? {};
  const { cor, arte, altura_do_nome: altura } = lido as Record<string, unknown>;
  return {
    cor: typeof cor === "string" && /^#[0-9a-f]{6}$/i.test(cor) ? cor : null,
    arte: typeof arte === "string" && chavePermitida(arte) ? arte : null,
    alturaDoNome:
      typeof altura === "number" && altura >= 0 && altura <= 100 ? altura : null,
  };
}

// O que a página lê de cada edição. tem_midia: se ela já tem foto ou vídeo no site.
export type EdicaoNoAr = Pick<
  Retiro,
  "serie" | "numero" | "slug" | "link_drive" | "tema"
> & { tem_midia: 0 | 1 };

// Para onde a edição leva (CLAUDE.md, "Regra das edições antigas"). O link sem http:// ou https://
// vale como ausente: o navegador o abriria como uma página do próprio site.
export function destinoDaEdicao({
  slug,
  link_drive,
  tem_midia,
}: Pick<EdicaoNoAr, "slug" | "link_drive" | "tem_midia">): { url: string; noDrive: boolean } {
  return link_drive && /^https?:\/\//i.test(link_drive) && !tem_midia
    ? { url: link_drive, noDrive: true }
    : { url: `/retiros/${slug}`, noDrive: false };
}

export interface Card {
  slug: string;
  nome: string;
  url: string;
  noDrive: boolean;
  cor: string | null;
  urlDaArte: string | null;
  alturaDoNome: number;
  // a letra enquanto a arte não está na tela; com ela, é sempre branca
  letraSemArte: "branca" | "azul";
}

const MEIO = 50;

export function cardDeEdicao(
  edicao: EdicaoNoAr,
  basePublica: string | undefined,
): Card {
  const { cor, arte, alturaDoNome } = lerTema(edicao.tema);
  return {
    slug: edicao.slug,
    nome: `${edicao.numero}º ${edicao.serie}`,
    ...destinoDaEdicao(edicao),
    cor,
    urlDaArte: arte && urlMidia(arte, basePublica),
    // a altura é a do lugar que a arte deixa para o nome: sem arte, ele vai no meio
    alturaDoNome: arte ? (alturaDoNome ?? MEIO) : MEIO,
    // sem cor, o card é o azul da página
    letraSemArte:
      cor && contraste(cor, AZUL) > contraste(cor, "#ffffff") ? "azul" : "branca",
  };
}
