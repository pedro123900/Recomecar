import { useEffect, useRef, useState, type MouseEvent } from "react";
import { levarOFoco } from "~/lib/foco";
import { noAltoDaTela, type DiaDaLinha } from "~/lib/linha-do-tempo";

// As abas dos dias, presas no alto da linha do tempo. Não filtram: cada uma leva ao começo do
// dia dela, e por isso é um link para um ponto da página. A ligada acompanha a rolagem e tem a
// cor da faixa que está logo embaixo (noAltoDaTela).
export function AbasDosDias({ dias }: { dias: DiaDaLinha[] }) {
  const abas = useRef<HTMLElement>(null);
  const [{ dia, turno }, setNoAlto] = useState<{ dia: string; turno: string | null }>({
    dia: dias[0].ordinal,
    turno: dias[0].turnos[0].turno,
  });

  useEffect(() => {
    const conferir = () => {
      const nav = abas.current;
      if (!nav) return;
      const faixas = [...document.querySelectorAll<HTMLElement>(".tempo-turno")].map((faixa) => ({
        dia: faixa.closest("section")?.id ?? "",
        turno: faixa.dataset.turno ?? "",
        topo: faixa.getBoundingClientRect().top,
      }));
      const { scrollY, innerHeight } = window;
      const agora = noAltoDaTela(faixas, {
        peDasAbas: nav.getBoundingClientRect().bottom,
        topoDoCeu: document.querySelector(".ceu")?.getBoundingClientRect().top ?? Infinity,
        // a página que cabe inteira na tela não tem fim: ela não rola
        noFim: scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2,
      });
      setNoAlto((antes) =>
        antes.dia === agora.dia && antes.turno === agora.turno ? antes : agora,
      );
    };
    conferir();
    const ouvinte = new AbortController();
    const { signal } = ouvinte;
    window.addEventListener("scroll", conferir, { signal, passive: true });
    window.addEventListener("resize", conferir, { signal });
    return () => ouvinte.abort();
  }, [dias]);

  return (
    <nav ref={abas} aria-label="Dias" data-turno={turno} className="tempo-abas">
      <ul>
        {dias.map(({ ordinal, nome }) => (
          <li key={ordinal}>
            <a
              href={`#${ordinal}`}
              aria-current={ordinal === dia ? "true" : undefined}
              onClick={irAoDia}
              className={ordinal === dia ? "aba com-pes" : "aba"}
            >
              <span className="nome">{nome}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// O endereço troca no lugar, sem passo novo no histórico: o voltar leva à tela de onde a pessoa
// veio. O <Link> não serve aqui: com um # no endereço, o roteador pula para o dia na hora, e a
// página tem que deslizar até ele. O foco vai junto, senão quem usa o teclado chegaria ao dia
// com os olhos, e o Tab seguinte voltaria para o começo da página.
function irAoDia(evento: MouseEvent<HTMLAnchorElement>) {
  const { metaKey, ctrlKey, shiftKey, altKey, currentTarget } = evento;
  if (metaKey || ctrlKey || shiftKey || altKey) return; // abre em outra aba ou janela
  const { hash } = currentTarget;
  const dia = document.getElementById(hash.slice(1));
  const nome = dia?.querySelector("h2");
  if (!dia || !nome) return;
  evento.preventDefault();
  window.history.replaceState(window.history.state, "", hash);
  levarOFoco(nome, { preventScroll: true });
  const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  dia.scrollIntoView({ behavior: calmo ? "auto" : "smooth" });
}
