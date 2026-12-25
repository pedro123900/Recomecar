import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { acompanharChegada, type Chegada } from "~/lib/chegada";

// "eventos" vai inteiro na <img>.
export function useChegada() {
  const imagem = useRef<HTMLImageElement>(null);
  const [chegada, setChegada] = useState<Chegada>(null);
  const { assumiu, carregou, falhou } = acompanharChegada(setChegada);

  useEffect(() => {
    if (imagem.current) assumiu(imagem.current);
  }, []);

  return {
    chegada,
    eventos: {
      ref: imagem,
      onLoad: (e: SyntheticEvent<HTMLImageElement>) => carregou(e.currentTarget),
      onError: falhou,
    },
  };
}
