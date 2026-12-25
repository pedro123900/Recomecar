import type { ComponentProps } from "react";
import { IconeCheck } from "./icones";

// Caixa de marcar: o controle é o do navegador, transparente, e o quadradinho ao
// lado dele é o que aparece.
export function Caixa(doInput: Omit<ComponentProps<"input">, "type" | "className">) {
  return (
    <>
      <input type="checkbox" className="caixa-toque" {...doInput} />
      <span aria-hidden="true" className="caixa">
        <IconeCheck tamanho={16} />
      </span>
    </>
  );
}
