// A linha do tempo de um retiro (decisões do Pedro de 30/12/2026): os dias um embaixo do outro,
// cada um com os turnos dele e, em cada turno, os momentos com foto, na ordem da hora. Funções
// puras: a rota lê o banco, e o que vai aonde sai daqui.

import { filaDe, presoA } from "./ao-mesmo-tempo";
import { ordenarDoDia } from "./corrente";
import {
  FOTOS_POR_PAGINA,
  dataDoDia,
  nomePublicoDoDia,
  razaoNaGrade,
  type DiaDoRetiro,
  type ItemGaleria,
  type OrdinalDia,
} from "./galeria";
import { agruparPorTurno, type Turno } from "./turnos";

// quantas fotos de cada momento aparecem, sempre as mesmas (amostraEstavel)
export const AMOSTRA = 3;

export interface MomentoLido {
  id: number;
  nome: string;
  dia: string;
  inicio: string;
  fim: string;
  musica: string | null;
  ao_mesmo_tempo: 0 | 1;
  // quantas fotos e vídeos ele tem, e os que aparecem aqui
  total: number;
  fotos: ItemGaleria[];
  // a página da grade do momento, só das que estão depois da primeira (paginasNaGrade)
  paginas: Record<number, string>;
}

export interface MomentoDaLinha {
  id: number;
  nome: string;
  musica: string | null;
  total: number;
  fotos: ItemGaleria[];
  paginas: Record<number, string>;
  // o que tem mais fotos no turno aparece maior
  maior: boolean;
  arranjo: Arranjo;
}

export interface TurnoDaLinha {
  turno: Turno;
  // nulo quando o dia tem um turno só: aí o nome dele não aparece
  nome: string | null;
  // cada bloco é um momento ou, lado a lado, os que acontecem ao mesmo tempo
  blocos: MomentoDaLinha[][];
}

export interface DiaDaLinha {
  ordinal: OrdinalDia;
  nome: string;
  data: string;
  turnos: TurnoDaLinha[];
}

interface Bloco {
  inicio: string;
  total: number;
  momentos: MomentoLido[];
}

// Só os dias do retiro: o momento de um dia que saiu das datas não aparece aqui, e as fotos dele
// continuam na página de fotos.
export function montarLinhaDoTempo(dias: DiaDoRetiro[], momentos: MomentoLido[]): DiaDaLinha[] {
  return dias.flatMap((dia) => {
    const blocos = blocosDoDia(ordenarDoDia(momentos, dia.data));
    if (blocos.length === 0) return [];
    const turnos = agruparPorTurno(dia.ordinal, dia.data, blocos);
    return {
      ordinal: dia.ordinal,
      nome: nomePublicoDoDia(dia),
      data: comMaiuscula(dataDoDia(dia)),
      turnos: turnos.map(({ turno, rotulo, momentos: doTurno }) => {
        const maior = oComMaisFotos(doTurno);
        return {
          turno,
          nome: turnos.length > 1 ? rotulo : null,
          blocos: doTurno.map((bloco) => {
            const medida = bloco === maior ? TELA : bloco.momentos.length > 1 ? COLUNA : null;
            const posicao = blocos.indexOf(bloco);
            return bloco.momentos.map(({ id, nome, musica, total, fotos, paginas }) => {
              const arranjo = arranjar(fotos, medida, posicao);
              return { id, nome, musica, total, fotos, paginas, maior: bloco === maior, arranjo };
            });
          }),
        };
      }),
    };
  });
}

// Os momentos com foto de um dia, em ordem: cada um sozinho, ou o da fila com quem está do lado
// dele. Quem está do lado aparece sozinho quando não começa durante nenhum da fila, ou quando
// esse não tem foto.
function blocosDoDia(doDia: MomentoLido[]): Bloco[] {
  const fila = filaDe(doDia);
  const comFoto = doDia.filter((m) => m.fotos.length > 0);
  const daFila = (m: MomentoLido) => {
    if (m.ao_mesmo_tempo === 0) return undefined;
    const preso = presoA(m, fila);
    const durante = preso !== undefined && preso.inicio <= m.inicio && m.inicio < preso.fim;
    return durante && preso.fotos.length > 0 ? preso : undefined;
  };
  return comFoto
    .filter((m) => daFila(m) === undefined)
    .map((m) => {
      const juntos = [m, ...comFoto.filter((x) => daFila(x) === m)];
      return { inicio: m.inicio, total: m.total, momentos: juntos };
    });
}

// Entre os momentos que estão sozinhos; no empate, o primeiro. Com menos de três fotos não há
// o que aumentar.
function oComMaisFotos(blocos: Bloco[]): Bloco | undefined {
  const sozinhos = blocos.filter((b) => b.momentos.length === 1);
  const mais = Math.max(0, ...sozinhos.map((b) => b.total));
  const bloco = sozinhos.find((b) => b.total === mais);
  return bloco && bloco.momentos[0].fotos.length === AMOSTRA ? bloco : undefined;
}

