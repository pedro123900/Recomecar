// O que a aba Fotos e vídeos da edição mostra: o vazio, a contagem e o resultado do
// apagar. O componente guarda o estado; quem decide é aqui, sem React.

import type { Atraso, Novidade } from "./abas-do-upload";
import { textoApagado } from "./apagar";
import { contarMidia, milhar } from "./formato";

// Uma foto que se pediu para apagar, com a chave que a grade mostrou. É pela chave que a tela
// sabe qual é qual: o banco dá à foto nova o número da última que foi apagada, e com várias
// pessoas no admin a nova pode ser de outra. A chave nunca se repete.
export interface Pedida {
  id: number;
  chave: string;
  tipo: "foto" | "video";
}

// O fim do apagar. A frase é só do apagar inteiro; erro, nada apagado e arquivo que
// ficou no armazenamento são problema, com a lista do que ficou. Sem resposta, fica a dúvida
// até o site dizer quais das pedidas ainda existem.
export type ResultadoDoApagar =
  | { tipo: "frase" | "problema"; texto: string; sobraram: string[]; login?: true; edicaoSumiu?: true }
  | { tipo: "duvida"; pedidas: Pedida[] }
  // O login tinha vencido no "Apagar", e a pessoa já entrou de novo. Não há mais o que dizer, e
  // o que ela marcou espera por ela.
  | { tipo: "entrou" }
  | null;

export interface RespostaDoApagar {
  // o login do admin venceu, e o pedido nem chegou ao site
  login?: true;
  erro?: string;
  // outra pessoa excluiu a edição
  edicaoSumiu?: true;
  texto?: string;
  apagadas?: number;
  sobraram?: string[];
  // as que estão em álbum, quando a pergunta não contou todas: nada foi apagado
  emAlbum?: string[];
}

// O que muda o resultado na tela. A leitura do acervo não está aqui de propósito: o
// próprio apagar a pede, e a frase sumiria antes de alguém ler.
export type Acontecimento =
  | { tipo: "apagou"; resposta: RespostaDoApagar | null; pedidas: Pedida[] }
  // as chaves das que ainda existem
  | { tipo: "conferiu"; restam: string[] }
  // o login venceu no apagar, e a pessoa já entrou de novo
  | { tipo: "entrou" }
  // não sobrou nenhuma selecionada
  | { tipo: "desmarcou-todas" }
  | { tipo: "marcou" | "filtrou" | "trocou-de-pagina" | "enviou" | "terminou-o-envio" };

// O "Apagar" que o login vencido barrou, antes e depois de a pessoa entrar de novo. O que ela
// marcou espera por ela, também quando a lista nova chega.
const barrouOLogin = (resultado: ResultadoDoApagar): boolean =>
  resultado?.tipo === "entrou" || (resultado?.tipo === "problema" && resultado.login === true);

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
  // só valem para o "Apagar" barrado: o aviso atrasado não leva o fim do que veio depois
  if (acontecimento.tipo === "entrou") return barrouOLogin(antes) ? acontecimento : antes;
  if (acontecimento.tipo === "desmarcou-todas") return barrouOLogin(antes) ? null : antes;
  // Enquanto houver o que tentar de novo, a frase fica: sai com a lista que a pessoa pede.
  const pediuOutraLista =
    acontecimento.tipo === "filtrou" || acontecimento.tipo === "trocou-de-pagina";
  if (barrouOLogin(antes) && acontecimento.tipo !== "apagou" && !pediuOutraLista) return antes;
  // A resposta do apagar pode chegar no meio do envio, atrás da janela. A frase já
  // fala de um acervo que mudou; a lista do que ficou no armazenamento, ninguém leu.
  if (acontecimento.tipo === "terminou-o-envio") {
    return antes?.tipo === "problema" ? antes : null;
  }
  if (acontecimento.tipo !== "apagou") return null;
  const { resposta, pedidas } = acontecimento;
  const { login, erro, edicaoSumiu, texto, apagadas = 0, sobraram = [] } = resposta ?? {};
  // Desta vez nada saiu. Da que ficou sem resposta antes, continua sem se saber.
  if (login) {
    if (emDuvida.length > 0) return antes;
    return { tipo: "problema", texto: NAO_FORAM_PELO_LOGIN, sobraram: [], login };
  }
  if (erro !== undefined) {
    return { tipo: "problema", texto: erro, sobraram, ...(edicaoSumiu && { edicaoSumiu }) };
  }
  if (texto === undefined) {
    const novas = pedidas.filter((p) => !emDuvida.some((d) => d.chave === p.chave));
    return { tipo: "duvida", pedidas: [...emDuvida, ...novas] };
  }
  // Tentaram de novo, e não havia mais nada lá: a vez que ficou sem resposta deu certo.
  if (emDuvida.length > 0 && apagadas === 0) return foramApagadas(pedidas);
  const inteiro = apagadas > 0 && sobraram.length === 0;
  return { tipo: inteiro ? "frase" : "problema", texto, sobraram };
}

