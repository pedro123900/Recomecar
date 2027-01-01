import { useLayoutEffect, useRef } from "react";

// O caminho para entrar de novo quando o login do admin vence. Abre em outra aba do navegador:
// o lote e o que está marcado só existem na memória desta. Ele sai da tela com a frase, e quem
// estava nele pelo teclado recomeçaria do alto da página: quem usa é avisado antes.
export function LinkDoLogin({
  para,
  className,
  aoSairComOFoco,
}: {
  para: string;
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
      Abrir o login
    </a>
  );
}