// A foto aberta só acha as vizinhas na página da grade em que está: depois da primeira, ela vai
// no endereço. `ids` são todos os do momento, na ordem da grade, e o vídeo conta como a foto.
export function paginasNaGrade(ids: number[], fotos: { id: number }[]): Record<number, string> {
  const paginas: Record<number, string> = {};
  for (const { id } of fotos) {
    const pagina = Math.floor(ids.indexOf(id) / FOTOS_POR_PAGINA) + 1;
    if (pagina > 1) paginas[id] = String(pagina);
  }
  return paginas;
}

// ---------------------------------------------------------------------------
// As fotos de um momento no celular. No computador é sempre uma fileira, e o CSS cuida disso.

export type Forma =
  // uma ou duas, na altura delas
  | "poucas"
  // as três na mesma altura, de ponta a ponta
  | "fileira"
  // uma grande de um lado, e duas menores uma em cima da outra
  | "esquerda"
  | "direita"
  // uma grande em cima, e duas embaixo
  | "cima";

export interface Arranjo {
  forma: Forma;
  // a largura da coluna das duas menores, quando a grande está de lado
  menores?: string;
}

// A largura em que a conta é feita e a altura que se quer: a tela do celular, para o momento
// com mais fotos do turno, e uma das duas colunas, para os que acontecem ao mesmo tempo.
export interface Medida {
  largura: number;
  altura: number;
}
export const TELA: Medida = { largura: 390, altura: 205 };
export const COLUNA: Medida = { largura: 189, altura: 190 };
const ENTRE = 4;

// Das quatro formas de mostrar três fotos, a que dá a altura mais perto da pedida; sem medida,
// a fileira. Com a grande de lado, a coluna das menores tem a largura exata para as duas, com
// os 4px entre elas, somarem a altura da grande.
export function arranjar(
  fotos: { largura: number; altura: number }[],
  medida: Medida | null,
  posicao: number,
): Arranjo {
  if (fotos.length < AMOSTRA) return { forma: "poucas" };
  if (medida === null) return { forma: "fileira" };
  const { largura, altura } = medida;
  const [a, b, c] = fotos.map((f) => razaoNaGrade(f.largura, f.altura));
  const deLado = (grande: number, x: number, y: number) => {
    const k = grande * (1 / x + 1 / y);
    return (largura * k) / (1 + k) / grande;
  };
  const alturas: [Forma, number][] = [
    ["fileira", (largura - 2 * ENTRE) / (a + b + c)],
    ["esquerda", deLado(a, b, c)],
    ["direita", deLado(c, a, b)],
    ["cima", largura / a + (largura - ENTRE) / (b + c)],
  ];
  const longe = ([, daForma]: [Forma, number]) => Math.abs(daForma - altura);
  let [forma] = alturas.reduce((perto, outra) => (longe(outra) < longe(perto) ? outra : perto));
  if (forma === "fileira" || forma === "cima") return { forma };
  // com a primeira e a terceira quase iguais, tanto faz o lado: ele alterna ao longo do dia
  if (Math.abs(a - c) < 0.4) forma = posicao % 2 === 0 ? "esquerda" : "direita";
  const grande = forma === "esquerda" ? a : c;
  const soma = 1 / a + 1 / b + 1 / c;
  const parte = (1 / (grande * soma)).toFixed(5);
  return { forma, menores: `calc((100% - ${ENTRE}px) * ${parte} - ${(ENTRE / soma).toFixed(3)}px)` };
}

// ---------------------------------------------------------------------------
// As abas dos dias, que ficam presas no alto da tela.

export interface FaixaNaTela {
  dia: string;
  turno: string;
  // a distância do alto da tela até o começo dela
  topo: number;
}

// A aba ligada é a do dia da faixa que está logo embaixo das abas, e tem a cor dessa faixa. No
// fim da página é sempre a do último dia, que pode ser curto demais para chegar ao alto. Em
// janela baixa quem chega ali é o céu: não há mais turno, e a aba fica branca como ele.
export function noAltoDaTela(
  faixas: FaixaNaTela[],
  { peDasAbas, topoDoCeu, noFim }: { peDasAbas: number; topoDoCeu: number; noFim: boolean },
): { dia: string; turno: string | null } {
  // 1px de folga: a rolagem para em fração de pixel
  const chegou = (topo: number) => topo <= peDasAbas + 1;
  const embaixo = faixas.filter((f) => chegou(f.topo)).at(-1) ?? faixas[0];
  return {
    dia: (noFim ? faixas[faixas.length - 1] : embaixo).dia,
    turno: chegou(topoDoCeu) ? null : embaixo.turno,
  };
}

function comMaiuscula(texto: string): string {
  return texto[0].toUpperCase() + texto.slice(1);
}