// O que a pessoa marcou, sem o que o site disse que já não existe.
export function continuaMarcado(
  marcadas: ReadonlySet<string>,
  pedidas: Pedida[],
  restam: string[],
): Set<string> {
  const sairam = new Set(pedidas.map((p) => p.chave).filter((chave) => !restam.includes(chave)));
  return new Set([...marcadas].filter((chave) => !sairam.has(chave)));
}

const SOZINHA = "A lista se atualiza sozinha quando a conexão voltar.";
const NAO_FORAM =
  "O site não respondeu, e as fotos selecionadas não foram apagadas. Tente de novo.";
const ENTRE = "Entre de novo em outra aba";
const NAO_FORAM_PELO_LOGIN = `Seu login venceu, e as fotos selecionadas não foram apagadas. ${ENTRE} e depois tente aqui.`;
const DUVIDA = `O site não respondeu, e não dá para saber se as fotos foram apagadas. ${SOZINHA}`;
const TROCA =
  "O site não respondeu, e a lista continua como estava. Confira a internet e tente de novo.";
const FALTA: Record<Novidade, string> = {
  envio: `O último envio ainda não aparece aqui: o site não respondeu. ${SOZINHA}`,
  apagar: `As fotos apagadas ainda aparecem aqui: o site não respondeu. ${SOZINHA}`,
};
const SUMIU =
  "A lista não se atualiza mais: outra pessoa excluiu esta edição ou trocou o endereço dela.";
// As mesmas, quando a causa é o login: conferir a internet não adiantaria.
const LOGIN = {
  duvida: `Seu login venceu, e não dá para saber se as fotos foram apagadas. ${ENTRE}, e a lista se atualiza sozinha.`,
  troca: `Seu login venceu, e a lista continua como estava. ${ENTRE} e depois tente aqui.`,
  envio: `O último envio ainda não aparece aqui: seu login venceu. ${ENTRE}, e a lista se atualiza sozinha.`,
  apagar: `As fotos apagadas ainda aparecem aqui: seu login venceu. ${ENTRE}, e a lista se atualiza sozinha.`,
};

// A linha do problema, na faixa e no pé. É uma só: todas começam pelo mesmo fato, e duas
// não se leriam. Vale o apagar, depois a troca que a pessoa pediu, depois a lista de antes.
// `esperando`: ela já pediu de novo, e a frase da vez que falhou sai até a resposta.
// `login`: ele venceu, pela última resposta. Sem nenhuma mais nova, vale a que veio com o atraso.
export function problemaDaEdicao(
  resultado: ResultadoDoApagar,
  atraso: Atraso | null,
  esperando: boolean,
  login = atraso?.login ?? false,
): { texto: string; sobraram: string[]; acao: "login" | "retiros" | null } | null {
  if (resultado?.tipo === "problema") {
    const { texto, sobraram, edicaoSumiu } = resultado;
    return { texto, sobraram, acao: resultado.login ? "login" : edicaoSumiu ? "retiros" : null };
  }
  const linha = (texto: string) => ({
    texto,
    sobraram: [],
    acao: login ? ("login" as const) : null,
  });
  // antes da dúvida, que promete uma lista que não vem mais
  if (atraso?.sumiu) return { ...linha(SUMIU), acao: "retiros" };
  if (resultado?.tipo === "duvida") return linha(login ? LOGIN.duvida : DUVIDA);
  if (atraso?.troca && !esperando) return linha(login ? LOGIN.troca : TROCA);
  if (atraso?.falta) return linha(login ? LOGIN[atraso.falta] : FALTA[atraso.falta]);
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

// A lista nova desmarca tudo. Menos na dúvida, porque é das marcadas que a tela fala, e no
// "Apagar" que o login vencido barrou: a pessoa entra de novo e tenta outra vez.
export const guardaAsMarcas = (resultado: ResultadoDoApagar): boolean =>
  resultado?.tipo === "duvida" || barrouOLogin(resultado);
