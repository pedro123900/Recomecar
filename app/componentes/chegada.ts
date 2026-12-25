import { useEffect, useRef, useState } from "react";
import { acompanharChegada, type Chegada } from "~/lib/chegada";

// "eventos" vai inteiro na <img>.
export function useChegada() {
  const imagem = useRef<HTMLImageElement>(null);
  const [chegada, setChegada] = useState<Chegada>(null);
  const { assumiu, eventos } = acompanharChegada(imagem, setChegada);
  useEffect(assumiu, []);
  return { chegada, eventos };
}
