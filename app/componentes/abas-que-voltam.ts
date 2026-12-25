import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useLocation } from "react-router";
import {
  NO_LUGAR,
  aoChegar,
  aoMudarDeAltura,
  aoRolar,
  type Escolha,
} from "~/lib/abas-que-voltam";

// As abas que voltam ao alto da tela quando a pessoa sobe. Quando elas aparecem e somem
// é decisão de lib/abas-que-voltam.ts. Aqui fica o que precisa da página de verdade:
// medir, prender (o data-presas, que no app.css é position: sticky) e as rolagens que a
// própria página faz por causa delas.

const CELULAR_EM_PE = "(max-width: 767px) and (min-height: 500px)";
// presas, elas ficam a 6px do alto (o top, no app.css), e têm 1px de linha embaixo
const RESPIRO = 6;
const LINHA = 1;
// no iPhone, ampliar com a pinça muda a rolagem sem a pessoa ter rolado
const SEM_ZOOM = 1.01;

interface Pecas {
  // sem altura, logo antes das abas: presas, elas mesmas não dizem onde ficam na página
  lugar: RefObject<HTMLDivElement | null>;
  abas: RefObject<HTMLElement | null>;
  // logo depois delas, a área branca, que vai até o céu
  branco: RefObject<HTMLDivElement | null>;
  // e, dentro dela, tudo o que muda com o filtro
  fotos: RefObject<HTMLDivElement | null>;
}

// "endereco" é o dos filtros das fotos que estão na página, e "pagina", qual das páginas
// delas.
export function useAbasQueVoltam(endereco: string, pagina: number) {
  const lugar = useRef<HTMLDivElement>(null);
  const abas = useRef<HTMLElement>(null);
  const branco = useRef<HTMLDivElement>(null);
  const fotos = useRef<HTMLDivElement>(null);
  const [controle] = useState(() => criarControle({ lugar, abas, branco, fotos }));
  const { key } = useLocation();

  useEffect(() => controle.ouvir(), [controle]);

  // a cada desenho, e antes de ele aparecer: as abas podem ter mudado de altura
  useLayoutEffect(() => {
    controle.desenhou(key, endereco, pagina);
  });

  return { lugar, abas, branco, fotos, tocou: controle.tocou };
}

