// O que muda no texto só na hora de mostrar. As funções que montam as frases
// continuam com o espaço comum, e os testes delas comparam o texto puro.

// "Dia 2", "30 h", "23 momentos", "7 vídeos", "3 de 12" e "3 não enviados" não se separam no
// fim da linha.
export function juntar(texto: string): string {
  return texto
    .replace(/(Dia) (\d)/g, "$1\u00a0$2")
    .replace(/(\d) (não) (enviado)/g, "$1\u00a0$2\u00a0$3")
    .replace(/(\d) (de) (\d)/g, "$1\u00a0$2\u00a0$3")
    .replace(/(\d) (h|min|momentos?|eventos?|fotos?|vídeos?|álbum|álbuns)\b/g, "$1\u00a0$2");
}

const FIM_DO_NOME = 12;

// Separa o texto nos sinais que a pessoa vê: a letra com o acento dela, e o emoji
// inteiro, também o que é feito de vários ligados. O Firefox só tem isto desde 2024:
// sem ele, a conta é por caractere.
const separador =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("pt-BR", { granularity: "grapheme" })
    : null;

// O nome do arquivo em dois pedaços: o primeiro encolhe com reticências, e o fim,
// que tem o número e a extensão, aparece sempre.
export function cortarNome(nome: string): [inicio: string, fim: string] {
  const inteiro = nome.normalize("NFC");
  const sinais = separador
    ? Array.from(separador.segment(inteiro), (parte) => parte.segment)
    : [...inteiro];
  const corte = Math.max(0, sinais.length - FIM_DO_NOME);
  return [sinais.slice(0, corte).join(""), sinais.slice(corte).join("")];
}

const CABEM_ABERTOS = 3;

// A lista de arquivos embaixo de um problema. Poucos ficam à vista; de 4 em diante,
// ela só abre se a pessoa pedir.
export function listaDoProblema(
  quantos: number,
  abertaPelaPessoa: boolean,
): { aberta: boolean; botao: "Ver quais" | "Esconder" | null } {
  if (quantos <= CABEM_ABERTOS) return { aberta: quantos > 0, botao: null };
  return {
    aberta: abertaPelaPessoa,
    botao: abertaPelaPessoa ? "Esconder" : "Ver quais",
  };
}
