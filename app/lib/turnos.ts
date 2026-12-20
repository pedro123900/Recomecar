// Turnos nas pastas (decisão do Pedro em 17/12/2026): dentro do dia lógico,
// os momentos se agrupam em Manhã, Tarde e Noite pela hora em que começam.
// O turno é do momento inteiro, nada vai para o banco, e os cortes ficam fixos
// aqui, única fonte da pasta do dia e do filtro ?turno= da grade (exceção
// registrada em "Restrições permanentes" no CLAUDE.md: os cortes definem o
// dia e não variam entre edições).
//
// O turno de um momento é, por definição, o turno cujo recorte contém o
// início dele; o mesmo recorte vira o WHERE da grade (condicoesGrade). Assim
// a contagem da pasta e a da grade não têm como divergir.
// Datas no formato canônico da migration 0001; comparação lexicográfica.

import type { OrdinalDia } from "./galeria";

export type Turno = "manha" | "tarde" | "noite";

export const TURNOS_EM_ORDEM: readonly Turno[] = ["manha", "tarde", "noite"];

export const CORTE_TARDE = "12:00:00";
export const CORTE_NOITE = "18:00:00";

const ROTULOS: Record<Turno, string> = {
  manha: "Manhã",
  tarde: "Tarde",
  noite: "Noite",
};

export function rotuloDoTurno(turno: Turno): string {
  return ROTULOS[turno];
}

export function ehTurno(valor: string): valor is Turno {
  return valor === "manha" || valor === "tarde" || valor === "noite";
}

// Faixa de m.inicio do turno: de inclusivo, ate exclusivo; null = sem limite.
export interface Recorte {
  de: string | null;
  ate: string | null;
}

// O dia 1 do retiro é todo Noite (começa na sexta à noite); o pré-retiro e os
// outros dias seguem os três turnos.
export function turnosDoDia(ordinal: OrdinalDia): Turno[] {
  return ordinal === "dia-1" ? ["noite"] : [...TURNOS_EM_ORDEM];
}

// null = o dia não tem esse turno (manhã e tarde no dia 1). A Manhã não tem
// piso (início anterior à data, fora das travas do construtor, cai nela) e a
// Noite não tem teto (a madrugada e todo o dia de calendário seguinte são
// Noite do mesmo dia lógico): todo início cabe em exatamente um turno.
export function recorteDoTurno(
  ordinal: OrdinalDia,
  data: string,
  turno: Turno,
): Recorte | null {
  if (!turnosDoDia(ordinal).includes(turno)) return null;
  if (ordinal === "dia-1") return { de: null, ate: null };
  const tarde = `${data} ${CORTE_TARDE}`;
  const noite = `${data} ${CORTE_NOITE}`;
  if (turno === "manha") return { de: null, ate: tarde };
  if (turno === "tarde") return { de: tarde, ate: noite };
  return { de: noite, ate: null };
}

export function noRecorte(inicio: string, recorte: Recorte): boolean {
  return (
    (recorte.de === null || inicio >= recorte.de) &&
    (recorte.ate === null || inicio < recorte.ate)
  );
}

export function turnoDoMomento(
  ordinal: OrdinalDia,
  data: string,
  inicio: string,
): Turno {
  // a partição garante um e só um; o fallback só satisfaz o tipo
  return (
    turnosDoDia(ordinal).find((t) =>
      noRecorte(inicio, recorteDoTurno(ordinal, data, t)!),
    ) ?? "noite"
  );
}

export interface GrupoDoTurno<M> {
  turno: Turno;
  rotulo: string;
  momentos: M[];
  total: number;
  // link "Todas as fotos da manhã/tarde/noite": só quando o turno tem mais de
  // um momento com foto e o dia tem mais de um turno com foto (senão abriria
  // as mesmas fotos do momento, ou quase as do dia)
  comLink: boolean;
}

// Recebe só momentos com foto (o público mostra o que tem): turno sem
// momento não gera grupo.
export function agruparPorTurno<M extends { inicio: string; total: number }>(
  ordinal: OrdinalDia,
  data: string,
  momentos: M[],
): GrupoDoTurno<M>[] {
  const ordenados = [...momentos].sort((a, b) =>
    a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0,
  );
  const grupos = turnosDoDia(ordinal)
    .map((turno) => {
      const doTurno = ordenados.filter(
        (m) => turnoDoMomento(ordinal, data, m.inicio) === turno,
      );
      return {
        turno,
        rotulo: rotuloDoTurno(turno),
        momentos: doTurno,
        total: doTurno.reduce((soma, m) => soma + m.total, 0),
        comLink: false,
      };
    })
    .filter((g) => g.momentos.length > 0);
  for (const g of grupos) {
    g.comLink = grupos.length > 1 && g.momentos.length > 1;
  }
  return grupos;
}
