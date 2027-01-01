import { type ReactNode, useEffect, useId, useRef } from "react";
import { levarOFoco, tirarOAnelDoMouse } from "~/lib/foco";

// Modal sobre o <dialog> nativo: showModal() prende o foco dentro dele, e o
// Esc fecha (o navegador dispara "close", que cai em aoFechar). O foco inicial
// vai para o primeiro controle, por isso quem usa põe "Cancelar" primeiro.
export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  travado = false,
  aoTentarFechar,
  largura,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  /**
   * Largura do modal, para quem precisa de outra. Sem ela são os 480px do
   * app.css. Nos dois casos, no máximo 90% da tela.
   */
  largura?: string;
  // O modal que não pode ser fechado enquanto algo acontece (o envio de um
  // lote). O Esc não fecha, e clique fora o <dialog> já ignora por padrão.
  travado?: boolean;
  // A pessoa tentou fechar o que está travado, com o Esc ou, no Chrome do Android, com o gesto
  // de voltar, que chega aqui como um Esc.
  aoTentarFechar?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // onde a pessoa está, para devolver ao modal que volta
  const comOFoco = useRef<HTMLElement>(null);
  const idTitulo = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) {
      dialogo.showModal();
      tirarOAnelDoMouse();
    }
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      onFocus={(e) => {
        comOFoco.current = e.target;
      }}
      onCancel={(e) => {
        if (!travado) return;
        e.preventDefault();
        aoTentarFechar?.();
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
          if (aberto && d?.isConnected && !d.open) {
            // o showModal() leva o foco para o primeiro controle
            const onde = comOFoco.current;
            d.showModal();
            if (onde?.isConnected) levarOFoco(onde, { preventScroll: true });
            aoTentarFechar?.();
          }
          return;
        }
        aoFechar();
      }}
      aria-labelledby={idTitulo}
      className="janela"
      style={{ width: largura }}
    >
      <h2 id={idTitulo}>{titulo}</h2>
      {children}
    </dialog>
  );
}
