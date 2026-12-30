// O dia em que a tela do cronograma abre, quem está acontecendo e até onde a página rola.
// "Hoje" e "agora" são os do aparelho de quem abriu. Sem React.

import type { MomentoGravado } from "./corrente";
import type { DiaDoRetiro } from "./galeria";

const dois = (n: number) => String(n).padStart(2, "0");

// A hora de parede do aparelho, no formato do banco.
export function horaDoAparelho(agora: Date): string {
  const data = [agora.getFullYear(), agora.getMonth() + 1, agora.getDate()];
  const hora = [agora.getHours(), agora.getMinutes(), agora.getSeconds()];
  return `${data.map(dois).join("-")} ${hora.map(dois).join(":")}`;
}

export interface Janela {
  altura: number;
  // a barra presa no pé, no celular
  pe: number;
}

export type Rolagem = "alto" | "agora" | "se-precisar" | "link";

// Quantos px a página anda, com a linha medida a partir do alto da janela. No alto, ficam
// 14px em cima da linha e, na de agora, o bastante para ver a anterior.
export function quantoRolar(
  { topo, base }: { topo: number; base: number },
  { altura, pe }: Janela,
  rolagem: Rolagem,
): number {
  if (rolagem === "alto") return topo - 14;
  if (rolagem === "agora") return topo - 114;
  const visivel = altura - pe;
  if (rolagem === "se-precisar" && topo >= 0 && base <= visivel) return 0;
  return topo - visivel / 3;
}

export interface Abertura {
  dia: DiaDoRetiro;
  // o momento de agora; null quando a página não rola
  rolarAte: number | null;
}

// De madrugada, vale o dia que ainda tem momento acontecendo. Se dois dias têm, vale o
// de hoje. O endereço vence, e quem veio por ele não é levado a outro lugar da página.
export function aoAbrir(
  pedido: string | null,
  dias: DiaDoRetiro[],
  momentos: MomentoGravado[],
  agora: string,
): Abertura {
  const doEndereco = dias.find((d) => d.data === pedido);
  if (doEndereco) return { dia: doEndereco, rolarAte: null };
  const hoje = dias.find((d) => d.data === agora.slice(0, 10));
  // quem ficou num dia que saiu do retiro não aparece em aba nenhuma
  const comAba = momentos.filter((m) => dias.some((d) => d.data === m.dia));
  const acontecendo = comAba.filter((m) => m.inicio <= agora && agora < m.fim);
  const deAgora = acontecendo.find((m) => m.dia === hoje?.data) ?? acontecendo[0];
  const dia = dias.find((d) => d.data === deAgora?.dia);
  return dia ? { dia, rolarAte: deAgora.id } : { dia: hoje ?? dias[0], rolarAte: null };
}
