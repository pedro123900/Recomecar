import { Link } from "react-router";
import type { Route } from "./+types/pastas";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import { contextoCloudflare } from "~/lib/contexto";
import { dataDoDia, nomePublicoDoDia } from "~/lib/galeria";
import { fotosDoFiltro } from "~/lib/lista-do-acervo";
import { carregarAcervo } from "~/lib/lista-do-acervo.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: `Pastas | ${loaderData?.retiro.titulo ?? "Retiro"} | Grupo Recomeçar` },
    { name: "robots", content: "noindex" },
  ];
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const { retiro, acervo } = await carregarAcervo(env.DB, params.edicao);
  // o total de cada dia é o da grade dele, com as fotos sem momento que o dia herda
  const pastas = acervo.dias.map((dia) => ({
    ...dia,
    total: fotosDoFiltro(acervo, { dia: dia.ordinal }).length,
  }));
  return { retiro, pastas };
}

export default function Pastas({ loaderData }: Route.ComponentProps) {
  const { retiro, pastas } = loaderData;
  const base = `/retiros/${retiro.slug}`;
  return (
    <main className="mx-auto max-w-5xl p-4">
      <p>
        <LinkDeVoltar para={base} destino={retiro.titulo} />
      </p>
      <h1 className="text-2xl font-bold">Pastas</h1>
      <ul className="mt-3 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
        {pastas.map((pasta) => (
          <li key={pasta.ordinal}>
            <Link
              to={`${base}/pastas/${pasta.ordinal}`}
              className="block border p-4 underline"
            >
              <span className="text-lg font-bold">{nomePublicoDoDia(pasta)}</span>
              <br />
              {dataDoDia(pasta)} · {pasta.total}{" "}
              {pasta.total === 1 ? "foto" : "fotos"}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
