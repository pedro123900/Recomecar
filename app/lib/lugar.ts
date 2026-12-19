// Lugar de um arquivo no upload: a escolha de quem sobe ("Organizar
// manualmente") ou o motor. A escolha é conferida no servidor, na assinatura,
// e o dia de um momento sai sempre do próprio momento, nunca do navegador.

import type { DiaDoRetiro, OrdinalDia } from "./galeria";
import { atribuirTemporal, type EventoDia, type JanelaMomento } from "./motor";

export const ORDINAIS: OrdinalDia[] = ["pre", "dia-1", "dia-2", "dia-3"];

export function ehOrdinal(valor: unknown): valor is OrdinalDia {
  return typeof valor === "string" && (ORDINAIS as string[]).includes(valor);
}

// Rótulo fixo de cada posição: vale mesmo quando a edição não tem mais o dia
// (pré-retiro tirado depois de fotos à mão nele).
export function rotuloDoOrdinal(ordinal: OrdinalDia): string {
  return ordinal === "pre" ? "Pré-retiro" : `Dia ${ordinal.slice(4)}`;
}

// Lugar à mão já conferido: é o que o bilhete do upload carrega.
export interface LugarManual {
  momentoId: number | null;
  dia: OrdinalDia;
}

export type RecusaLugar =
  | "escolha-invalida"
  | "momento-sumiu"
  | "momento-fora"
  | "sem-pre";

export type EscolhaConferida =
  | { ok: true; lugar: LugarManual | null }
  | { ok: false; recusa: RecusaLugar };

// A escolha chega do navegador como { momentoId } ou { dia }, nunca os dois:
// o dia de um momento é o do momento. `momentos` são só os deste retiro, então
// momento de outro retiro não é achado e cai na mesma recusa do que sumiu.
export function conferirEscolha(
  bruto: unknown,
  momentos: { id: number; dia: string }[],
  dias: DiaDoRetiro[],
): EscolhaConferida {
  if (bruto === null || bruto === undefined) return { ok: true, lugar: null };
  if (typeof bruto !== "object" || Array.isArray(bruto)) {
    return { ok: false, recusa: "escolha-invalida" };
  }
  const chaves = Object.keys(bruto);
  const escolha = bruto as { momentoId?: unknown; dia?: unknown };

  if (chaves.length === 1 && chaves[0] === "momentoId") {
    const id = escolha.momentoId;
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
      return { ok: false, recusa: "escolha-invalida" };
    }
    const momento = momentos.find((m) => m.id === id);
    if (!momento) return { ok: false, recusa: "momento-sumiu" };
    const dia = dias.find((d) => d.data === momento.dia);
    if (!dia) return { ok: false, recusa: "momento-fora" };
    return { ok: true, lugar: { momentoId: id, dia: dia.ordinal } };
  }

  if (chaves.length === 1 && chaves[0] === "dia") {
    if (!ehOrdinal(escolha.dia)) return { ok: false, recusa: "escolha-invalida" };
    if (!dias.some((d) => d.ordinal === escolha.dia)) {
      // dia-1 a dia-3 existem em toda edição: só o pré pode faltar
      return { ok: false, recusa: "sem-pre" };
    }
    return { ok: true, lugar: { momentoId: null, dia: escolha.dia } };
  }

  return { ok: false, recusa: "escolha-invalida" };
}

// O que vai para o banco: momento_id, evento_id, manual e dia_manual.
export interface LugarGravado {
  momentoId: number | null;
  eventoId: number | null;
  manual: 0 | 1;
  diaManual: OrdinalDia | null;
  // o momento escolhido saiu do cronograma depois da assinatura
  momentoSumiu: boolean;
}

// Sem lugar à mão, vale o motor. Com lugar à mão, vale a escolha em tudo: a
// data de captura não decide nada (só a ordem dentro do momento), e a foto à
// mão nunca vai para evento de Preparação. Se o momento escolhido sumiu entre
// a assinatura e o gravar, a foto fica no dia dele, à mão, como na exclusão.
export function resolverLugar(
  lugar: LugarManual | null,
  capturadaEm: string | null,
  momentos: JanelaMomento[],
  eventos: EventoDia[],
): LugarGravado {
  if (lugar === null) {
    const { momentoId, eventoId } = atribuirTemporal(capturadaEm, momentos, eventos);
    return { momentoId, eventoId, manual: 0, diaManual: null, momentoSumiu: false };
  }
  const existe =
    lugar.momentoId !== null && momentos.some((m) => m.id === lugar.momentoId);
  return {
    momentoId: existe ? lugar.momentoId : null,
    eventoId: null,
    manual: 1,
    diaManual: lugar.dia,
    momentoSumiu: lugar.momentoId !== null && !existe,
  };
}

// Fotos e vídeos colocados à mão em cada momento, para a confirmação de
// exclusão do construtor: quantos são e o rótulo do dia para onde vão (o
// dia_manual gravado, que é onde a foto fica depois do ON DELETE SET NULL).
export function agruparFotosAMao(
  linhas: {
    momento_id: number;
    tipo: "foto" | "video";
    dia_manual: string | null;
    n: number;
  }[],
): Record<number, { fotos: number; videos: number; dia: string }> {
  const porMomento: Record<number, { fotos: number; videos: number; dia: string }> = {};
  for (const linha of linhas) {
    if (!ehOrdinal(linha.dia_manual)) continue;
    const atual = (porMomento[linha.momento_id] ??= {
      fotos: 0,
      videos: 0,
      dia: rotuloDoOrdinal(linha.dia_manual),
    });
    if (linha.tipo === "video") atual.videos += linha.n;
    else atual.fotos += linha.n;
  }
  return porMomento;
}
