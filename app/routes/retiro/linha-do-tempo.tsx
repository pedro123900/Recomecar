import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/linha-do-tempo";
import { AbasDosDias } from "~/componentes/abas-dos-dias";
import { Ceu } from "~/componentes/ceu";
import { GradeFotos } from "~/componentes/grade-fotos";
import { IconeMusicNote } from "~/componentes/icones";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import { contextoCloudflare } from "~/lib/contexto";
import { milhar } from "~/lib/formato";
import { amostraEstavel, diasDoRetiro, urlDaGrade, type OrdinalDia } from "~/lib/galeria";
import {
  AMOSTRA,
  montarLinhaDoTempo,
  paginasNaGrade,
  type DiaDaLinha,
  type MomentoDaLinha,
  type MomentoLido,
} from "~/lib/linha-do-tempo";
import {
  carregarRetiroPublicado,
  idsPorMomento,
  itensPorIds,
} from "~/lib/retiro-publico.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: `Linha do tempo | ${loaderData?.retiro.titulo ?? "Retiro"} | Grupo Recomeçar`,
    },
    { name: "robots", content: "noindex" },
  ];
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiroPublicado(env.DB, params.edicao);

  const { results: momentos } = await env.DB.prepare(
    `SELECT id, nome, dia, inicio, fim, musica, ao_mesmo_tempo FROM momentos WHERE retiro_id = ?`,
  )
    .bind(retiro.id)
    .all<Omit<MomentoLido, "total" | "fotos" | "paginas">>();

  // os ids de cada momento, na ordem da hora: deles saem a contagem e a amostra
  const porMomento = new Map<number, number[]>();
  for (const { id, momento_id } of await idsPorMomento(env.DB, retiro)) {
    if (momento_id === null) continue; // a linha do tempo é só a narrativa dos momentos
    const ids = porMomento.get(momento_id) ?? [];
    ids.push(id);
    porMomento.set(momento_id, ids);
  }
  const amostras = new Map(
    [...porMomento].map(([momentoId, ids]) => [
      momentoId,
      amostraEstavel(ids, AMOSTRA, `${retiro.slug}:${momentoId}`),
    ]),
  );
  // uma consulta só busca as fotos de todas as amostras
  const itens = await itensPorIds(
    env.DB,
    retiro,
    [...amostras.values()].flat(),
    env.MIDIA_URL_PUBLICA,
  );
  const itemPorId = new Map(itens.map((i) => [i.id, i]));

  const dias = montarLinhaDoTempo(
    diasDoRetiro(retiro),
    momentos.map((m) => {
      const ids = porMomento.get(m.id) ?? [];
      const fotos = (amostras.get(m.id) ?? []).flatMap((id) => itemPorId.get(id) ?? []);
      return { ...m, total: ids.length, fotos, paginas: paginasNaGrade(ids, fotos) };
    }),
  );
  return { retiro, dias };
}

export default function LinhaDoTempo({ loaderData }: Route.ComponentProps) {
  const { retiro, dias } = loaderData;
  const base = `/retiros/${retiro.slug}`;
  return (
    <main className="pagina">
      <header className="tempo-topo">
        <LinkDeVoltar para={base} destino={retiro.titulo} />
        <h1>Linha do tempo</h1>
      </header>
      {dias.length > 1 && <AbasDosDias dias={dias} />}
      {dias.length === 0 && (
        <p className="branco tempo-vazia">Nenhuma foto nos momentos ainda.</p>
      )}
      {dias.map((dia) => (
        <Dia key={dia.ordinal} dia={dia} base={base} />
      ))}
      <Ceu />
    </main>
  );
}

function Dia({ dia, base }: { dia: DiaDaLinha; base: string }) {
  return (
    <section id={dia.ordinal} aria-label={`${dia.nome}, ${dia.data}`} className="tempo-dia">
      {dia.turnos.map(({ turno, nome, blocos }, i) => (
        <div key={turno} data-turno={turno} className="tempo-turno">
          {i === 0 && (
            <header className="tempo-data">
              {/* é ele que recebe o foco quando a aba leva ao dia */}
              <h2 tabIndex={-1}>{dia.nome}</h2>
              <p>{dia.data}</p>
            </header>
          )}
          {nome && <h3>{nome}</h3>}
          {blocos.map((momentos) => {
            const desenhados = momentos.map((momento) => (
              <Momento
                key={momento.id}
                momento={momento}
                dia={dia.ordinal}
                grade={`${base}/fotos`}
                // sem o nome do turno em cima, o do momento sobe um nível
                Nome={nome ? "h4" : "h3"}
              />
            ));
            return momentos.length === 1 ? (
              desenhados
            ) : (
              <div key={momentos[0].id} className="tempo-juntos">
                <p>Ao mesmo tempo</p>
                <div>{desenhados}</div>
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function Momento({
  momento: { id, nome, musica, total, fotos, paginas, maior, arranjo },
  dia,
  grade,
  Nome,
}: {
  momento: MomentoDaLinha;
  dia: OrdinalDia;
  // o endereço da página de fotos
  grade: string;
  Nome: "h3" | "h4";
}) {
  // na página de fotos, o momento depende do dia: o endereço leva os dois
  const url = (naGrade: { pagina?: string; foto?: string }) =>
    urlDaGrade(grade, { dia, momento: id }, naGrade, {});
  // com todas as fotos à vista não há o que abrir
  const temMais = total > fotos.length;
  const quem = (
    <>
      <Nome>{nome}</Nome>
      {musica && (
        <p>
          <IconeMusicNote tamanho={15} />
          <span className="sr-only">Música: </span>
          {musica}
        </p>
      )}
      {temMais && <span className="tempo-ver">Ver as {milhar(total)}</span>}
    </>
  );
  return (
    <div className={maior ? "tempo-momento tempo-maior" : "tempo-momento"}>
      {temMais ? (
        <Link to={url({})} className="tempo-quem">
          {quem}
        </Link>
      ) : (
        <div className="tempo-quem">{quem}</div>
      )}
      <div
        data-forma={arranjo.forma}
        style={{ "--menores": arranjo.menores } as CSSProperties}
        className="tempo-fotos"
      >
        <GradeFotos
          itens={fotos}
          urlItem={(foto) => url({ pagina: paginas[foto.id], foto: String(foto.id) })}
        />
      </div>
    </div>
  );
}
