import { useEffect, useRef, type CSSProperties, type ReactNode, type Touch } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { levarOFoco } from "~/lib/foco";
import { criarTravaDoVoltar, type AcaoDeFechar, type ItemGaleria } from "~/lib/galeria";
import { criarGesto, type Ponto } from "~/lib/gesto";
import { useChegada } from "./chegada";
import { IconeCaretLeft, IconeCaretRight, IconeDownloadSimple, IconeX } from "./icones";

// A foto aberta (?foto=<id>), por cima da grade: a versão de 1600px, ou o player
// do vídeo, a legenda e o download do original. Navegação pelas setas da tela e
// do teclado e com o dedo; Esc fecha. As URLs de anterior e próxima preservam os
// filtros da grade.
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
  const gesto = useRef(criarGesto()).current;
  // um voltar só por passo: Esc e Fechar repetidos antes de a rota mudar não
  // podem tirar a pessoa da grade (a trava solta quando a rota muda)
  const trava = useRef(criarTravaDoVoltar()).current;
  useEffect(() => trava.soltar(), [key, trava]);
  // o foco entra no lightbox ao abrir: a página atrás fica inert (rota), e o
  // teclado não pode ficar num elemento que não responde mais
  const fecharRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (fecharRef.current) levarOFoco(fecharRef.current);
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

  // Na primeira e na última foto o lugar da seta que falta continua reservado,
  // para o botão do meio não mudar de lugar.
  const seta = (url: string | null, nome: string, lugar: string, icone: ReactNode) =>
    url ? (
      <Link
        to={url}
        replace
        state={estado}
        preventScrollReset
        onClick={(e) => {
          if (trava.presa()) e.preventDefault();
        }}
        aria-label={nome}
        className={`botao botao-redondo ${lugar}`}
      >
        {icone}
      </Link>
    ) : (
      <span aria-hidden="true" className={`botao botao-redondo ${lugar} invisible`} />
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.alt}
      className="aberta"
      onTouchStart={(e) => gesto.encostou(Array.from(e.touches, ponto))}
      // evento de vídeo não sobe até aqui: só a fase de captura o vê
      onSeekingCapture={gesto.videoAndou}
      onTouchEnd={(e) => {
        const troca = gesto.soltou(
          ponto(e.changedTouches[0]),
          e.touches.length,
          window.visualViewport?.scale ?? 1,
        );
        const destino = troca && (troca === "anterior" ? urlAnterior : urlProxima);
        if (destino)
          trava.trocar(() =>
            navigate(destino, { replace: true, state: estado, preventScrollReset: true }),
          );
      }}
    >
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
        className="aberta-fechar"
      >
        <IconeX tamanho={20} />
        <span className="aberta-rotulo">Fechar</span>
      </Link>
      {/* a key é do quadro, e não da foto aberta inteira: assim a foto anterior
          nunca fica no lugar da nova, e o foco não pula a cada troca */}
      <Quadro key={item.id} item={item} />
      <p className="aberta-legenda">{item.legenda}</p>
      <div className="aberta-acoes">
        {seta(urlAnterior, "Foto anterior", "aberta-anterior", <IconeCaretLeft tamanho={20} />)}
        <a href={item.urlDownload} className="botao botao-cheio aberta-baixar">
          <IconeDownloadSimple tamanho={20} />
          <span className="aberta-rotulo">
            {item.tipo === "video" ? "Baixar vídeo" : "Baixar foto"}
          </span>
        </a>
        {seta(urlProxima, "Próxima foto", "aberta-proxima", <IconeCaretRight tamanho={20} />)}
      </div>
    </div>
  );
}

const ponto = (toque: Touch): Ponto => ({ x: toque.clientX, y: toque.clientY });

// A miniatura que a grade já carregou aparece ampliada na hora, no lugar e no
// tamanho da foto, e a versão grande (ou o pôster do vídeo) entra por cima, de
// uma vez. Enquanto nem a miniatura chegou, fica o fantasma da grade; se a grande
// falhar, fica a miniatura.
function Quadro({ item }: { item: ItemGaleria }) {
  const miniatura = useChegada();
  const grande = useChegada();
  const video = item.tipo === "video";
  const temImagem = miniatura.chegada === "pronta" || grande.chegada === "pronta";
  const falhou =
    miniatura.chegada === "falhou" && (video || grande.chegada === "falhou");
  return (
    <div className="palco">
      <div
        className="quadro"
        data-chegada={temImagem ? "pronta" : falhou ? "falhou" : undefined}
        style={
          {
            "--r": item.largura / item.altura,
            "--l": `${item.largura}px`,
          } as CSSProperties
        }
      >
        <img
          {...miniatura.eventos}
          src={item.urlExibicao}
          alt=""
          decoding="sync"
          data-chegada={miniatura.chegada ?? undefined}
          className="quadro-miniatura"
        />
        {falhou && !temImagem && (
          <span aria-hidden="true" className="miniatura-alt">
            {item.alt}
          </span>
        )}
        {video ? (
          <video
            controls
            poster={item.urlPoster ?? undefined}
            src={item.urlAmpliada}
            className="quadro-midia"
          >
            <track kind="captions" />
          </video>
        ) : (
          <img
            {...grande.eventos}
            src={item.urlAmpliada}
            alt={item.alt}
            decoding="async"
            data-chegada={grande.chegada ?? undefined}
            className="quadro-midia quadro-foto"
          />
        )}
      </div>
    </div>
  );
}
