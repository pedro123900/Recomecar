import { useEffect, useRef, type CSSProperties } from "react";
import { Link } from "react-router";
// a capa e a linha do tempo também abrem foto: o foco que a foto aberta dá
// precisa saber, desde já, se a pessoa está usando o teclado
import "~/lib/foco";
import { razaoNaGrade, type ItemGaleria } from "~/lib/galeria";
import { useChegada } from "./chegada";
import { SeloDeVideo } from "./selo-de-video";

// Até este número a grade não monta fileira: cada foto cresce até um limite.
const POUCAS = 3;

// A grade única do site: fileiras de altura igual, só com CSS (app.css, "grade
// em fileiras"). Ocupa a largura de quem a usa. A legenda e o download ficam na
// foto aberta.
// urlItem, quando presente, faz a mídia abrir o lightbox (?foto=id).
// estadoItem vai no estado do histórico desse passo: é a marca que diz que a
// foto foi aberta pela grade, e que o Fechar usa para desfazer o passo (só a
// grade manda; capa e linha do tempo abrem a foto sem marca, de propósito).
// substituirItem troca a URL no lugar: com uma foto já aberta, abrir outra pela
// grade é trocar de foto, não um passo novo.
// emDestaque é para as duas fotos da página do retiro: vêm junto com a página, sem esperar a
// rolagem, e no computador, onde aparecem grandes, são as de 1600px, porque a miniatura de
// 600 ficaria embaçada.
export function GradeFotos({
  itens,
  urlItem,
  estadoItem,
  substituirItem,
  emDestaque,
}: {
  itens: ItemGaleria[];
  urlItem?: (item: ItemGaleria) => string;
  estadoItem?: unknown;
  substituirItem?: boolean;
  emDestaque?: boolean;
}) {
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (lista.current) acertarORitmo(lista.current);
  }, [itens]);

  return (
    <ul ref={lista} className={itens.length > POUCAS ? "grade" : "grade grade-poucas"}>
      {itens.map((item) => (
        <Miniatura
          key={item.id}
          item={item}
          url={urlItem?.(item)}
          estado={estadoItem}
          substituir={substituirItem}
          emDestaque={emDestaque}
        />
      ))}
    </ul>
  );
}

function Miniatura({
  item,
  url,
  estado,
  substituir,
  emDestaque,
}: {
  item: ItemGaleria;
  url?: string;
  estado?: unknown;
  substituir?: boolean;
  emDestaque?: boolean;
}) {
  const { chegada, eventos } = useChegada();
  const imagem = (
    <img
      {...eventos}
      src={item.urlExibicao}
      alt={item.alt}
      width={item.largura}
      height={item.altura}
      loading={emDestaque ? "eager" : "lazy"}
      decoding="async"
    />
  );
  const conteudo = (
    <>
      {emDestaque ? (
        <picture>
          <source media="(min-width: 1024px)" srcSet={item.urlAmpliada} />
          {imagem}
        </picture>
      ) : (
        imagem
      )}
      {/* cada navegador mostra (ou esconde) o texto alternativo de um jeito: o
          site desenha o dele, e o leitor de tela lê só o da imagem */}
      {chegada === "falhou" && (
        <span aria-hidden="true" className="miniatura-alt">
          {item.alt}
        </span>
      )}
      {item.tipo === "video" && <SeloDeVideo duracao={item.duracao} />}
    </>
  );

  return (
    <li
      data-chegada={chegada ?? undefined}
      style={{ "--r": razaoNaGrade(item.largura, item.altura) } as CSSProperties}
    >
      {url ? (
        // data-foto: é por ele que o foco volta à miniatura quando a foto fecha
        <Link
          to={url}
          data-foto={item.id}
          replace={substituir}
          state={estado}
          preventScrollReset
          className="miniatura"
        >
          {conteudo}
        </Link>
      ) : (
        <div className="miniatura">{conteudo}</div>
      )}
    </li>
  );
}

// Todos os fantasmas respiram juntos. Cada animação do CSS conta o tempo de
// quando o elemento dela entrou na página, então os de uma troca de filtro
// sairiam do ritmo dos que já estavam: aqui todos passam a contar do mesmo
// instante, o do primeiro.
let comecoDaRespiracao: CSSNumberish | null = null;

export function acertarORitmo(lista: HTMLElement) {
  const respiracoes = lista.getAnimations({ subtree: true });
  comecoDaRespiracao ??= respiracoes[0]?.startTime ?? document.timeline.currentTime;
  for (const respiracao of respiracoes) respiracao.startTime = comecoDaRespiracao;
}