function criarControle({ lugar, abas, branco, fotos }: Pecas) {
  let rolagem = NO_LUGAR;
  // Só conta a rolagem da pessoa. Fechar a foto, restaurar a rolagem e levar o foco
  // também rolam a página, e às vezes em dois passos: depois de uma navegação ou de um
  // foco, nada conta até a pessoa encostar na tela, na roda do mouse ou no teclado.
  let daPessoa = false;
  let peloTeclado = false;
  let saindo: Animation | null = null;
  // o passo do histórico, o endereço e a página do último desenho
  let passo = "";
  let naTela = "";
  let paginaNaTela = 0;
  let escolha: Escolha | null = null;
  // do lugar das abas até as fotos
  let distancia = 0;

  const caixa = (peca: RefObject<HTMLElement | null>) =>
    peca.current?.getBoundingClientRect() ?? new DOMRect();
  const ondeFicam = () => Math.max(0, caixa(lugar).top + window.scrollY - RESPIRO);
  const fimDaPagina = () => document.documentElement.scrollHeight - window.innerHeight;
  const medirDistancia = () => (distancia = caixa(fotos).top - caixa(lugar).top);
  const miniaturaComFoco = () =>
    fotos.current?.contains(document.activeElement) ? document.activeElement : null;

  function conferir(contar: boolean) {
    const ficam = ondeFicam();
    rolagem = aoRolar(rolagem, {
      rolagem: window.scrollY,
      lugar: ficam,
      fim: fimDaPagina(),
      // a miniatura com o foco do teclado nunca fica escondida atrás delas
      podem:
        window.matchMedia(CELULAR_EM_PE).matches && !(peloTeclado && miniaturaComFoco()),
      daPessoa: contar,
    });
    mostrar(contar ? rolagem.rolagem - ficam : 0);
  }

  // "longe" é quanto o alto da tela está longe do lugar delas. Elas deslizam para fora da
  // tela, ou só até o lugar delas, se ele ainda está à vista: assim nada pisca. Zero é
  // sem deslizar: elas já estão no lugar, ou quem rolou foi a página.
  function mostrar(longe: number) {
    const peca = abas.current;
    if (!peca) return;
    const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const desliza = longe > 0 && !calmo;
    if (rolagem.presas || !desliza) {
      saindo?.cancel();
      saindo = null;
    }
    if (rolagem.presas === peca.hasAttribute("data-presas") || saindo) return;
    if (!desliza) {
      peca.toggleAttribute("data-presas", rolagem.presas);
      return;
    }
    const anda = Math.min(longe, peca.offsetHeight + RESPIRO + LINHA);
    const fora = { transform: `translateY(-${anda}px)` };
    if (rolagem.presas) {
      peca.setAttribute("data-presas", "");
      const easing = "cubic-bezier(0.2, 0.8, 0.3, 1)";
      peca.animate([fora, { transform: "none" }], { duration: 200, easing });
      return;
    }
    // só com o fim, a saída parte de onde elas estão, mesmo no meio da entrada
    saindo = peca.animate([fora], { duration: 160, easing: "ease-in" });
    saindo.onfinish = () => {
      peca.removeAttribute("data-presas");
      saindo = null;
    };
  }

  // Rolagem feita pela página. Com poucas fotos ela pode ser curta demais para chegar até
  // lá, e aí a área branca cresce o que falta. A conta recomeça na hora, senão o evento
  // que chega depois pareceria a pessoa descendo, e elas sumiriam assim que Extras abrisse.
  function rolar(para: number) {
    const falta = para - fimDaPagina();
    if (falta > 0 && branco.current)
      branco.current.style.minHeight = `${branco.current.offsetHeight + falta}px`;
    window.scrollTo(0, para);
    conferir(false);
  }

  return {
    ouvir() {
      const ouvinte = new AbortController();
      const { signal } = ouvinte;
      const antesDeTodos = { signal, capture: true, passive: true };
      const comODedo = () => {
        daPessoa = true;
        peloTeclado = false;
      };
      window.addEventListener("touchstart", comODedo, antesDeTodos);
      window.addEventListener("pointerdown", comODedo, antesDeTodos);
      window.addEventListener("wheel", () => (daPessoa = true), antesDeTodos);
      window.addEventListener(
        "keydown",
        () => {
          daPessoa = true;
          peloTeclado = true;
        },
        antesDeTodos,
      );
      window.addEventListener(
        "focusin",
        () => {
          daPessoa = false;
          // ao fechar a foto com o dedo, elas só saem se a miniatura ficou atrás delas
          const miniatura = miniaturaComFoco()?.getBoundingClientRect();
          if (miniatura && (miniatura.top + miniatura.bottom) / 2 < caixa(abas).bottom)
            rolagem = { ...rolagem, presas: false };
          conferir(false);
        },
        { signal },
      );
      window.addEventListener(
        "scroll",
        () =>
          conferir(
            daPessoa &&
              !fotos.current?.closest("[inert]") &&
              (window.visualViewport?.scale ?? 1) <= SEM_ZOOM,
          ),
        { signal, passive: true },
      );
      // girar o celular refaz as fileiras, e a rolagem muda sozinha
      let largura = window.innerWidth;
      window.addEventListener(
        "resize",
        () => {
          if (window.innerWidth === largura) return;
          largura = window.innerWidth;
          daPessoa = false;
          medirDistancia();
          conferir(false);
        },
        { signal },
      );
      // dividir a tela muda só a altura, e a barra do navegador também: aqui conta só a
      // altura em que elas deixam de poder voltar
      window
        .matchMedia(CELULAR_EM_PE)
        .addEventListener("change", () => conferir(false), { signal });
      conferir(false);
      return () => ouvinte.abort();
    },

    // "endereco" é para onde o toque leva; nulo se ele só abre ou fecha
    tocou(endereco: string | null) {
      if (endereco !== null)
        escolha = { endereco, presas: rolagem.presas, rolagem: rolagem.rolagem };
    },

    // As contas partem da rolagem guardada, porque há navegador que já mexeu nela sozinho
    // a esta altura.
    desenhou(key: string, endereco: string, pagina: number) {
      const antes = distancia;
      medirDistancia();
      // chegaram outras fotos, e a área branca volta ao tamanho delas; abrir e fechar uma
      // foto também é um passo, e não mexe nela
      const outras = endereco !== naTela || pagina !== paginaNaTela;
      if (outras) branco.current?.style.removeProperty("min-height");
      const fim = fimDaPagina();
      if (key !== passo) {
        passo = key;
        daPessoa = false;
        const chegada = aoChegar(escolha, {
          endereco,
          antes: naTela,
          rolagem: rolagem.rolagem,
          lugar: ondeFicam(),
          fim,
        });
        naTela = endereco;
        paginaNaTela = pagina;
        escolha = chegada.escolha;
        if (chegada.para !== null) {
          // ali, o lugar das abas na página é onde elas já estão na tela: elas soltam, e
          // nada se mexe
          rolagem = { ...rolagem, presas: false };
          mostrar(0);
          rolar(chegada.para);
        }
      }
      if (outras) return;
      const para = aoMudarDeAltura(rolagem, { mudou: distancia - antes, fim });
      if (para !== null) rolar(para);
    },
  };
}
