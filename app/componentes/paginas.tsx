import { Link } from "react-router";
import { IconeCaretLeft, IconeCaretRight } from "./icones";

// Anterior, "1 de 2" e Próxima, na página de fotos e na tela de upload. Trocam o
// endereço no lugar e levam ao alto da página. Com uma página só, não aparecem.
export function Paginas({
  pagina,
  paginas,
  url,
  aoTrocar,
}: {
  pagina: number;
  paginas: number;
  url: (pagina: number) => string;
  aoTrocar?: () => void;
}) {
  if (paginas <= 1) return null;
  return (
    <nav aria-label="Páginas" className="paginas">
      {/* na primeira e na última página, o lugar do botão fica vazio */}
      {pagina > 1 ? (
        <Link
          to={url(pagina - 1)}
          replace
          aria-label="Página anterior"
          onClick={aoTrocar}
          className="botao"
        >
          <IconeCaretLeft tamanho={18} />
          Anterior
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}
      <span className="paginas-conta">
        {pagina} de {paginas}
      </span>
      {pagina < paginas ? (
        <Link
          to={url(pagina + 1)}
          replace
          aria-label="Próxima página"
          onClick={aoTrocar}
          className="botao"
        >
          Próxima
          <IconeCaretRight tamanho={18} />
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}
    </nav>
  );
}
