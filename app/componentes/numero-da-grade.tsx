import type { CSSProperties } from "react";
import { numeroDaGrade } from "~/lib/topo-da-grade";

// O número é o título da página de fotos: a contagem do que está na tela, que muda a
// cada escolha. O tamanho já vem pronto do servidor, para ele não mudar depois de
// aparecer (numeroDaGrade). O leitor de tela lê uma frase só, no lugar das três partes,
// e avisa quando ela muda.
export function NumeroDaGrade({
  fotos,
  videos,
  esperando,
}: {
  fotos: number;
  videos: number;
  esperando: boolean;
}) {
  const { numero, palavra, resto, mil, tamanho, frase } = numeroDaGrade(fotos, videos);
  return (
    <h1
      aria-live="polite"
      data-mil={mil || undefined}
      data-esperando={esperando || undefined}
      className="numero troca"
      style={{ "--numero": tamanho } as CSSProperties}
    >
      <span className="sr-only">{frase}</span>
      <span aria-hidden="true" className="numero-algarismos">
        {numero}
      </span>
      <span aria-hidden="true" className="numero-legenda">
        {palavra}
        {resto && <span>{resto}</span>}
      </span>
    </h1>
  );
}
