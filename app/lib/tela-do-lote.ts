// O que a aba Enviar mostra em cada momento. O componente guarda o estado; o que ele
// quer dizer na tela se decide aqui, sem React.

import { horaDe } from "./corrente";
import type { EscolhaLugar } from "./envio.client";
import type { MetadadosExif } from "./exif";
import { formatarDuracaoDeVideo } from "./formato";
import type { DiaDoRetiro } from "./galeria";
import { conferirEscolha, resolverLugar } from "./lugar";
import { momentosNaHora, type EventoDia, type JanelaMomento } from "./motor";
import { ajusteDaFoto, type AjusteDoBanco } from "./relogio";
import { ehHeic } from "./tipo-arquivo";
import {
  destinoGravado,
  formatarTamanho,
  horaForaDoLimite,
  horasDoRegistro,
  recusaDoLimiteNoEnvio,
  rotuloDoEnviar,
  textoDataDoCartao,
  textoLugarNoCartao,
  type ArquivoDoLote,
} from "./upload";

// ---------------------------------------------------------------------------
// Cada arquivo do lote

export interface ArquivoDaTela {
  id: number;
  ehVideo: boolean;
  exif: MetadadosExif;
  // recusado na leitura (tipo ou tamanho): não tem cartão e não vai no envio
  recusa: string | null;
  // lugar escolhido à mão; nulo = segue o motor
  escolha: EscolhaLugar | null;
  // o que deu errado na última tentativa de envio
  falha: string | null;
}

export interface Cronograma {
  dias: DiaDoRetiro[];
  momentos: (JanelaMomento & { nome: string; dia: string })[];
  eventos: (EventoDia & { nome: string })[];
  ajustes: AjusteDoBanco[];
}

// Tudo o que depende do lugar de um arquivo, decidido uma vez só: o cartão, o
// resumo, a lista das que não entram e o botão leem daqui.
export interface NoLote {
  lugar: string;
  aMao: boolean;
  // a data lida do arquivo e, com a câmera ajustada, a corrigida junto
  data: string;
  // o motivo da foto barrada pelo limite da data de captura
  limite: string | null;
  conta: ArquivoDoLote;
}

// O lugar antes do envio: a escolha à mão, se o modo está ligado, ou a prévia do
// motor, pelas mesmas funções que o servidor usa (ajuste da câmera primeiro, motor
// depois). Escolha que não vale mais, como a de um momento que saiu do cronograma,
// conta como nenhuma.
function lerLugar(
  arquivo: ArquivoDaTela,
  manual: boolean,
  { dias, momentos, eventos, ajustes }: Cronograma,
): NoLote {
  const { exif } = arquivo;
  const tipo = arquivo.ehVideo ? "video" : "foto";
  const conferida = manual ? conferirEscolha(arquivo.escolha, momentos, dias) : null;
  const escolhido = conferida?.ok ? conferida.lugar : null;
  const minutos = ajusteDaFoto(ajustes, exif.marca, exif.modelo, exif.serial);
  const { corrigida } = horasDoRegistro(exif.capturadaEm, minutos);
  const gravado = resolverLugar(escolhido, corrigida, momentos, eventos);
  const destino = destinoGravado(gravado, tipo, corrigida, momentos, eventos, dias);
  const naHora = momentosNaHora(corrigida, momentos).length;
  // A foto cuja hora corrigida não cabe na data de captura fica no lote, barrada, só
  // enquanto não tiver lugar escolhido à mão (decisão do Pedro, 20/12/2026).
  const limite = arquivo.recusa
    ? null
    : recusaDoLimiteNoEnvio(tipo, exif, ajustes, escolhido !== null);
  return {
    lugar: textoLugarNoCartao(destino),
    aMao: escolhido !== null,
    data: textoDataDoCartao(exif.capturadaEm, minutos),
    limite,
    conta: {
      tipo,
      semData: exif.capturadaEm === null,
      recusado: arquivo.recusa !== null,
      marcado: escolhido !== null,
      foraDoLimite: horaForaDoLimite(exif.capturadaEm, minutos) !== null,
      barrado: limite !== null,
      dividida:
        naHora > 1
          ? { momentos: naHora, destino: "nome" in destino ? destino.nome : "Geral" }
          : null,
    },
  };
}

export function lerLugares(
  itens: ArquivoDaTela[],
  manual: boolean,
  cronograma: Cronograma,
): Record<number, NoLote> {
  return Object.fromEntries(
    itens.map((i) => [i.id, lerLugar(i, manual, cronograma)]),
  );
}

// ---------------------------------------------------------------------------
// Os cartões

export type Mostrar = "todos" | "sem-lugar" | "sem-data" | "videos";

