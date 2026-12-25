// O que já aconteceu com uma imagem: a miniatura na grade, a miniatura ampliada
// e a foto grande na foto aberta. Nula no HTML do servidor: enquanto o React não
// assume a página, nada depende do JavaScript.
export type Chegada = "esperando" | "pronta" | "falhou" | null;

// O que a conta usa da <img>.
export type Imagem = Pick<HTMLImageElement, "complete" | "naturalWidth" | "decode">;

// O componente conta o que acontece com a imagem, e "mudar" recebe o que mostrar.
export function acompanharChegada(mudar: (chegada: Chegada) => void) {
  // O load diz que a foto foi baixada, e não que ela já pode ser desenhada. Sem
  // esperar por isso, num aparelho lento o lugar ficava vazio entre o fantasma e
  // a foto.
  function carregou(img: Imagem) {
    const pronta = () => mudar("pronta");
    img.decode().then(pronta, pronta);
  }
  return {
    // A foto pode ter chegado, ou falhado, antes de o React assumir a página, e aí
    // onLoad e onError já passaram.
    assumiu(img: Imagem) {
      if (img.complete && img.naturalWidth > 0) carregou(img);
      else if (img.complete) mudar("falhou");
      // a que já começou a aparecer continua à vista: escondê-la agora piscaria
      else if (img.naturalWidth === 0) mudar("esperando");
    },
    carregou,
    falhou: () => mudar("falhou"),
  };
}
