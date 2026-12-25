// As duas abas da tela de upload, Enviar e Fotos e vídeos da edição, moram no
// endereço: ?aba=enviar e ?aba=edicao.

export type AbaDoUpload = "enviar" | "edicao";

// Sem o aba, um link antigo com filtro ou página continua caindo na grade. O
// formulário manda os campos também quando estão vazios, e por isso conta a
// presença deles, e não o valor.
const DA_EDICAO = ["dia", "momento", "pagina"];

export function abaDoEndereco(query: URLSearchParams): AbaDoUpload {
  const aba = query.get("aba");
  if (aba === "enviar" || aba === "edicao") return aba;
  return DA_EDICAO.some((chave) => query.has(chave)) ? "edicao" : "enviar";
}

function comOutro(query: URLSearchParams, chave: string, valor: string): string {
  const nova = new URLSearchParams(query);
  nova.set(chave, valor);
  return `?${nova}`;
}

// Trocar de aba muda só o aba: os filtros e a página continuam no endereço, e quem
// volta à segunda encontra o que deixou.
export const enderecoDaAba = (query: URLSearchParams, aba: AbaDoUpload): string =>
  comOutro(query, "aba", aba);

// Anterior e Próxima mudam só a página.
export const enderecoDaPagina = (query: URLSearchParams, pagina: number): string =>
  comOutro(query, "pagina", String(pagina));

// Enquanto uma navegação está no meio, a tela já responde pelo endereço para onde ela
// vai. Pelo de agora, trocar de aba antes da resposta do "Filtrar" cancelaria o filtro
// com o campo ainda dizendo "Dia 2", e o segundo toque de quem desistiu da troca não
// valeria. Saindo desta página, continua o de agora.
export function queryDaTela(
  agora: { pathname: string; search: string },
  indoPara: { pathname: string; search: string } | undefined,
): URLSearchParams {
  const vale = indoPara?.pathname === agora.pathname ? indoPara : agora;
  return new URLSearchParams(vale.search);
}

function semAba(url: URL): string {
  const query = new URLSearchParams(url.search);
  query.delete("aba");
  return `${url.pathname}?${query}`;
}

// Trocar de aba não lê o acervo: a leitura traria itens novos, e a grade limpa a
// seleção quando eles mudam. O endereço igual dos dois lados é a leitura que o envio
// e o apagar pedem, ou "Filtrar" de novo, e essa acontece sempre: clicar na aba já
// ligada não chega aqui (upload.tsx). Se a pessoa troca de aba com ela no meio,
// o roteador a cancela, e quem lê é a própria troca.
export function lerOAcervoDeNovo(
  de: URL,
  para: URL,
  leituraPendente: boolean,
): boolean {
  if (leituraPendente || de.href === para.href) return true;
  return semAba(de) !== semAba(para);
}

// As leituras do acervo pedidas pelo envio e pelo apagar que ainda não terminaram. O
// shouldRevalidate não é avisado delas. É uma conta, e não um sim ou não, porque duas
// podem estar no meio ao mesmo tempo.
export function criarLeituraDoAcervo() {
  let noMeio = 0;
  return {
    async pedir(ler: () => Promise<void>): Promise<void> {
      noMeio++;
      try {
        await ler();
      } finally {
        noMeio--;
      }
    },
    precisa: (de: URL, para: URL): boolean => lerOAcervoDeNovo(de, para, noMeio > 0),
  };
}
