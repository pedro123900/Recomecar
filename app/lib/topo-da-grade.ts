// O topo da página de fotos: o número, a frase da página sem foto e o <title>.
// Funções puras: a rota junta os dados, e o que se escreve sai daqui.

import { milhar } from "./formato";
import { nomePublicoDoDia, type DiaDoRetiro, type FiltrosGrade } from "./galeria";
import type { Turno } from "./turnos";

// O número é o título da página de fotos (decisão do Pedro e do Tuti em 23 e
// 24/12/2026): a contagem do que está na tela, com o número bem grande.
export interface NumeroDaGrade {
  numero: string;
  // ao lado do número
  palavra: string;
  // embaixo da palavra; vazio = não aparece
  resto: string;
  // de 1.000 em diante o número e a legenda são menores
  mil: boolean;
  // o font-size do número, já pronto no HTML do servidor
  tamanho: string;
  // o que o leitor de tela ouve no lugar das três partes
  frase: string;
}

// Larguras na Baloo 2, em "em", medidas uma vez na fonte do site: mudou a fonte,
// mede de novo. As do número já descontam o espaço de -0,035em entre os sinais; as
// da legenda são as da quantidade de vídeos.
const NO_NUMERO: Record<string, number> = {
  "0": 0.58, "1": 0.36, "2": 0.49, "3": 0.49, "4": 0.57,
  "5": 0.49, "6": 0.53, "7": 0.45, "8": 0.53, "9": 0.53, ".": 0.21,
};
const NA_LEGENDA: Record<string, number> = {
  "0": 0.59, "1": 0.37, "2": 0.52, "3": 0.51, "4": 0.57,
  "5": 0.54, "6": 0.56, "7": 0.47, "8": 0.57, "9": 0.56, ".": 0.17,
};
const LARGURA = { foto: 1.97, fotos: 2.46, vídeo: 2.51, vídeos: 2.99 };
// a linha de baixo sem o número: "e", a palavra e os dois espaços
const LARGURA_DO_RESTO = { vídeo: 3.34, vídeos: 3.79 };

const soma = (texto: string, larguras: Record<string, number>) =>
  [...texto].reduce((total, sinal) => total + larguras[sinal], 0);

// a página do retiro escreve o número dela com a mesma letra
export const larguraDoNumero = (numero: string) => soma(numero, NO_NUMERO);

export function numeroDaGrade(fotos: number, videos: number): NumeroDaGrade {
  // filtro só com vídeo: o número conta os vídeos
  const soVideo = fotos === 0 && videos > 0;
  const quantos = soVideo ? videos : fotos;
  const numero = milhar(quantos);
  const deVideo = (n: number) => (n === 1 ? "vídeo" : "vídeos");
  const palavra = soVideo ? deVideo(quantos) : quantos === 1 ? "foto" : "fotos";
  const temResto = !soVideo && videos > 0;
  const mil = quantos >= 1000;
  // O número só encolhe quando o bloco não cabe entre as margens, e só ele. Os 60px
  // são as duas margens de 24 e os 12 entre o número e a legenda, que conta pela
  // linha mais comprida dela.
  const doResto = temResto
    ? LARGURA_DO_RESTO[deVideo(videos)] + soma(milhar(videos), NA_LEGENDA)
    : 0;
  const legenda = Math.max(LARGURA[palavra], doResto) * (mil ? 24 : 27);
  const algarismos = soma(numero, NO_NUMERO).toFixed(2);
  const resto = temResto ? `e ${milhar(videos)} ${deVideo(videos)}` : "";
  return {
    numero,
    palavra,
    resto,
    mil,
    tamanho: `min(${mil ? 88 : 122}px, (100vw - ${(60 + legenda).toFixed(1)}px) / ${algarismos})`,
    frase: [numero, palavra, resto].filter(Boolean).join(" "),
  };
}

// A página sem foto: a frase, e se ela leva o botão "Ver todas as fotos".
export function semFoto(
  filtros: FiltrosGrade,
  dias: DiaDoRetiro[],
): { frase: string; verTodas: boolean } {
  const { dia: ordinal, ...resto } = filtros;
  const dia = dias.find((d) => d.ordinal === ordinal);
  const soODia = dia !== undefined && Object.keys(resto).length === 0;
  return {
    frase: soODia ? `${nomePublicoDoDia(dia)} ainda não tem fotos.` : "Nenhuma foto aqui.",
    // sem filtro nenhum, tudo está em álbum exclusivo: não há filtro a tirar
    verTodas: Object.keys(filtros).length > 0,
  };
}

interface DadosDoTitulo {
  filtros: FiltrosGrade;
  dias: DiaDoRetiro[];
  // só o que tem foto pública: o que não está nas listas não existe para a grade
  momentos: { id: number; nome: string }[];
  eventos: { id: number; nome: string }[];
  albuns: { id: number; nome: string }[];
}

// O <title> diz o filtro, que o h1 não diz: é o nome da aba do navegador e do link
// compartilhado.
export function tituloDaPagina(dados: DadosDoTitulo, retiro: string): string {
  return [nomeDoFiltro(dados), retiro, "Grupo Recomeçar"].join(" | ");
}

const TURNO_POR_EXTENSO: Record<Turno, string> = {
  manha: "de manhã",
  tarde: "à tarde",
  noite: "à noite",
};

function nomeDoFiltro({
  filtros,
  dias,
  momentos,
  eventos,
  albuns,
}: DadosDoTitulo): string {
  const nomeEm = (lista: { id: number; nome: string }[], id: number) =>
    lista.find((x) => x.id === id)?.nome ?? "Fotos";
  if (filtros.album) return nomeEm(albuns, filtros.album);
  if (filtros.evento) return nomeEm(eventos, filtros.evento);
  if (filtros.momento === "geral") return "Geral";
  if (filtros.momento) return nomeEm(momentos, filtros.momento);
  const dia = dias.find((d) => d.ordinal === filtros.dia);
  if (!dia) return "Todas as fotos";
  const nome = nomePublicoDoDia(dia);
  return filtros.turno ? `${nome} ${TURNO_POR_EXTENSO[filtros.turno]}` : nome;
}
