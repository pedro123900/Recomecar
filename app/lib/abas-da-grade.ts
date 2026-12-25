// As abas da página de fotos (decisão do Pedro e do Tuti em 23 e 24/12/2026): os
// filtros viram abas, uma dentro da outra. A do dia se junta à faixa dos turnos,
// a do turno se junta à área das fotos, e os momentos vêm embaixo. A última aba,
// Extras, guarda o que não é de um dia: Álbuns, Preparação e Geral.
//
// Função pura: recebe o que a página tem, o que está no endereço e o que a pessoa
// só abriu, e devolve as abas, a faixa e a linha, com o estado de cada item e o
// que o toque dele muda. Quais filtros valem e o que cada troca tira continua em
// galeria.ts (analisarFiltros e mudancasDoFiltro): aqui só se decide o que aparece
// e onde.

import {
  momentosDaLinha,
  mudancasDoFiltro,
  nomePublicoDoDia,
  ordinalDoDia,
  temFaixaDeTurnos,
  turnosComFoto,
  turnosDaFaixa,
  urlDaGrade,
  type DiaDoRetiro,
  type FiltrosGrade,
  type MomentoDoFiltro,
} from "./galeria";
import { rotuloDoTurno, turnoDoMomento } from "./turnos";

type Grupo = "albuns" | "preparacao";

// O que a pessoa só abriu, sem filtrar. É estado da tela e não vai no endereço.
export interface Aberto {
  extras: boolean;
  grupo: Grupo | null;
}

export const FECHADO: Aberto = { extras: false, grupo: null };
const SO_EXTRAS: Aberto = { extras: true, grupo: null };

export interface DadosDasAbas {
  dias: DiaDoRetiro[];
  // só o que tem foto pública: o nome do que não tem nem chega aqui
  momentos: MomentoDoFiltro[];
  albuns: { id: number; nome: string; cor: string | null }[];
  eventos: { id: number; nome: string }[];
  geral: boolean;
  // o álbum ou o evento do endereço que existe no retiro e ficou sem foto
  vazio: { chave: "album" | "evento"; id: number } | null;
}

export interface Toque {
  // para onde o toque leva; nulo = o endereço não muda
  url: string | null;
  aberto: Aberto;
}

// "filtra" é azul cheio com X; "so-aberta", azul claro sem X
type EstadoDoItem = "solta" | "filtra" | "so-aberta";

export interface Item {
  // do filtro, e não do nome: dois momentos podem ter o mesmo nome
  id: string;
  nome: string;
  estado: EstadoDoItem;
  // nulo = é um link. Extras, Álbuns e Preparação são sempre botões, filtrando ou
  // não, porque um controle que troca de botão para link no toque perde o foco do
  // teclado; aqui, se o que o botão abre está aberto
  expandido: boolean | null;
  toque: Toque;
  // só no álbum: o coração antes do nome (cor nula = álbum sem cor)
  coracao?: { cor: string | null };
}

export interface Aba extends Item {
  // os pés que ligam a aba à faixa, só quando a faixa é a dela
  pes: boolean;
}

export interface Faixa {
  nome: "Turnos" | "Extras";
  estado: "filtra" | "so-aberta";
  opcoes: Item[];
}

export interface Linha {
  nome: "Momentos" | "Álbuns" | "Preparação";
  itens: Item[];
}

export interface AbasDaGrade {
  // vazia = o retiro não tem foto nenhuma, e nada disto aparece
  abas: Aba[];
  faixa: Faixa | null;
  // o fio azul que faz o papel da faixa no dia que não tem uma
  fio: boolean;
  linha: Linha | null;
}

// Tira os filtros todos e fecha Extras: o botão da página sem foto, e o X de Extras.
export function verTodas(caminho: string): Toque {
  return { url: caminho, aberto: FECHADO };
}

// Retiro sem foto pública nenhuma: a página mostra só a frase, sem abas, mesmo
// que o endereço traga um filtro. Bastam as listas que ela já lê.
export function retiroVazio(
  dados: Pick<DadosDasAbas, "momentos" | "albuns" | "eventos" | "geral">,
): boolean {
  return (
    dados.momentos.length === 0 &&
    dados.albuns.length === 0 &&
    dados.eventos.length === 0 &&
    !dados.geral
  );
}

