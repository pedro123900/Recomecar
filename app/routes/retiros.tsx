import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";
import type { Route } from "./+types/retiros";
import { CardDeEdicao } from "~/componentes/card-de-edicao";
import { cardDeEdicao } from "~/lib/card-de-edicao";
import { contextoCloudflare } from "~/lib/contexto";
import type { ComFundo } from "~/lib/fundos";
import { edicoesNoAr } from "~/lib/retiro-publico.server";

export function meta() {
  return [
    { title: "Retiros | Grupo Recomeçar" },
    // fora da busca, e sem que ela siga os links: os cards levam a Drives com fotos de
    // menores (CLAUDE.md, "SEO e privacidade")
    { name: "robots", content: "noindex, nofollow" },
  ];
}

// app/lib/fundos.ts
export const handle: ComFundo = { fundo: "azul" };

export async function loader({ context }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const edicoes = await edicoesNoAr(env.DB);
  return { cards: edicoes.map((e) => cardDeEdicao(e, env.MIDIA_URL_PUBLICA)) };
}

// Em que card a fileira do celular estava em cada visita, pela chave dela no histórico. O roteador
// só guarda a rolagem da página: sem isto, o Voltar cairia sempre no primeiro card. Guarda a edição,
// e não os pontos nem a posição dela: entre a ida e a volta, o celular pode virar, e uma edição nova
// pode entrar na frente. Se ela saiu do ar, a fileira começa na mais nova.
const ondeParou = new Map<string, string>();

function useFileira() {
  const fileira = useRef<HTMLUListElement>(null);
  const { key } = useLocation();
  useLayoutEffect(() => {
    const lista = fileira.current;
    if (!lista) return;
    const foraDoMeio = (card: Element) => meio(card) - meio(lista);
    // na primeira vez nada se mexe: num celular lento, a pessoa pode já ter passado o dedo
    const card = lista.children.namedItem(ondeParou.get(key) ?? "");
    if (card) lista.scrollLeft += foraDoMeio(card);
    return () => {
      // com todos à vista, a pessoa não parou em card nenhum
      if (lista.scrollWidth > lista.clientWidth) {
        const distancias = [...lista.children].map((c) => Math.abs(foraDoMeio(c)));
        ondeParou.set(key, lista.children[distancias.indexOf(Math.min(...distancias))].id);
      }
      // tocar em "Retiros" no menu, já na página, é outra visita, e a página não é montada de novo
      lista.scrollLeft = 0;
    };
  }, [key]);
  return fileira;
}

function meio(elemento: Element): number {
  const { left, width } = elemento.getBoundingClientRect();
  return left + width / 2;
}

export default function Retiros({ loaderData }: Route.ComponentProps) {
  const { cards } = loaderData;
  const fileira = useFileira();
  return (
    <main>
      <h1 className="retiros-titulo">Retiros</h1>
      {cards.length === 0 ? (
        <p className="retiros-nenhum">Nenhum retiro ainda.</p>
      ) : (
        <ul ref={fileira} className="cards">
          {cards.map((card) => (
            <li key={card.slug} id={card.slug}>
              {/* arte nova, ou tirada do cadastro, é outro card: a cor do nome recomeça */}
              <CardDeEdicao key={card.urlDaArte} card={card} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