// Todo arquivo que não foi recusado tem cartão. O que o "Mostrar" tira da vista
// continua na lista, escondido: tirado dela, perderia a prévia que já estava pronta.
// O filtro só vale no modo à mão, e "sem lugar escolhido" lê a escolha que vale: a de
// um momento que saiu do cronograma conta como nenhuma.
export function cartoesDoLote<T extends ArquivoDaTela>(
  itens: T[],
  lugares: Record<number, Pick<NoLote, "aMao">>,
  manual: boolean,
  mostrar: Mostrar,
): { arquivo: T; aVista: boolean }[] {
  const passa = (i: T): boolean => {
    if (!manual) return true;
    if (mostrar === "sem-lugar") return !lugares[i.id].aMao;
    if (mostrar === "sem-data") return !i.ehVideo && i.exif.capturadaEm === null;
    if (mostrar === "videos") return i.ehVideo;
    return true;
  };
  return itens
    .filter((i) => i.recusa === null)
    .map((arquivo) => ({ arquivo, aVista: passa(arquivo) }));
}

export interface LinhasDoCartao {
  detalhe: string | null;
  lugar: string | null;
  aMao: boolean;
  motivo: string | null;
}

// As linhas embaixo do nome. "Sem data" não se repete: quando o lugar já diz "Sem
// data: Geral", a linha da data sai. A foto barrada não vai para Geral, e o motivo
// entra no lugar dessa linha. Um motivo só por cartão: o da barrada vence, porque é
// o que impede o próximo envio.
export function linhasDoCartao(
  arquivo: ArquivoDaTela,
  noLote: NoLote,
  medidas: { tamanho: number; duracao: number | null },
): LinhasDoCartao {
  const { lugar, aMao, data, limite, conta } = noLote;
  const doVideo = () =>
    [
      "Vídeo",
      formatarTamanho(medidas.tamanho),
      medidas.duracao === null ? null : formatarDuracaoDeVideo(medidas.duracao),
    ]
      .filter(Boolean)
      .join(" · ");
  return {
    detalhe: arquivo.ehVideo ? doVideo() : conta.semData && !aMao ? null : data,
    lugar: limite === null ? lugar : null,
    aMao,
    motivo: limite ?? arquivo.falha,
  };
}

// A prévia feita no navegador, com o que ela diz enquanto não chega.
export function previaDoCartao(previa: {
  pronta: boolean;
  falhou: boolean;
  ehVideo: boolean;
  mime: string;
}): { chegada: "esperando" | "pronta" | "falhou"; texto: string | null } {
  if (previa.pronta) return { chegada: "pronta", texto: null };
  if (previa.falhou) return { chegada: "falhou", texto: "Sem prévia" };
  return {
    chegada: "esperando",
    texto: previa.ehVideo ? "Vídeo" : ehHeic(previa.mime) ? "HEIC" : null,
  };
}

// Um toque marca ou desmarca. Com Shift, marca do último clicado até este, na ordem
// da tela. `ids` são só os que estão à vista.
export function marcarNoLote(
  selecao: ReadonlySet<number>,
  ids: number[],
  ultimoClicado: number | null,
  id: number,
  comShift: boolean,
): Set<number> {
  const nova = new Set(selecao);
  const de = ultimoClicado === null ? -1 : ids.indexOf(ultimoClicado);
  const ate = ids.indexOf(id);
  if (comShift && de >= 0 && ate >= 0) {
    for (let i = Math.min(de, ate); i <= Math.max(de, ate); i++) nova.add(ids[i]);
  } else if (!nova.delete(id)) {
    nova.add(id);
  }
  return nova;
}

// O que está marcado, o filtro do "Mostrar" e o último clicado, de onde parte o
// intervalo do Shift.
export interface Marcacao {
  marcados: ReadonlySet<number>;
  mostrar: Mostrar;
  ultimoClicado: number | null;
}

export const SEM_MARCACAO: Marcacao = {
  marcados: new Set(),
  mostrar: "todos",
  ultimoClicado: null,
};

export type AcaoDaMarcacao =
  // `ids`: os que estão à vista, na ordem da tela
  | { tipo: "tocou"; id: number; comShift: boolean; ids: number[] }
  | { tipo: "marcou-todos"; ids: number[] }
  | { tipo: "limpou" | "colocou" | "leu" | "terminou-o-envio" }
  | { tipo: "mostrou"; mostrar: Mostrar }
  | { tipo: "tirou"; id: number };

