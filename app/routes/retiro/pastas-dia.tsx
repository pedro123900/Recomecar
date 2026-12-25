import { Link } from "react-router";
import type { Route } from "./+types/pastas-dia";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import { contextoCloudflare } from "~/lib/contexto";
import {
  condicoesGrade,
  dataDoDia,
  diasDoRetiro,
  nomePublicoDoDia,
} from "~/lib/galeria";
import {
  DE_FOTOS,
  carregarRetiroPublicado,
  faixasDoRetiro,
  turnosDoDiaComFotos,
} from "~/lib/retiro-publico.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: `${loaderData ? nomePublicoDoDia(loaderData.dia) : "Dia"} | ${loaderData?.retiro.titulo ?? "Retiro"} | Grupo Recomeçar`,
    },
    { name: "robots", content: "noindex" },
  ];
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiroPublicado(env.DB, params.edicao);
  const dias = diasDoRetiro(retiro);
  const dia = dias.find((d) => d.ordinal === params.dia);
  if (!dia) throw new Response("Dia não encontrado", { status: 404 });

  // pastas de momento: só as que têm fotos (o público mostra o que tem;
  // exclusão de álbum exclusivo embutida no helper), agrupadas por turno
  const turnos = await turnosDoDiaComFotos(env.DB, retiro, dia);

  // total do dia inclui as fotos sem momento herdadas pela faixa
  const faixas = await faixasDoRetiro(env.DB, retiro);
  const cond = condicoesGrade({ dia: dia.ordinal }, faixas, dias);
  const linha = await env.DB.prepare(
    `SELECT COUNT(*) AS total ${DE_FOTOS} AND ${cond.sql}`,
  )
    .bind(retiro.id, ...cond.binds)
    .first<{ total: number }>();

  return { retiro, dia, turnos, totalDoDia: linha?.total ?? 0 };
}

export default function PastasDia({ loaderData }: Route.ComponentProps) {
  const { retiro, dia, turnos, totalDoDia } = loaderData;
  const base = `/retiros/${retiro.slug}`;
  return (
    <main className="mx-auto max-w-5xl p-4">
      <p>
        <LinkDeVoltar para={`${base}/pastas`} destino="Pastas" />
      </p>
      <h1 className="text-2xl font-bold">{nomePublicoDoDia(dia)}</h1>
      <p>{dataDoDia(dia)}</p>
      {turnos.map((grupo) => (
        <section
          key={grupo.turno}
          aria-labelledby={`turno-${grupo.turno}`}
          className="mt-4"
        >
          <h2 id={`turno-${grupo.turno}`} className="text-xl font-bold">
            {grupo.rotulo}
          </h2>
          <ul className="mt-2 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
            {grupo.momentos.map((momento) => (
              <li key={momento.id}>
                <Link
                  to={`${base}/fotos?dia=${dia.ordinal}&momento=${momento.id}`}
                  className="block border p-4 underline"
                >
                  <span className="font-bold">{momento.nome}</span> ·{" "}
                  {momento.total} {momento.total === 1 ? "foto" : "fotos"}
                </Link>
              </li>
            ))}
          </ul>
          {grupo.comLink && (
            <p className="mt-2">
              <Link
                to={`${base}/fotos?dia=${dia.ordinal}&turno=${grupo.turno}`}
                className="underline"
              >
                Todas as fotos da {grupo.rotulo.toLowerCase()} ({grupo.total})
              </Link>
            </p>
          )}
        </section>
      ))}
      <p className="mt-3">
        <Link to={`${base}/fotos?dia=${dia.ordinal}`} className="underline">
          Todas as fotos do dia ({totalDoDia})
        </Link>
      </p>
    </main>
  );
}
