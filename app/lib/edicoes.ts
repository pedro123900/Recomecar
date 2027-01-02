// As regras da tela de edições (/admin/retiros), sem banco e sem React: os campos, o que o
// formulário não aceita, a trava do endereço e a pergunta do excluir.

import type { Valores } from "./campos";
import { listarNomes } from "./corrente";
import { contarMidia, diaMesAno, milhar } from "./formato";
import { marcaDaPergunta, mudou, type Pergunta } from "./outra-pessoa";
import { slugify } from "./slug";
import type { Retiro } from "./tipos";

// A edição como a tela a lê, com o que vai junto se ela for excluída.
export interface EdicaoLida extends Omit<Retiro, "tema"> {
  momentos: number;
  eventos: number;
  albuns: number;
  // foto ou vídeo
  tem_foto: 0 | 1;
}

const CAMPOS = [
  "serie",
  "numero",
  "slug",
  "titulo",
  "data_pre",
  "data_dia1",
  "data_dia2",
  "data_dia3",
  "padroeiro_nome",
  "padroeiro_invocacao",
  "link_drive",
  "publicado",
] as const;
export type CampoDaEdicao = (typeof CAMPOS)[number];
export type CamposDaEdicao = Valores<CampoDaEdicao>;

// Como ela aparece nas frases. O título costuma repetir isto.
export const nomeDaEdicao = ({ serie, numero }: { serie: string; numero: number | string }): string =>
  `${numero} ${serie}`;

const comCada = (valor: (campo: CampoDaEdicao) => string): CamposDaEdicao =>
  Object.fromEntries(CAMPOS.map((c) => [c, valor(c)])) as CamposDaEdicao;

export const camposDaEdicao = (e: Pick<EdicaoLida, CampoDaEdicao>): CamposDaEdicao =>
  comCada((c) => String(e[c] ?? ""));

// O que veio do formulário, na mesma forma do que está no banco. Com o prefixo "era_", o que a tela
// mostrava.
export function lerCamposDaEdicao(form: FormData, prefixo = ""): CamposDaEdicao {
  const texto = (campo: string) => String(form.get(prefixo + campo) ?? "").trim();
  return {
    ...comCada(texto),
    numero: String(Number(texto("numero")) || ""),
    slug: slugify(texto("slug")),
    publicado: ["on", "1"].includes(texto("publicado")) ? "1" : "0",
  };
}

// `daMesma` é a própria edição, que não conta como repetida; nula na edição nova.
export function recusaDaEdicao(
  campos: CamposDaEdicao,
  edicoes: EdicaoLida[],
  daMesma: number | null,
): string | null {
  const { serie, numero, slug, titulo, data_pre, data_dia1, data_dia2, data_dia3 } = campos;
  if (!serie || !numero || !titulo || !data_dia1 || !data_dia2 || !data_dia3) {
    return "Preencha série, número, título e as datas dos três dias.";
  }
  if (!slug) return "Preencha o endereço da edição.";
  if (!(data_dia1 < data_dia2 && data_dia2 < data_dia3)) {
    return "As datas precisam estar em ordem: Dia 1 < Dia 2 < Dia 3.";
  }
  if (data_pre && !(data_pre < data_dia1)) {
    return "O pré-retiro precisa vir antes do Dia 1.";
  }
  const outras = edicoes.filter((e) => e.id !== daMesma);
  if (outras.some((e) => e.serie === serie && String(e.numero) === numero)) {
    return `A edição ${nomeDaEdicao(campos)} já existe e está na lista.`;
  }
  const dona = outras.find((e) => e.slug === slug);
  if (dona) return `O endereço ${slug} já é de ${nomeDaEdicao(dona)}. Escolha outro.`;
  return null;
}

// Trocar o endereço quebra os links já enviados, e o envio de fotos que estiver no meio (Pedro,
// 01/01/2027). Depois da trava, só direto no banco.
export function recusaDoEndereco({
  tem_foto,
  publicado,
}: Pick<EdicaoLida, "tem_foto" | "publicado">): string | null {
  if (tem_foto === 1) return "O endereço não muda enquanto a edição tem foto ou vídeo.";
  return publicado === 1 ? "O endereço não muda enquanto a edição está no ar." : null;
}

const ROTULOS: Record<Exclude<CampoDaEdicao, "publicado" | "link_drive">, string> = {
  serie: "a série",
  numero: "o número",
  slug: "o endereço",
  titulo: "o título",
  data_pre: "o pré-retiro",
  data_dia1: "o Dia 1",
  data_dia2: "o Dia 2",
  data_dia3: "o Dia 3",
  padroeiro_nome: "o padroeiro",
  padroeiro_invocacao: "a invocação",
};

// O que a outra pessoa fez, pedaço por pedaço, para as frases de outra-pessoa.ts.
export function oQueMudouNaEdicao(campos: CampoDaEdicao[], agora: CamposDaEdicao): string[] {
  return campos.map((c) => {
    const ficou = agora[c];
    if (c === "publicado") return ficou === "1" ? "pôs a edição no ar" : "tirou a edição do ar";
    // o link não cabe na frase
    if (c === "link_drive") return ficou ? "mudou o link do Drive" : "tirou o link do Drive";
    return mudou(ROTULOS[c], c.startsWith("data_") ? diaMesAno(ficou) : ficou);
  });
}

const contar = (n: number, um: string, varios: string) =>
  n === 0 ? [] : [`${milhar(n)} ${n === 1 ? um : varios}`];

// `midia` é a conta das fotos e dos vídeos, que a tela pede quando a janela abre. Contar com a lista
// leria todas as fotos a cada visita.
export function perguntaDaEdicao(
  e: EdicaoLida,
  midia: { fotos: number; videos: number } | null = null,
): Pergunta {
  if (e.tem_foto === 1) {
    return {
      titulo: `${nomeDaEdicao(e)} tem ${midia ? contarMidia(midia.fotos, midia.videos) : "foto ou vídeo"}`,
      linha:
        "Edição com foto ou vídeo não pode ser excluída. Para apagar tudo, vá em Fotos e vídeos da edição, na tela de upload.",
      pode: false,
    };
  }
  const junto = [
    ...contar(e.momentos, "momento", "momentos"),
    ...contar(e.eventos, "evento", "eventos"),
    ...contar(e.albuns, "álbum", "álbuns"),
  ];
  const vai = e.momentos + e.eventos + e.albuns === 1 ? "Vai" : "Vão";
  const oque = junto.length === 0 ? "A edição está vazia." : `${vai} junto ${listarNomes(junto)}.`;
  return { titulo: `Excluir ${nomeDaEdicao(e)}?`, linha: `${oque} Não dá para desfazer.`, pode: true };
}

// O que a pergunta mostrou: o servidor só exclui se ainda for isso. A série e o número estão no
// título, e o banco dá à edição nova o número da linha da última excluída.
export const marcaDaEdicao = (e: EdicaoLida): string => marcaDaPergunta(perguntaDaEdicao(e));

// O endereço das ações da tela de upload. O envio demora, e o endereço da edição ainda pode mudar
// antes da primeira foto: vai junto quem ela é.
export const acoesDoUpload = ({
  id,
  serie,
  numero,
  slug,
}: Pick<Retiro, "id" | "serie" | "numero" | "slug">): string =>
  `/admin/retiros/${slug}/upload/acao?${new URLSearchParams({ id: String(id), serie, numero: String(numero) })}`;
