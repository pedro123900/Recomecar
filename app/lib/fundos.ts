// O fundo de cada página (decisão do Pedro e do Tuti em 23 e 24/12/2026): claro nas
// de conteúdo, no admin e na de erro, azul na home e na página Retiros, preto com
// uma foto aberta. A página que não é clara diz isso no handle dela, e o root.tsx
// põe o fundo no <html>, de onde saem as cores todas (app.css), e a cor dele na
// faixa do navegador.

export type Fundo = "claro" | "azul" | "preto";

// O --fundo de cada um no app.css (um teste confere): a faixa do navegador precisa
// do valor, e o CSS não chega até ela.
export const COR_DO_FUNDO: Record<Fundo, string> = {
  claro: "#EAF1F8",
  azul: "#002860",
  preto: "#000000",
};

// O handle da rota que não é clara: o fundo, ou a conta que o tira dos dados da
// página, que faltam quando ela não carregou.
export interface ComFundo<Dados = unknown> {
  fundo: Fundo | ((dados: Dados | undefined) => Fundo);
}

// O que useMatches() conta de cada rota aberta, no que interessa ao fundo.
interface RotaAberta {
  handle?: unknown;
  loaderData?: unknown;
}

// Na página de erro as rotas abertas continuam sendo as do endereço, com o handle
// delas: só quem desenha sabe que deu erro.
export function fundoDaPagina(rotas: readonly RotaAberta[], deuErro = false): Fundo {
  if (deuErro) return "claro";
  for (const { handle, loaderData } of rotas) {
    const fundo = (handle as ComFundo | undefined)?.fundo;
    if (fundo) return typeof fundo === "function" ? fundo(loaderData) : fundo;
  }
  return "claro";
}
