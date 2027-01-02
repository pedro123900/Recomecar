// Regras puras dos álbuns (Bloco C, "Modelo de organização do acervo",
// item 3). Camadas de validação: o UNIQUE NOCASE do schema pega duplicata
// exata ASCII; a igualdade ignorando acento, o emoji no nome e o vínculo do
// álbum das fotos da página do retiro ("Instagramáveis", match por nome —
// decisão do gate de 26/08/2026) vivem aqui, chamadas pelo admin e por ela.

import type { Valores } from "./campos";
import { PALETA } from "./coracoes";
import { contarMidia } from "./formato";
import { marcaDaPergunta, mudou, type Pergunta } from "./outra-pessoa";

// Mesma normalização do slugify: NFD separa o acento, que é descartado.
export function normalizarNome(nome: string): string {
  return nome
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Emoji é proibido na interface (CLAUDE.md): quem digita ❤️ no nome está
// procurando o campo cor — a mensagem aponta o caminho, não só nega.
export function validarNome(
  nome: string,
  outrosNomes: string[],
): string | null {
  if (/\p{Extended_Pictographic}/u.test(nome)) {
    return "Emoji não entra no nome: use o campo cor para pintar o coração do álbum.";
  }
  const normalizado = normalizarNome(nome);
  if (outrosNomes.some((outro) => normalizarNome(outro) === normalizado)) {
    return "Um álbum com este nome já existe nesta edição (a comparação ignora acentos e maiúsculas).";
  }
  return null;
}

// O álbum de onde saem as duas fotos da página do retiro é identificado pelo nome
// normalizado; renomeá-lo desfaz o vínculo em silêncio, e a página volta às fotos de
// reserva. Por isso a dica fixa na tela do admin.
export function ehInstagramaveis(nome: string): boolean {
  return normalizarNome(nome) === "instagramaveis";
}

// Mesma regra do CHECK da 0006 — defesa da action com mensagem amigável
// (o seletor visual só gera valores válidos; isto pega URL/form adulterado).
export function validarCor(cor: string | null): string | null {
  if (cor === null) return null;
  return /^#[0-9a-f]{6}$/i.test(cor)
    ? null
    : "Cor inválida: escolha um coração da paleta.";
}

export type CampoDoAlbum = "nome" | "grupo" | "cor" | "ordem" | "exclusivo";
type Gravado = Record<"nome", string> &
  Record<"grupo" | "cor", string | null> &
  Record<"ordem" | "exclusivo", number>;

export const camposDoAlbum = (a: Gravado): Valores<CampoDoAlbum> => ({
  nome: a.nome,
  grupo: a.grupo ?? "",
  // o valor como o seletor de cor o tem
  cor: a.cor?.toLowerCase() ?? "",
  ordem: String(a.ordem),
  exclusivo: String(a.exclusivo),
});

export function lerCamposDoAlbum(form: FormData, prefixo = ""): Valores<CampoDoAlbum> {
  const texto = (campo: CampoDoAlbum) => String(form.get(prefixo + campo) ?? "").trim();
  const ordem = Number(texto("ordem"));
  return {
    nome: texto("nome"),
    grupo: texto("grupo"),
    cor: texto("cor").toLowerCase(),
    ordem: String(Number.isInteger(ordem) ? ordem : 0),
    exclusivo: ["on", "1"].includes(texto("exclusivo")) ? "1" : "0",
  };
}

// O que a outra pessoa fez, pedaço por pedaço, para as frases de outra-pessoa.ts.
export const oQueMudouNoAlbum = (
  campos: CampoDoAlbum[],
  agora: Valores<CampoDoAlbum>,
): string[] =>
  campos.map((c) => {
    if (c === "exclusivo") {
      return agora.exclusivo === "1" ? "marcou o álbum como exclusivo" : "desmarcou o exclusivo";
    }
    if (c === "cor" && agora.cor !== "") {
      const nome = PALETA.find((p) => p.valor === agora.cor)?.nome;
      return nome ? mudou("a cor", nome) : "mudou a cor";
    }
    return mudou({ nome: "o nome", grupo: "o grupo", cor: "a cor", ordem: "a ordem" }[c], agora[c]);
  });

// `total` conta foto e vídeo.
type ParaExcluir = Pick<Gravado, "nome" | "exclusivo"> & { total: number; videos: number };

// Excluir um álbum não apaga foto. As do exclusivo só apareciam nele.
export function perguntaDoAlbum({ nome, exclusivo, total, videos }: ParaExcluir): Pergunta {
  const [continua, volta] =
    total === 1 ? ["continua", "volta a aparecer"] : ["continuam", "voltam a aparecer"];
  const destino =
    exclusivo === 1 ? `${volta} junto das outras do retiro` : `${continua} no site`;
  const oque =
    total === 0
      ? "O álbum está vazio."
      : `O álbum tem ${contarMidia(total - videos, videos)}, que ${destino}.`;
  return { titulo: `Excluir o álbum ${nome}?`, linha: `${oque} Não dá para desfazer.`, pode: true };
}

// O que a pergunta mostrou: o servidor só exclui se ainda for isso.
export const marcaDoAlbum = (a: ParaExcluir): string => marcaDaPergunta(perguntaDoAlbum(a));
