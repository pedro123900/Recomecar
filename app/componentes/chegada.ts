import { useEffect, useRef, useState, type SyntheticEvent } from "react";

// O que já aconteceu com uma imagem: a miniatura na grade, a miniatura ampliada
// e a foto grande na foto aberta. Nula no HTML do servidor: enquanto o React não
// assume a página, nada depende do JavaScript.
export type Chegada = "esperando" | "pronta" | "falhou" | null;

// "eventos" vai inteiro na <img>.
export function useChegada() {
  const imagem = useRef<HTMLImageElement>(null);
  const [chegada, setChegada] = useState<Chegada>(null);

  // O load diz que a foto foi baixada, e não que ela já pode ser desenhada. Sem
  // esperar por isso, num aparelho lento o lugar ficava vazio entre o fantasma e
  // a foto.
  function mostrar(img: HTMLImageElement) {
    const pronta = () => setChegada("pronta");
    img.decode().then(pronta, pronta);
  }

  // A foto pode ter chegado, ou falhado, antes de o React assumir a página, e aí
  // onLoad e onError já passaram.
  useEffect(() => {
    const img = imagem.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) mostrar(img);
    else if (img.complete) setChegada("falhou");
    // a que já começou a aparecer continua à vista: escondê-la agora piscaria
    else if (img.naturalWidth === 0) setChegada("esperando");
  }, []);

  return {
    chegada,
    eventos: {
      ref: imagem,
      onLoad: (e: SyntheticEvent<HTMLImageElement>) => mostrar(e.currentTarget),
      onError: () => setChegada("falhou"),
    },
  };
}
