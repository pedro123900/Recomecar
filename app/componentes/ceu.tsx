import { Link } from "react-router";
import ceuCelularAvif from "~/imagens/ceu-celular.avif";
import ceuCelularWebp from "~/imagens/ceu-celular.webp";
import ceuComputadorAvif from "~/imagens/ceu-computador.avif";
import ceuComputadorWebp from "~/imagens/ceu-computador.webp";
import logoAvif from "~/imagens/logo-branco.avif";
import logoWebp from "~/imagens/logo-branco.webp";

// O fim da página de fotos e da linha do tempo: o branco se desfaz em nuvens e vira o azul da
// home, com o logo, que leva para o início. As imagens são feitas com a nuvem.png do Tuti
// (DESIGN.md, "Peças de produção"). O WebP é para o navegador que não abre AVIF, como o
// Safari do iOS 15.
export function Ceu() {
  return (
    <footer data-fundo="azul" className="ceu">
      <picture>
        <source media="(min-width: 600px)" type="image/avif" srcSet={ceuComputadorAvif} />
        <source media="(min-width: 600px)" srcSet={ceuComputadorWebp} />
        <source type="image/avif" srcSet={ceuCelularAvif} />
        <img loading="lazy" decoding="async" src={ceuCelularWebp} alt="" />
      </picture>
      <Link to="/" aria-label="Início">
        <picture>
          <source type="image/avif" srcSet={logoAvif} />
          <img
            loading="lazy"
            decoding="async"
            src={logoWebp}
            alt=""
            width={636}
            height={205}
          />
        </picture>
      </Link>
    </footer>
  );
}
