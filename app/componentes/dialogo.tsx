import { type ReactNode, useEffect, useId, useRef } from "react";

// Modal sobre o <dialog> nativo: showModal() prende o foco dentro dele, e o
// Esc fecha (o navegador dispara "close", que cai em aoFechar). O foco inicial
// vai para o primeiro controle, por isso quem usa põe "Cancelar" primeiro.
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);

  return (
    // margin auto devolve a centralização padrão do navegador, que a
    // camada-base do CSS zera. A identidade visual vem depois (DESIGN.md).
    <dialog
      ref={ref}
      onClose={aoFechar}
      aria-labelledby={idTitulo}
      style={{ margin: "auto", padding: "1rem" }}
    >
      <h2 id={idTitulo}>{titulo}</h2>
      {children}
    </dialog>
  );
}
