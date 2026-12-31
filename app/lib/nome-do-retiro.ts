// O nome na página do retiro: o número bem grande e a série ao lado. Função pura.

import type { Retiro } from "./tipos";
import { larguraDoNumero } from "./topo-da-grade";

// O que o número não ocupa do bloco, em "em" do tamanho dele: a série, o espaço entre os dois
// e o pouco que o número avança na margem. Medido uma vez na Baloo 2, como as larguras dos
// algarismos: mudou a fonte, mede de novo. De 1 a 99, o nome nunca avança mais de 4px na
// margem de 24.
const RESTO: Record<Retiro["serie"], number> = { Recomeçar: 1.62, Renascer: 1.36 };

// O font-size do número no celular, já pronto no HTML do servidor. Quando o bloco não cabe
// entre as margens de 24px, os dois encolhem juntos: no CSS, tudo nele está em "em".
export function tamanhoDoNome(numero: number, serie: Retiro["serie"]): string {
  const largura = larguraDoNumero(String(numero)) + RESTO[serie];
  return `min(122px, (100vw - 48px) / ${largura.toFixed(2)})`;
}
