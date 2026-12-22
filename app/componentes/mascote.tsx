import { memo, useEffect, useRef, useState, type RefObject } from "react";
import {
  alvoDoMascote,
  avancar,
  estadoInicial,
  LADO,
  limiteDaBarra,
  mascoteVisivel,
  poseParada,
  TIRAS,
  type EstadoDoMascote,
  type Tira,
} from "~/lib/mascote";

// O mascote em pixel art que caminha sobre a barra do modal de envio: única
// animação decorativa do site, exceção ao DESIGN.md decidida pelo Pedro em
// 20/12/2026. Aqui só o relógio e o desenho; a conta inteira está em
// ~/lib/mascote, que é onde ela se testa.
//
// Nada daqui re-renderiza o modal: o quadro e a posição são escritos direto no
// style do elemento, por ref, dentro de um requestAnimationFrame. O lote pode
// ter centenas de arquivos, e a lista "Arquivo por arquivo" tem uma linha por
// arquivo — re-renderizar isso a cada quadro é o que esta escrita evita.

function useNoComputador(): boolean {
  const [vale, setVale] = useState(
    () => typeof window !== "undefined" && mascoteVisivel(window.innerWidth),
  );
  useEffect(() => {
    const ouvir = () => setVale(mascoteVisivel(window.innerWidth));
    ouvir();
    window.addEventListener("resize", ouvir);
    return () => window.removeEventListener("resize", ouvir);
  }, []);
  return vale;
}

function useMovimentoReduzido(): boolean {
  const [vale, setVale] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ouvir = () => setVale(mq.matches);
    ouvir();
    mq.addEventListener("change", ouvir);
    return () => mq.removeEventListener("change", ouvir);
  }, []);
  return vale;
}

type Desenho = { tira: Tira; quadro: number; x: number };

/**
 * Escreve o quadro e a posição no elemento, e devolve o que escreveu. O
 * requestAnimationFrame chega ~60 vezes por segundo, e o quadro mais longo da
 * arte dura 1 s: passando o desenho anterior, a maioria das chamadas não toca
 * no DOM.
 */
function desenhar(
  no: HTMLDivElement,
  tira: Tira,
  quadro: number,
  x: number,
  anterior: Desenho | null = null,
): Desenho {
  const atual: Desenho = { tira, quadro, x: Math.round(x) };
  if (
    anterior !== null &&
    anterior.tira === atual.tira &&
    anterior.quadro === atual.quadro &&
    anterior.x === atual.x
  ) {
    return anterior;
  }
  const { arquivo, quadros } = TIRAS[tira];
  no.style.backgroundImage = `url("${arquivo}")`;
  no.style.backgroundSize = `${quadros * LADO}px ${LADO}px`;
  // o quadro N da tira começa no x = 32 * (N - 1) da arte, ampliado 3x
  no.style.backgroundPositionX = `${-(quadro - 1) * LADO}px`;
  // px inteiro: meio pixel borraria a arte mesmo com image-rendering
  no.style.transform = `translateX(${atual.x}px)`;
  no.style.visibility = "visible";
  return atual;
}

export const Mascote = memo(function Mascote({
  barra,
  fracao,
  terminou,
  temFalha,
}: {
  /** a barra sobre a qual ele anda; a largura dela é o limite do passeio */
  barra: RefObject<HTMLProgressElement | null>;
  /** valor / máximo do progresso do envio, entre 0 e 1 */
  fracao: number;
  terminou: boolean;
  temFalha: boolean;
}) {
  const noComputador = useNoComputador();
  const movimentoReduzido = useMovimentoReduzido();
  const no = useRef<HTMLDivElement>(null);

  // o rAF lê daqui, para não precisar reassinar a cada progresso do envio
  const agora = useRef({ fracao, terminou, temFalha });
  agora.current = { fracao, terminou, temFalha };

  // As cinco tiras entram no cache assim que o modal abre: sem isso, a
  // primeira troca de tira (caminhada -> espera, espera -> virar) pisca.
  useEffect(() => {
    if (!noComputador) return;
    const imagens = Object.values(TIRAS).map((t) => {
      const img = new Image();
      img.src = t.arquivo;
      return img;
    });
    return () => {
      // soltar o src cancela o download que ainda estiver em curso
      imagens.forEach((img) => {
        img.src = "";
      });
    };
  }, [noComputador]);

  // Movimento reduzido: nenhum relógio roda. Ele nem é desenhado durante o
  // envio, e no fim aparece só a pose final, parada na ponta da barra. Este
  // efeito depende de `terminou` e `temFalha` de propósito: sem relógio, é a
  // mudança deles que precisa redesenhar.
  useEffect(() => {
    const alvo = barra.current;
    const elemento = no.current;
    if (!noComputador || !movimentoReduzido || !alvo || !elemento) return;

    const parado = () => {
      if (!terminou) {
        elemento.style.visibility = "hidden";
        return;
      }
      const pose = poseParada(temFalha);
      desenhar(elemento, pose.tira, pose.quadro, alvoDoMascote(agora.current.fracao, alvo.clientWidth));
    };
    parado();
    const observador = new ResizeObserver(parado);
    observador.observe(alvo);
    return () => observador.disconnect();
  }, [barra, noComputador, movimentoReduzido, terminou, temFalha]);

  // A caminhada. As dependências não incluem `terminou` nem `temFalha` de
  // propósito: o laço lê os dois do ref a cada quadro, e remontar o efeito
  // quando a primeira falha entra no lote zeraria o estado, jogando o mascote
  // de volta para o começo da barra no meio do envio.
  useEffect(() => {
    const alvo = barra.current;
    const elemento = no.current;
    if (!noComputador || movimentoReduzido || !alvo || !elemento) return;

    let largura = alvo.clientWidth;
    const observador = new ResizeObserver(() => {
      largura = alvo.clientWidth;
    });
    observador.observe(alvo);

    let pedido = 0;
    let estado: EstadoDoMascote | null = null;
    let ultimo: Desenho | null = null;
    const passo = (tempo: number) => {
      const { fracao, terminou, temFalha } = agora.current;
      estado =
        estado === null
          ? estadoInicial(tempo)
          : avancar(estado, {
              agora: tempo,
              alvo: alvoDoMascote(fracao, largura),
              limite: limiteDaBarra(largura),
              terminou,
              temFalha,
            });
      ultimo = desenhar(elemento, estado.tira, estado.quadro, estado.x, ultimo);
      pedido = requestAnimationFrame(passo);
    };
    pedido = requestAnimationFrame(passo);

    return () => {
      cancelAnimationFrame(pedido);
      observador.disconnect();
    };
  }, [barra, noComputador, movimentoReduzido]);

  // Abaixo de 768 px ele não existe: nem elemento, nem faixa reservada, nem
  // relógio nenhum.
  if (!noComputador) return null;

  return (
    // A faixa reserva a altura desde que o modal abre, inclusive em movimento
    // reduzido, para nada saltar quando ele aparece.
    <div aria-hidden="true" className="relative select-none" style={{ height: LADO }}>
      <div
        ref={no}
        style={{
          position: "absolute",
          left: 0,
          bottom: 0,
          width: LADO,
          height: LADO,
          backgroundRepeat: "no-repeat",
          imageRendering: "pixelated",
          pointerEvents: "none",
          visibility: "hidden",
        }}
      />
    </div>
  );
});
