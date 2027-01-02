import { useLayoutEffect, useRef } from "react";

// O caminho que a frase de um problema dá: entrar de novo quando o login do admin vence, ou a lista
// quando a edição sumiu. Abre em outra aba do navegador: o lote, o que está marcado e o que foi
// digitado só existem na memória desta. Ele sai da tela com a frase, e quem estava nele pelo teclado
// recomeçaria do alto da página: quem usa é avisado antes.
export function LinkEmOutraAba({
  para,
  rotulo,
  className,
  aoSairComOFoco,
}: {
  para: string;
  rotulo: string;
  className: string;
  aoSairComOFoco: () => void;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const este = link.current;
    return () => {
      if (este !== null && este === document.activeElement) aoSairComOFoco();
    };
  }, [aoSairComOFoco]);
  return (
    <a ref={link} href={para} target="_blank" className={className}>
      {rotulo}
    </a>
  );
}
