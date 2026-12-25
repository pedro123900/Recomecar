import { Link } from "react-router";
import { IconeArrowLeft } from "./icones";

// O link de voltar das telas públicas: o ícone e o nome do destino sublinhado.
export function LinkDeVoltar({ para, destino }: { para: string; destino: string }) {
  return (
    <Link to={para} className="voltar">
      <IconeArrowLeft tamanho={18} />
      <span>{destino}</span>
    </Link>
  );
}
