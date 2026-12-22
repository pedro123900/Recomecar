import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { criarTravaDoVoltar, type AcaoDeFechar, type ItemGaleria } from "~/lib/galeria";

// Lightbox da grade (?foto=<id>): média 1600 para fotos, player para vídeos,
// download do original. Navegação por botões, setas do teclado e swipe;
// Esc fecha. URLs de anterior/próximo preservam os filtros da grade.
//
// Histórico (decisão do Pedro em 21/12/2026): trocar de foto NÃO cria passo, e
// leva adiante o estado do passo em que a foto foi aberta, senão a primeira
// troca apagaria a marca e o Fechar passaria a somar um passo. Fechar desfaz o
// passo quando a foto foi aberta pela grade nesta aba (acaoFechar "voltar"),
// e senão troca a URL no lugar, mostrando a grade. O Fechar continua sendo um
// link com href de verdade: o clique é só interceptado, então sem JavaScript,
// no meio do botão ou com Ctrl, ele continua navegando.
export function Lightbox({
  item,
  urlFechar,
  urlAnterior,
  urlProxima,
  acaoFechar,
  estado,
}: {
  item: ItemGaleria;
  urlFechar: string;
  urlAnterior: string | null;
  urlProxima: string | null;
  acaoFechar: AcaoDeFechar;
  estado?: unknown;
}) {
  const navigate = useNavigate();
  const { key } = useLocation();
  const toqueX = useRef<number | null>(null);
  // um voltar só por passo: Esc e Fechar repetidos antes de a rota mudar não
  // podem tirar a pessoa da grade (a trava solta quando a rota muda)
  const trava = useRef(criarTravaDoVoltar()).current;
  useEffect(() => trava.soltar(), [key, trava]);
  // o foco entra no lightbox ao abrir: a página atrás fica inert (rota), e o
  // teclado não pode ficar num elemento que não responde mais
  const fecharRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    fecharRef.current?.focus();
  }, []);

  useEffect(() => {
    const fechar = () => {
      if (acaoFechar === "voltar") trava.voltar(() => navigate(-1));
      else navigate(urlFechar, { replace: true, preventScrollReset: true });
    };
    // com o voltar pendente a troca é barrada: ela substituiria a entrada da grade
    const trocarDeFoto = (destino: string) =>
      trava.trocar(() =>
        navigate(destino, { replace: true, state: estado, preventScrollReset: true }),
      );
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
      if (e.key === "ArrowLeft" && urlAnterior) trocarDeFoto(urlAnterior);
      if (e.key === "ArrowRight" && urlProxima) trocarDeFoto(urlProxima);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [navigate, urlFechar, urlAnterior, urlProxima, acaoFechar, estado, trava]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.alt}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      onTouchStart={(e) => {
        toqueX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (toqueX.current === null) return;
        const delta = e.changedTouches[0].clientX - toqueX.current;
        toqueX.current = null;
        if (Math.abs(delta) < 40) return;
        const destino = delta > 0 ? urlAnterior : urlProxima;
        if (destino)
          trava.trocar(() =>
            navigate(destino, { replace: true, state: estado, preventScrollReset: true }),
          );
      }}
    >
      <div className="flex items-center justify-between gap-2 p-3">
        <Link
          ref={fecharRef}
          to={urlFechar}
          replace={acaoFechar === "substituir"}
          preventScrollReset
          onClick={(e) => {
            // clique com modificador ou do botão do meio abre em outra aba:
            // deixa o link ser link
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
              return;
            if (acaoFechar !== "voltar") return;
            e.preventDefault();
            trava.voltar(() => navigate(-1));
          }}
          className="underline"
        >
          Fechar
        </Link>
        <a href={item.urlDownload} className="underline">
          Baixar original
        </a>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-2">
        {item.tipo === "video" ? (
          <video
            controls
            poster={item.urlExibicao}
            src={item.urlAmpliada}
            className="max-h-full max-w-full"
          >
            <track kind="captions" />
          </video>
        ) : (
          <img
            src={item.urlAmpliada}
            alt={item.alt}
            className="max-h-full max-w-full object-contain"
          />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 p-3">
        {urlAnterior ? (
          <Link
            to={urlAnterior}
            replace
            state={estado}
            preventScrollReset
            onClick={(e) => {
              if (trava.presa()) e.preventDefault();
            }}
            className="underline"
          >
            ← Anterior
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="text-sm">{item.legenda}</span>
        {urlProxima ? (
          <Link
            to={urlProxima}
            replace
            state={estado}
            preventScrollReset
            onClick={(e) => {
              if (trava.presa()) e.preventDefault();
            }}
            className="underline"
          >
            Próxima →
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
