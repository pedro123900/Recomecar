// O que já aconteceu com uma imagem: a miniatura na grade, a miniatura ampliada
// e a foto grande na foto aberta. Nula no HTML do servidor: enquanto o React não
// assume a página, nada depende do JavaScript.
export type Chegada = "esperando" | "pronta" | "falhou" | null;

// O que a conta usa da <img>.
export type Imagem = Pick<HTMLImageElement, "complete" | "naturalWidth" | "decode">;

// O componente entrega o lugar da imagem, e "mudar" recebe o que mostrar.
export function acompanharChegada<I extends Imagem>(
  ref: { current: I | null },
  mudar: (chegada: Chegada) => void,
) {
  // O load diz que a foto foi baixada, e não que ela já pode ser desenhada. Sem
  // esperar por isso, num aparelho lento o lugar ficava vazio entre o fantasma e
  // a foto.
  // A que o navegador recusa também fica pronta: sair da página no meio do preparo
  // já é recusa, e na volta uma foto boa estaria escondida. Em troca, um arquivo
  // estragado que chegue até aqui deixa o lugar vazio, sem o texto.
  function carregou(img: Imagem) {
    const pronta = () => mudar("pronta");
    img.decode().then(pronta, pronta);
  }
  return {
    // A foto pode ter chegado, ou falhado, antes de o React assumir a página, e aí
    // onLoad e onError já passaram.
    assumiu() {
      const img = ref.current;
      if (!img) return;
      if (img.complete && img.naturalWidth > 0) carregou(img);
      else if (img.complete) mudar("falhou");
      // a que já começou a aparecer continua à vista: escondê-la agora piscaria
      else if (img.naturalWidth === 0) mudar("esperando");
    },
    eventos: {
      ref,
      onLoad: (e: { currentTarget: Imagem }) => carregou(e.currentTarget),
      onError: () => mudar("falhou"),
    },
  };
}
