import { useEffect, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { Link, useNavigate } from "react-router";
import {
  rolagemAteOMeio,
  type AbasDaGrade as Arranjo,
  type Item,
  type Toque,
} from "~/lib/abas-da-grade";
import { Coracao } from "./coracao";
import { IconeX } from "./icones";

// As abas da página de fotos, já arranjadas por arranjarAbas: os dias e Extras, a faixa
// do que está aberto e a linha de baixo. São filtros com endereço, e não abas de
// verdade: por isso links com aria-current, e nada de role="tab".
export function AbasDaGrade({
  arranjo: { abas, faixa, fio, linha },
  tocar,
  ref,
}: {
  arranjo: Arranjo;
  tocar: (toque: Toque) => void;
  ref: Ref<HTMLElement>;
}) {
  return (
    <nav ref={ref} aria-label="Filtros" className="abas">
      <LinhaQueRola
        nome="Dias"
        classe={abas.length > 4 ? "abas-dias abas-dias-cinco" : "abas-dias"}
        itens={abas}
      >
        {abas.map((aba) => (
          <li key={aba.id}>
            <Controle item={aba} classe={aba.pes ? "aba com-pes" : "aba"} tocar={tocar}>
              <NomeEX item={aba} x={14} />
            </Controle>
          </li>
        ))}
      </LinhaQueRola>
      {faixa && (
        <ul aria-label={faixa.nome} data-estado={faixa.estado} className="faixa">
          {faixa.opcoes.map((opcao) => (
            <li key={opcao.id}>
              <Controle
                item={opcao}
                classe={opcao.estado === "solta" ? "opcao" : "opcao com-pes"}
                tocar={tocar}
              >
                <NomeEX item={opcao} x={13} />
              </Controle>
            </li>
          ))}
        </ul>
      )}
      {fio && <div className="abas-fio" />}
      {/* outros momentos são outra linha: ela nasce do começo, e não herda a rolagem que
          ainda estava em curso na de antes */}
      {linha && (
        <LinhaQueRola
          key={linha.itens.map((i) => i.id).join()}
          nome={linha.nome}
          classe="abas-linha"
          itens={linha.itens}
        >
          {linha.itens.map((item) => (
            <li key={item.id}>
              <Controle item={item} classe="item" tocar={tocar}>
                <span className={item.coracao ? "pilula pilula-com-coracao" : "pilula"}>
                  {item.coracao && (
                    <Coracao
                      cor={item.coracao.cor}
                      fundo={item.estado === "filtra" ? "azul" : "branco"}
                      tamanho={17}
                    />
                  )}
                  <NomeEX item={item} x={13} />
                </span>
              </Controle>
            </li>
          ))}
        </LinhaQueRola>
      )}
    </nav>
  );
}

// O link reescreve a query: SSR, URL compartilhável, e o ligado é o link que tira o
// filtro. Troca a URL no lugar, sem passo novo no histórico, porque na grade o voltar
// leva à tela de onde a pessoa veio, e não rola a página. O botão, que é o que também
// abre e fecha, navega do mesmo jeito quando o toque muda o endereço.
function Controle({
  item: { estado, expandido, toque },
  classe,
  tocar,
  children,
}: {
  item: Item;
  classe: string;
  tocar: (toque: Toque) => void;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const { url } = toque;
  const comum = {
    className: classe,
    "data-estado": estado,
    "aria-current": estado === "filtra" ? ("true" as const) : undefined,
  };
  return expandido === null ? (
    <Link
      {...comum}
      to={url ?? ""}
      replace
      preventScrollReset
      onClick={() => tocar(toque)}
    >
      {children}
    </Link>
  ) : (
    <button
      {...comum}
      type="button"
      aria-expanded={expandido}
      onClick={() => {
        tocar(toque);
        if (url !== null) navigate(url, { replace: true, preventScrollReset: true });
      }}
    >
      {children}
    </button>
  );
}

function NomeEX({ item: { nome, estado }, x }: { item: Item; x: number }) {
  return (
    <>
      <span className="nome">{nome}</span>
      {estado === "filtra" && (
        <>
          <IconeX tamanho={x} />
          <span className="sr-only">, tirar filtro</span>
        </>
      )}
    </>
  );
}

// No celular, a linha das abas e a de baixo rolam de lado, e o escolhido vai para o meio.
// Só a linha rola, nunca a página. Ao abrir, ela já nasce no lugar; depois, desliza,
// menos para quem pede menos movimento.
function LinhaQueRola({
  nome,
  classe,
  itens,
  children,
}: {
  nome: string;
  classe: string;
  itens: Item[];
  children: ReactNode;
}) {
  const linha = useRef<HTMLDivElement>(null);
  const desliza = useRef(false);
  const estados = itens.map((i) => i.estado).join();

  const centralizar = (comportamento: ScrollBehavior) => {
    const caixa = linha.current;
    // Extras só aberta vem antes do dia que filtra, porque foi nela que a pessoa tocou.
    // Quando ela fecha, a linha volta para o dia.
    const item =
      caixa?.querySelector<HTMLElement>('[data-estado="so-aberta"]') ??
      caixa?.querySelector<HTMLElement>('[data-estado="filtra"]');
    if (!caixa || !item) return;
    const left = rolagemAteOMeio(
      { inicio: item.offsetLeft, largura: item.offsetWidth },
      { largura: caixa.clientWidth, conteudo: caixa.scrollWidth },
    );
    caixa.scrollTo({ left, behavior: comportamento });
  };

  useLayoutEffect(() => {
    const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    centralizar(desliza.current && !calmo ? "smooth" : "auto");
  }, [estados]);

  useEffect(() => {
    // a fonte pode chegar depois e mudar a largura dos nomes
    document.fonts.ready.then(() => {
      centralizar("auto");
      desliza.current = true;
    });
    // girar o celular muda a largura da linha, e a rolagem dela se perde
    const largura = new ResizeObserver(() => centralizar("auto"));
    if (linha.current) largura.observe(linha.current);
    return () => largura.disconnect();
  }, []);

  return (
    <div ref={linha} className={classe}>
      <ul aria-label={nome}>{children}</ul>
    </div>
  );
}
