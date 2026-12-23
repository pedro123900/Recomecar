// O arranjo dos filtros da grade (decisão do Pedro, dezembro de 2026): as linhas
// que ficam sempre à vista (dias, turnos e momentos) e os três grupos que abrem
// por botão (Álbuns, Preparação e Música). Quais chips existem e o que cada
// clique muda na URL vêm do PR #20 (galeria.ts): aqui só se decide onde cada um
// fica e o que está escrito nele.

import { nomePublicoDoDia, type DiaDoRetiro, type FiltrosGrade } from "./galeria";
import { rotuloDoTurno, type Turno } from "./turnos";

export interface ChipDeFiltro {
  // do filtro, e não do nome: dois momentos podem ter o mesmo nome
  id: string;
  rotulo: string;
  url: string;
  ligado: boolean;
  // só no chip de álbum: o coração antes do nome (cor nula = álbum sem cor)
  coracao?: { cor: string | null };
}

export interface LinhaDeChips {
  // outro id é outra linha: ela recomeça do começo, em vez de ficar rolada até
  // onde a pessoa tinha ido na lista anterior
  id: string;
  // não aparece escrito: é o aria-label da lista
  nome: string;
  chips: ChipDeFiltro[];
}

export interface DadosDosFiltros {
  filtros: FiltrosGrade;
  dias: DiaDoRetiro[];
  // só o que tem foto pública, e o que está ligado (turnosDosChips,
  // momentosDosChips e mostrarGeral, em galeria.ts)
  turnos: Turno[];
  momentos: { id: number; nome: string }[];
  geral: boolean;
  albuns: { id: number; nome: string; cor: string | null }[];
  eventos: { id: number; nome: string }[];
  musicas: string[];
}

// Quanto a linha deve estar rolada para o chip ligado aparecer. À vista, a linha
// fica onde está; fora da vista, anda só o necessário. Só a linha rola, nunca a
// página (por isso não é scrollIntoView).
export function rolagemAteOChip(
  chip: { inicio: number; fim: number },
  linha: { rolagem: number; largura: number },
  folga: number,
): number {
  const maximo = chip.inicio - folga;
  const minimo = chip.fim + folga - linha.largura;
  return Math.min(maximo, Math.max(minimo, linha.rolagem));
}

export function arranjarFiltros(
  dados: DadosDosFiltros,
  // para onde o chip leva; valor nulo tira o filtro
  url: (chave: string, valor: string | null) => string,
): {
  linhas: LinhaDeChips[];
  grupos: LinhaDeChips[];
  // o grupo do filtro ligado, que já vem aberto do servidor
  aberto: string | null;
} {
  const { filtros } = dados;
  const chip = (chave: string, valor: string, rotulo: string, ligado: boolean): ChipDeFiltro => ({
    id: `${chave}-${valor}`,
    rotulo,
    ligado,
    url: url(chave, ligado ? null : valor),
  });

  const dias = dados.dias.map((d) =>
    chip("dia", d.ordinal, nomePublicoDoDia(d), filtros.dia === d.ordinal),
  );
  const momentos = dados.momentos.map((m) =>
    chip("momento", String(m.id), m.nome, filtros.momento === m.id),
  );
  if (dados.geral) {
    momentos.push(chip("momento", "geral", "Geral", filtros.momento === "geral"));
  }
  const turnos = dados.turnos.map((t) =>
    chip("turno", t, rotuloDoTurno(t), filtros.turno === t),
  );
  // sem dia, só o Geral e o momento solto existem: cabem no fim da linha dos dias
  const linhas = filtros.dia
    ? [
        { id: "dias", nome: "Dias", chips: dias },
        { id: "turnos", nome: "Turnos", chips: turnos },
        {
          id: `momentos-${filtros.dia}-${filtros.turno ?? "todos"}`,
          nome: "Momentos",
          chips: momentos,
        },
      ]
    : [{ id: "dias", nome: "Dias", chips: [...dias, ...momentos] }];
  const grupos = [
    {
      id: "albuns",
      nome: "Álbuns",
      chips: dados.albuns.map((a) => ({
        ...chip("album", String(a.id), a.nome, filtros.album === a.id),
        coracao: { cor: a.cor },
      })),
    },
    {
      id: "preparacao",
      nome: "Preparação",
      chips: dados.eventos.map((e) =>
        chip("evento", String(e.id), e.nome, filtros.evento === e.id),
      ),
    },
    {
      id: "musica",
      nome: "Música",
      chips: dados.musicas.map((m) => chip("musica", m, m, filtros.musica === m)),
    },
  ];
  const comChips = (l: LinhaDeChips) => l.chips.length > 0;
  return {
    linhas: linhas.filter(comChips),
    grupos: grupos.filter(comChips),
    aberto: grupos.find((g) => g.chips.some((c) => c.ligado))?.id ?? null,
  };
}
