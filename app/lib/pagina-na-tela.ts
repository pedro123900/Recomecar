// Abrir, passar e fechar uma foto da página não volta ao servidor: ela já veio junto com as outras.
// O que muda é só qual está aberta, e o resto é o que já está na tela.

import type { ItemGaleria } from "./galeria";

// A última página que a pessoa pediu, com a foto que está aberta nela. Num celular lento ela fica à
// frente do que já está desenhado, e é dela que o próximo toque parte.
export interface UltimaPagina<D> {
  // de onde a página veio, fora a foto: o endereço pedido e o que ela escreve nos links. Os dois são
  // diferentes quando o pedido vem incompleto (só o momento, sem o dia) ou em outra ordem.
  enderecos: string[];
  dados: D;
  // falso enquanto ela não foi desenhada
  naTela: boolean;
}
interface ComFoto {
  itens: ItemGaleria[];
  fotoAberta: ItemGaleria | null;
}

type Endereco = Pick<URL, "pathname" | "search">;

export function semAFoto({ pathname, search }: Endereco): string {
  const query = new URLSearchParams(search);
  query.delete("foto");
  return `${pathname}?${query}`;
}

// A foto que o endereço pede, lida do mesmo jeito no servidor e na tela: só número, e "007" é a 7.
// Lida de dois jeitos, ela abriria de um lado, e do outro o Fechar não a reconheceria.
export function fotoPedida({ search }: Pick<URL, "search">): number | null {
  const foto = new URLSearchParams(search).get("foto");
  return foto && /^\d+$/.test(foto) ? Number(foto) : null;
}

// Nulo = só o servidor sabe: outra aba ou outra página da grade, a foto que não está nesta (um link
// de fora), ou o mesmo endereço pedido de novo, que é querer as fotos de agora. Mas dois toques na
// mesma miniatura, antes de a foto aparecer, são um pedido só.
export function paginaComAFoto<D extends ComFoto>(
  ultima: UltimaPagina<D> | null,
  destino: Endereco,
): D | null {
  if (!ultima?.enderecos.includes(semAFoto(destino))) return null;
  const { dados } = ultima;
  const pedida = fotoPedida(destino);
  const fotoAberta = dados.itens.find((item) => item.id === pedida) ?? null;
  if (pedida !== null && fotoAberta === null) return null;
  if (fotoAberta?.id === dados.fotoAberta?.id && ultima.naTela) return null;
  return { ...dados, fotoAberta };
}

// A foto para onde Anterior e Próxima vão. Conta a partir da última pedida, e não da que está
// desenhada: contar pela desenhada pediria a mesma foto de novo, e o toque se perderia.
export function fotoVizinha(ultima: UltimaPagina<ComFoto> | null, passo: 1 | -1): ItemGaleria | null {
  if (!ultima) return null;
  const { itens, fotoAberta } = ultima.dados;
  const onde = itens.findIndex((item) => item.id === fotoAberta?.id);
  return onde < 0 ? null : (itens[onde + passo] ?? null);
}

// Se o passo de agora no histórico é o de uma foto desta página. O endereço muda antes da tela:
// depois do Voltar do navegador ele já é o da grade, com a foto ainda desenhada. E o da grade pode
// trazer uma foto que não abre (um link antigo, de uma que foi apagada): essa não conta.
export function temFoto(
  ultima: UltimaPagina<ComFoto> | null,
  endereco: Pick<URL, "search">,
): boolean {
  const pedida = fotoPedida(endereco);
  if (!ultima || pedida === null) return false;
  const { itens, fotoAberta } = ultima.dados;
  return fotoAberta?.id === pedida || itens.some((item) => item.id === pedida);
}

// A foto já tem o passo dela no histórico, e ainda não apareceu: a página de trás já está parada,
// como vai estar com ela. Senão outro toque na grade criaria mais um passo, e o Fechar deixaria a
// foto na tela. Antes de entrar no endereço ela ainda perde a vez para o toque seguinte.
export function fotoACaminho(ultima: UltimaPagina<ComFoto> | null, endereco: Endereco): boolean {
  if (!ultima || ultima.naTela || !ultima.dados.fotoAberta) return false;
  return temFoto(ultima, endereco);
}
