import { useId, type ComponentProps, type CSSProperties } from "react";
import { IconeCaretDown } from "./icones";

// Campo de escolher: o select do navegador, com o contorno e a seta do site. A
// largura vale só no computador; no celular ele ocupa a de quem o usa. O nome vai por
// `for`: um label em volta do select levaria todas as opções junto. Sem rótulo à
// vista, quem usa manda o aria-label.
export function Campo({
  rotulo,
  largura,
  ...doSelect
}: { rotulo?: string; largura?: number } & Omit<ComponentProps<"select">, "id">) {
  const id = useId();
  return (
    <div className="campo">
      {rotulo && <label htmlFor={id}>{rotulo}</label>}
      <span
        className="campo-caixa"
        style={largura ? ({ "--largura": `${largura}px` } as CSSProperties) : undefined}
      >
        <select {...doSelect} id={id} />
        <IconeCaretDown tamanho={16} />
      </span>
    </div>
  );
}
