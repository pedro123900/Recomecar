// As duas abas da tela de upload, Enviar e Fotos e vídeos da edição, moram no
// endereço: ?aba=enviar e ?aba=edicao.

import { isRouteErrorResponse, replace } from "react-router";
import { comPrazo, naoRespondeu } from "./resposta-do-site";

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

type Endereco = Pick<URL, "pathname" | "search">;

// Enquanto uma navegação está no meio, a tela já responde pelo endereço para onde ela
// vai. Pelo de agora, trocar de aba antes da resposta do "Filtrar" cancelaria o filtro
// com o campo ainda dizendo "Dia 2", e o segundo toque de quem desistiu da troca não
// valeria. Saindo desta página, continua o de agora.
export function queryDaTela(
  agora: Endereco,
  indoPara: Endereco | undefined,
): URLSearchParams {
  const vale = indoPara?.pathname === agora.pathname ? indoPara : agora;
  return new URLSearchParams(vale.search);
}

function semAba(url: Endereco): string {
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

// A pessoa pediu outra lista, e ela ainda não veio. A leitura que o envio e o apagar pedem
// não conta: ninguém espera por ela.
export function esperandoALista(
  agora: Endereco,
  indoPara: Endereco | undefined,
): boolean {
  if (indoPara?.pathname !== agora.pathname) return false;
  return indoPara.search === agora.search || semAba(indoPara) !== semAba(agora);
}

// O que a edição já tem de novo e a lista na tela ainda não mostra.
export type Novidade = "envio" | "apagar";

// O site não respondeu, e a lista na tela é a de antes. `vez` separa uma falha da seguinte.
export interface Atraso {
  falta: Novidade | null;
  // o filtro, ou a página, não chegou a valer
  troca: boolean;
  // não foi a internet: o login do admin venceu
  login: boolean;
  // nem uma nem outro: a edição não está mais neste endereço, e a lista não se atualiza mais
  sumiu?: true;
  vez: number;
}

// A lista não veio. O login vencido pode responder 401, e a Cloudflare, 403 ou 429: nada disso
// é do site, que nesta tela só recusa a edição que não existe.
const semALista = (erro: unknown): boolean =>
  naoRespondeu(erro) || (isRouteErrorResponse(erro) && erro.status !== 404);

// As leituras do acervo: as que o envio e o apagar pediram e ainda não terminaram, porque o
// shouldRevalidate não é avisado delas, e a última de cada edição, que fica na tela quando o
// site não responde. Sem ela, a página de erro levaria junto o lote montado na outra aba.
// `venceuOLogin` recebe o endereço das ações da edição.
export function criarLeituraDoAcervo<L extends object = object>(
  venceuOLogin: (acao: string) => Promise<boolean> = async () => false,
) {
  // é uma conta, e não um sim ou não: duas podem estar no meio ao mesmo tempo
  let noMeio = 0;
  let falhas = 0;
  const lidas = new Map<string, { endereco: string; lida: L }>();
  // por edição, a novidade que nenhuma leitura trouxe ainda
  const faltam = new Map<string, Novidade>();
  let voltandoPara: { endereco: string; login: boolean } | null = null;
  return {
    async pedir(
      edicao: string,
      novidade: Novidade | null,
      ler: () => Promise<void>,
    ): Promise<void> {
      if (novidade !== null) faltam.set(edicao, novidade);
      noMeio++;
      try {
        await ler();
      } finally {
        noMeio--;
      }
    },
    // A volta do filtro que não veio também passa por aqui, e é nela que a tela fica sabendo.
    // Para o roteador o endereço quase não mudou, e ele não leria nada.
    precisa: (de: URL, para: URL): boolean =>
      voltandoPara?.endereco === semAba(para) || lerOAcervoDeNovo(de, para, noMeio > 0),
    async ler(
      edicao: string,
      url: URL,
      pedir: () => Promise<L>,
      // o do roteador: a pessoa já pediu outra, e esta foi largada no meio
      largada?: AbortSignal,
    ): Promise<L & { atraso: Atraso | null }> {
      const endereco = semAba(url);
      const antes = lidas.get(edicao);
      const volta = voltandoPara;
      voltandoPara = null;
      const deAntes = (lida: L, troca: boolean, login: boolean, sumiu?: true) => ({
        ...lida,
        atraso: {
          falta: faltam.get(edicao) ?? null,
          troca,
          login,
          ...(sumiu && { sumiu }),
          vez: ++falhas,
        },
      });
      if (antes !== undefined && volta?.endereco === endereco) {
        return deAntes(antes.lida, true, volta.login);
      }
      try {
        const lida = await comPrazo(pedir());
        // a largada não conta nem quando chega: a lista na tela já é a da seguinte
        if (!largada?.aborted) {
          lidas.set(edicao, { endereco, lida });
          faltam.delete(edicao);
        }
        return { ...lida, atraso: null };
      } catch (erro) {
        // sem leitura pedida no meio, foi a pessoa que filtrou de novo com os mesmos campos
        const pelaPessoa = noMeio === 0;
        if (largada?.aborted || antes === undefined) throw erro;
        if (!semALista(erro)) {
          // Quem leu foi o fim do envio: a página de erro levaria a janela com o que entrou.
          if (!pelaPessoa) return deAntes(antes.lida, false, false, true);
          throw erro;
        }
        const login = await venceuOLogin(`${url.pathname}/acao`);
        // a pessoa pode ter pedido outra enquanto isso
        if (largada?.aborted) throw erro;
        if (antes.endereco === endereco) return deAntes(antes.lida, pelaPessoa, login);
        // O filtro não chegou a valer. O endereço volta para o da lista que está na tela:
        // com ele no novo, "Próxima" e "Selecionar todas" falariam de outra lista.
        voltandoPara = { endereco: antes.endereco, login };
        const query = new URL(antes.endereco, url).searchParams;
        throw replace(url.pathname + enderecoDaAba(query, abaDoEndereco(url.searchParams)));
      }
    },
  };
}
