// Os corações dos álbuns (decisão do Pedro, dezembro de 2026): a paleta do
// seletor do admin e o contorno que mantém cada coração à vista nos dois fundos
// do site. A cor é dado gravado no álbum, não token de interface: cor antiga,
// fora da paleta, continua valendo e é desenhada como está.

export interface CorDeCoracao {
  nome: string;
  valor: string;
}

// Cinco famílias de seis, uma por linha do seletor.
export const PALETA: readonly CorDeCoracao[] = [
  { nome: "Branco", valor: "#ffffff" },
  { nome: "Cinza", valor: "#a3a9b0" },
  { nome: "Grafite", valor: "#7b8088" },
  { nome: "Preto", valor: "#000000" },
  { nome: "Marrom", valor: "#b07a4f" },
  { nome: "Bege", valor: "#e3cfa8" },

  { nome: "Rosa-claro", valor: "#f7c8d2" },
  { nome: "Rosa", valor: "#f06baa" },
  { nome: "Lilás", valor: "#e6a3d6" },
  { nome: "Magenta", valor: "#c64998" },
  { nome: "Vinho", valor: "#7f2639" },
  { nome: "Vermelho", valor: "#e53935" },

  { nome: "Terracota", valor: "#cc581a" },
  { nome: "Laranja", valor: "#f57c1f" },
  { nome: "Coral", valor: "#ff7f6e" },
  { nome: "Pêssego", valor: "#f9b48a" },
  { nome: "Amarelo", valor: "#f2c21f" },
  { nome: "Mostarda", valor: "#b8892a" },

  { nome: "Verde-oliva", valor: "#8f9a3c" },
  { nome: "Verde-limão", valor: "#b5d334" },
  { nome: "Pistache", valor: "#d5ee9c" },
  { nome: "Verde", valor: "#43a047" },
  { nome: "Verde-menta", valor: "#8fd9b6" },
  { nome: "Turquesa", valor: "#2bb3a8" },

  { nome: "Ciano", valor: "#119cb9" },
  { nome: "Azul-claro", valor: "#7cc7f2" },
  { nome: "Azul", valor: "#3d8bea" },
  { nome: "Violeta", valor: "#8e8cf0" },
  { nome: "Lavanda", valor: "#bfb0ea" },
  { nome: "Roxo", valor: "#a066d3" },
];

export type FundoDoCoracao = "azul" | "branco";

// O mesmo --azul do app.css (um teste confere): a conta do contraste precisa do
// valor, e o CSS só existe no navegador.
export const AZUL = "#002860";
const BRANCO = "#ffffff";

const canais = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// sRGB -> luz linear
const linear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

function luminancia(hex: string): number {
  const [r, g, b] = canais(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Contraste da WCAG, de 1 a 21.
export function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

// Abaixo disto o coração some no azul (3:1, o piso da WCAG para ícone).
const MINIMO_NO_AZUL = 3;
const MINIMO_NO_BRANCO = 4.5;

// O contorno do coração, ou nulo quando a cor se sustenta sozinha no fundo.
// Sobre o azul, branco; sobre o branco, um tom mais escuro da própria cor.
export function contornoDoCoracao(cor: string, fundo: FundoDoCoracao): string | null {
  if (fundo === "azul") return contraste(cor, AZUL) < MINIMO_NO_AZUL ? BRANCO : null;
  return contraste(cor, BRANCO) < MINIMO_NO_BRANCO ? escurecer(cor) : null;
}

// A cor misturada com preto em OKLab, com o mínimo de preto que chega ao
// contraste. Preto em OKLab é (0, 0, 0), então misturar é encolher os três
// eixos na mesma medida, e o tom continua sendo o da cor.
function escurecer(cor: string): string {
  const lab = paraOklab(cor);
  const com = (preto: number) => deOklab(lab.map((v) => v * (1 - preto)));
  let falta = 0;
  let sobra = 1;
  for (let i = 0; i < 30; i++) {
    const meio = (falta + sobra) / 2;
    if (contraste(com(meio), BRANCO) >= MINIMO_NO_BRANCO) sobra = meio;
    else falta = meio;
  }
  return com(sobra);
}

// Matrizes do OKLab (Björn Ottosson, https://bottosson.github.io/posts/oklab).
function paraOklab(hex: string): number[] {
  const [r, g, b] = canais(hex).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function deOklab([L, a, b]: number[]): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return (
    "#" +
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
      .map((c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))
      .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255))
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
  );
}

export interface OpcaoDeCor extends CorDeCoracao {
  marcada: boolean;
}

// As opções do seletor, na ordem em que aparecem. O valor é o que o formulário
// envia: vazio, no Sem cor.
export function opcoesDeCor(atual: string | null): OpcaoDeCor[] {
  const minuscula = atual?.toLowerCase();
  const opcoes = PALETA.map((c) => ({ ...c, marcada: c.valor === minuscula }));
  // cor antiga: sem opção própria, nenhuma viria marcada, e salvar o álbum
  // apagaria a cor em silêncio
  if (atual && !opcoes.some((o) => o.marcada)) {
    opcoes.push({ nome: "Cor atual", valor: atual, marcada: true });
  }
  opcoes.push({ nome: "Sem cor", valor: "", marcada: !atual });
  return opcoes;
}
