// Passar de foto com o dedo, na foto aberta. As contas são duas funções puras, e
// criarGesto guarda o começo entre um evento e outro: é ele que o componente usa.

export interface Ponto {
  x: number;
  y: number;
}

// Menos que isto é toque trêmulo, não arrastar.
const DISTANCIA_MINIMA = 40;
// visualViewport.scale: o navegador nem sempre volta ao 1 exato.
const SEM_ZOOM = 1.01;

// Chamada a cada dedo que encosta, com todos os que estão na tela. Um segundo
// dedo é a pessoa ampliando a foto: o arrastar deixa de valer até ela soltar
// tudo e começar de novo.
export function comecoDoGesto(dedos: Ponto[]): Ponto | null {
  return dedos.length === 1 ? dedos[0] : null;
}

// Chamada quando o dedo sai. Só vale com a página sem zoom: ampliada, arrastar é
// passear pela foto.
export function trocaPeloGesto(
  comeco: Ponto | null,
  fim: Ponto,
  escala: number,
): "anterior" | "proxima" | null {
  if (!comeco || escala > SEM_ZOOM) return null;
  const dx = fim.x - comeco.x;
  if (Math.abs(dx) < DISTANCIA_MINIMA) return null;
  if (Math.abs(dx) <= Math.abs(fim.y - comeco.y)) return null;
  return dx < 0 ? "proxima" : "anterior";
}

// O arrastar em andamento. O componente conta o que acontece, e a resposta sai
// quando o dedo sai.
export function criarGesto() {
  let comeco: Ponto | null = null;
  return {
    encostou(dedos: Ponto[]) {
      comeco = comecoDoGesto(dedos);
    },
    // o dedo está na barra de tempo do vídeo, e não passando de foto. O Chrome
    // guarda esse toque nos controles do vídeo; o Safari o entrega também à página
    videoAndou() {
      comeco = null;
    },
    // com outro dedo ainda na tela, não era o arrastar de um dedo só
    soltou(fim: Ponto, ficaram: number, escala: number) {
      const inicio = ficaram === 0 ? comeco : null;
      comeco = null;
      return trocaPeloGesto(inicio, fim, escala);
    },
  };
}
