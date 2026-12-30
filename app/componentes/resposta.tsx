import type { ReactNode } from "react";

// Uma das respostas de uma pergunta: o rádio do navegador, com a aparência do site, e a
// linha inteira de toque.
export function Resposta({
  grupo,
  marcada,
  aoEscolher,
  children,
}: {
  // o mesmo em todas as respostas da pergunta
  grupo: string;
  marcada: boolean;
  aoEscolher: () => void;
  children: ReactNode;
}) {
  return (
    <label className="resposta">
      <input type="radio" name={grupo} checked={marcada} onChange={aoEscolher} />
      <span>{children}</span>
    </label>
  );
}