export function arranjarAbas(
  dados: DadosDasAbas,
  filtros: FiltrosGrade,
  aberto: Aberto,
  caminho: string,
): AbasDaGrade {
  if (retiroVazio(dados)) return { abas: [], faixa: null, fio: false, linha: null };

  const momentoAtivo = turnoDoLigado(dados, filtros);
  const url = (chave: string, valor: string | null) =>
    urlDaGrade(caminho, filtros, {}, mudancasDoFiltro(chave, valor, momentoAtivo));
  // um link que liga o filtro, ou que o tira, se é ele que está ligado
  const link = (
    chave: string,
    valor: string,
    nome: string,
    ligado: boolean,
    abertoDepois: Aberto,
  ): Item => ({
    id: `${chave}-${valor}`,
    nome,
    estado: ligado ? "filtra" : "solta",
    expandido: null,
    toque: { url: url(chave, ligado ? null : valor), aberto: abertoDepois },
  });

  // a opção de Extras que o endereço liga; ligada, ela vem aberta do servidor
  const doFiltro = opcaoDoFiltro(dados, filtros);
  // cada opção só existe com foto, ou ligada pelo endereço, para poder ser tirada;
  // e a aba Extras, com alguma opção
  const opcoes = [
    { id: "albuns" as const, nome: "Álbuns", tem: dados.albuns.length > 0 },
    { id: "preparacao" as const, nome: "Preparação", tem: dados.eventos.length > 0 },
    { id: "geral" as const, nome: "Geral", tem: dados.geral },
  ].filter((o) => o.tem || o.id === doFiltro);
  const temExtras = opcoes.length > 0;
  const extrasAberta = temExtras && (doFiltro !== null || aberto.extras);
  const estadoAberto = doFiltro ? "filtra" : "so-aberta";

  const dia = dados.dias.find((d) => d.ordinal === filtros.dia);
  const abas = dados.dias.map(
    (d): Aba => ({
      ...link("dia", d.ordinal, nomePublicoDoDia(d), d === dia, FECHADO),
      pes: d === dia && !extrasAberta,
    }),
  );
  if (temExtras) {
    abas.push({
      id: "extras",
      nome: "Extras",
      estado: extrasAberta ? estadoAberto : "solta",
      expandido: extrasAberta,
      pes: extrasAberta,
      toque: doFiltro
        ? verTodas(caminho)
        : { url: null, aberto: extrasAberta ? FECHADO : SO_EXTRAS },
    });
  }

  if (extrasAberta) {
    const grupo = doFiltro ?? aberto.grupo;
    const opcao = ({ id, nome }: (typeof opcoes)[number]): Item => {
      const ligada = grupo === id;
      // Geral não tem opções dentro: o toque já filtra
      if (id === "geral") return link("momento", id, nome, ligada, SO_EXTRAS);
      return {
        id,
        nome,
        estado: ligada ? estadoAberto : "solta",
        expandido: ligada,
        // abrir um grupo, ou fechar o aberto, tira o que estava escolhido em
        // Extras; sem nada escolhido, o endereço não muda
        toque: {
          url: doFiltro ? caminho : null,
          aberto: ligada ? SO_EXTRAS : { extras: true, grupo: id },
        },
      };
    };
    const itens =
      grupo === "albuns"
        ? dados.albuns.map((a) => ({
            ...link("album", String(a.id), a.nome, a.id === filtros.album, {
              extras: true,
              grupo,
            }),
            coracao: { cor: a.cor },
          }))
        : grupo === "preparacao"
          ? dados.eventos.map((e) =>
              link("evento", String(e.id), e.nome, e.id === filtros.evento, {
                extras: true,
                grupo,
              }),
            )
          : [];
    return {
      abas,
      faixa: { nome: "Extras", estado: estadoAberto, opcoes: opcoes.map(opcao) },
      fio: false,
      linha: linhaCom(grupo === "albuns" ? "Álbuns" : "Preparação", itens),
    };
  }

  const faixa: Faixa | null =
    dia && temFaixaDeTurnos(dia, dados.momentos)
      ? {
          nome: "Turnos",
          estado: "filtra",
          opcoes: turnosDaFaixa(
            dia.ordinal,
            turnosComFoto(dia, dados.momentos),
            filtros.turno,
          ).map((t) => link("turno", t, rotuloDoTurno(t), t === filtros.turno, FECHADO)),
        }
      : null;
  const momentos = momentosDaLinha(dados.momentos, dia, filtros.turno, filtros.momento);
  return {
    abas,
    faixa,
    fio: Boolean(dia) && !faixa,
    linha: linhaCom(
      "Momentos",
      momentos.map((m) =>
        link("momento", String(m.id), m.nome, m.id === filtros.momento, FECHADO),
      ),
    ),
  };
}

// sem item, a linha não aparece
function linhaCom(nome: Linha["nome"], itens: Item[]): Linha | null {
  return itens.length > 0 ? { nome, itens } : null;
}

// O turno do momento ligado: ligar um turno só tira o momento que não é dele.
function turnoDoLigado({ dias, momentos }: DadosDasAbas, filtros: FiltrosGrade) {
  const ligado = momentos.find((m) => m.id === filtros.momento);
  const ordinal = ligado && ordinalDoDia(dias, ligado.dia);
  return ligado && ordinal
    ? { turno: turnoDoMomento(ordinal, ligado.dia, ligado.inicio) }
    : undefined;
}

// O álbum ou o evento que não existe mais no retiro não liga nada; o que existe e
// ficou sem foto liga, para poder ser tirado.
function opcaoDoFiltro(
  { albuns, eventos, vazio }: DadosDasAbas,
  filtros: FiltrosGrade,
): Grupo | "geral" | null {
  const existe = (chave: "album" | "evento", comFoto: { id: number }[]) =>
    filtros[chave] !== undefined &&
    (comFoto.some((x) => x.id === filtros[chave]) ||
      (vazio?.chave === chave && vazio.id === filtros[chave]));
  if (existe("album", albuns)) return "albuns";
  if (existe("evento", eventos)) return "preparacao";
  return filtros.momento === "geral" ? "geral" : null;
}

// Quanto a linha deve estar rolada para o escolhido ficar no meio dela, sem passar
// do começo nem do fim. Só a linha rola, nunca a página (por isso não é
// scrollIntoView).
export function rolagemAteOMeio(
  item: { inicio: number; largura: number },
  linha: { largura: number; conteudo: number },
): number {
  const noMeio = item.inicio - (linha.largura - item.largura) / 2;
  const fim = Math.max(0, linha.conteudo - linha.largura);
  return Math.min(Math.max(0, noMeio), fim);
}