export function mudarMarcacao(antes: Marcacao, acao: AcaoDaMarcacao): Marcacao {
  switch (acao.tipo) {
    case "tocou":
      return {
        ...antes,
        marcados: marcarNoLote(
          antes.marcados,
          acao.ids,
          antes.ultimoClicado,
          acao.id,
          acao.comShift,
        ),
        ultimoClicado: acao.id,
      };
    case "marcou-todos":
      return { ...antes, marcados: new Set(acao.ids) };
    case "limpou":
    case "colocou":
      return { ...antes, marcados: new Set() };
    // o que entra aparece, e o que já estava marcado continua
    case "leu":
      return { ...antes, mostrar: "todos" };
    // a seleção vale para o que está à vista
    case "mostrou":
      return { ...SEM_MARCACAO, mostrar: acao.mostrar };
    // o que sobrou aparece inteiro: um filtro de antes do envio esconderia o cartão
    // do arquivo que falhou, com o motivo
    case "terminou-o-envio":
      return SEM_MARCACAO;
    case "tirou": {
      const marcados = new Set(antes.marcados);
      marcados.delete(acao.id);
      const { ultimoClicado } = antes;
      return {
        ...antes,
        marcados,
        ultimoClicado: ultimoClicado === acao.id ? null : ultimoClicado,
      };
    }
  }
}

// Para onde vai o foco de quem tirou um arquivo pelo teclado: o cartão seguinte, ou o
// anterior se era o último. Nulo = não sobrou nenhum à vista.
export function vizinhoDoTirado(ids: number[], id: number): number | null {
  const i = ids.indexOf(id);
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

// O clique no X, pelo `detail` do evento. O segundo de um clique duplo cai no X do
// cartão que subiu para o lugar, e tiraria um arquivo que a pessoa não viu. O que vem
// do teclado chega com zero.
export function cliqueNoX(detail: number): { vale: boolean; peloTeclado: boolean } {
  return { vale: detail <= 1, peloTeclado: detail === 0 };
}

// O que o Enviar diz, pela lista do que vai no envio. É "de novo" só quando tudo nela
// já falhou: com um arquivo que nunca foi enviado no meio, ele diz quantos vão.
export function rotuloPelaLista(aEnviar: Pick<ArquivoDaTela, "falha">[]): string {
  return rotuloDoEnviar(aEnviar.length, aEnviar.every((a) => a.falha !== null));
}

// ---------------------------------------------------------------------------
// A coluna e o pé

export type Fase = "parado" | "lendo" | "enviando";

export interface ColunaDoLote {
  // o único botão azul cheio: o Enviar e, enquanto ele não existe, Escolher arquivos
  cheio: "escolher" | "enviar";
  // desligado, ele desliga o Enviar junto
  podeEscolher: boolean;
  explicacao: boolean;
  frase: "leitura" | "resumo" | "fim" | null;
  // os problemas e os avisos
  problemas: boolean;
  // com eles, "Organizar manualmente" e o Enviar
  cartoes: boolean;
}

export function colunaDoLote(tela: {
  fase: Fase;
  // arquivos no lote, com os recusados e sem eles
  escolhidos: number;
  cartoes: number;
  // a frase do último envio, até a pessoa escolher mais arquivos
  fim: string | null;
  janelaAberta: boolean;
}): ColunaDoLote {
  const lendo = tela.fase === "lendo";
  // durante o envio, atrás da janela fica a tela sem lote
  const enviando = tela.fase === "enviando";
  const temLote = !enviando && tela.escolhidos > 0;
  const temCartoes = !enviando && tela.cartoes > 0;

  let frase: ColunaDoLote["frase"] = null;
  if (lendo) frase = "leitura";
  // a frase do fim é o título da janela enquanto ela está aberta
  else if (tela.janelaAberta) frase = null;
  else if (tela.fim !== null) frase = "fim";
  else if (temLote) frase = "resumo";

  return {
    cheio: temCartoes ? "enviar" : "escolher",
    podeEscolher: tela.fase === "parado",
    explicacao: !temLote,
    frase,
    problemas: temLote && !lendo,
    cartoes: temCartoes,
  };
}

// O pé no celular: com algo marcado no modo à mão, os botões do lugar entram no
// lugar do Enviar.
export function barraDoLote(
  temCartoes: boolean,
  manual: boolean,
  marcados: number,
): "enviar" | "lugar" | null {
  if (!temCartoes) return null;
  return manual && marcados > 0 ? "lugar" : "enviar";
}

// A opção do seletor de lugar. O dia vai no texto, e não só no grupo: o campo fechado
// mostra só a opção, e o mesmo nome pode estar em dois dias.
export function opcaoDeLugar(
  dia: string,
  momento: { inicio: string; nome: string } | null,
): string {
  return momento
    ? `${dia}, ${horaDe(momento.inicio)} ${momento.nome}`
    : `${dia}, sem momento`;
}
