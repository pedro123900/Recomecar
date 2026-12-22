import { type ReactNode, useEffect, useId, useRef } from "react";

// Modal sobre o <dialog> nativo: showModal() prende o foco dentro dele, e o
// Esc fecha (o navegador dispara "close", que cai em aoFechar). O foco inicial
// vai para o primeiro controle, por isso quem usa põe "Cancelar" primeiro.
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  travado = false,
  largura,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  /**
   * Largura útil do modal, para quem precisa dela. Sem ela o modal fica na
   * largura que o navegador dá, que é o de hoje em todos os outros usos.
   */
  largura?: string;
  // O modal que não pode ser fechado enquanto algo acontece (o envio de um
  // lote). O Esc não fecha, e clique fora o <dialog> já ignora por padrão.
  travado?: boolean;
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
      onCancel={(e) => {
        if (travado) e.preventDefault();
      }}
      onClose={() => {
        // Travado, o fechar nunca chega a quem usa: o modal volta. O
        // preventDefault acima não basta, porque o Chrome só deixa impedir o
        // cancel quando houve interação desde o último pedido de fechar, e
        // dois Esc seguidos fecham o <dialog> mesmo assim.
        if (travado) {
          // Só reabre o que continua pedido aberto e ligado ao documento: com
          // "aberto" falso quem fecha é o efeito acima, e reabrir aqui faria
          // os dois brigarem; fora do documento, showModal() lança.
          const d = ref.current;
          if (aberto && d?.isConnected && !d.open) d.showModal();
          return;
        }
        aoFechar();
      }}
      aria-labelledby={idTitulo}
      style={{
        margin: "auto",
        padding: "1rem",
        width: largura,
        maxWidth: largura === undefined ? undefined : "90vw",
      }}
    >
      <h2 id={idTitulo}>{titulo}</h2>
      {children}
    </dialog>
  );
}
