import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/capa";
import { GradeFotos } from "~/componentes/grade-fotos";
import { IconeCaretRight } from "~/componentes/icones";
import { parDoAlbum } from "~/lib/albuns.server";
import { contextoCloudflare } from "~/lib/contexto";
import { periodoPtBr, razaoNaGrade, urlDaGrade, type ItemGaleria } from "~/lib/galeria";
import { tamanhoDoNome } from "~/lib/nome-do-retiro";
import { parDaVisita, type Par } from "~/lib/par-de-fotos";
import {
  carregarRetiroPublicado,
  parDeReserva,
  temMidia,
} from "~/lib/retiro-publico.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: `${loaderData?.retiro.titulo ?? "Retiro"} | Grupo Recomeçar` },
    // galeria fica fora do índice de busca (CLAUDE.md: noindex, fora do sitemap)
    { name: "robots", content: "noindex" },
  ];
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiroPublicado(env.DB, params.edicao);
  let par: Par | null = await parDoAlbum(env.DB, retiro, env.MIDIA_URL_PUBLICA);
  if (!par) {
    const fotos = await parDeReserva(env.DB, retiro, env.MIDIA_URL_PUBLICA);
    par = { album: null, fotos, paginas: {}, possiveis: fotos.map((f) => f.id) };
  }
  // sem foto nem vídeo nenhum, os três caminhos levariam a páginas vazias
  const vazio = par.fotos.length === 0 && !(await temMidia(env.DB, retiro));
  return { retiro, par, vazio };
}

// O par da primeira leitura vale até a página ser recarregada, enquanto as duas estiverem no
// lugar: quem abre uma foto, vai à linha do tempo e volta encontra as mesmas (par-de-fotos.ts).
// O hydrate faz a primeira leitura, a que veio no HTML, passar por aqui também, sem outra ida
// ao servidor.
const paresDaVisita = new Map<string, Par>();

export async function clientLoader({ params, serverLoader }: Route.ClientLoaderArgs) {
  const dados = await serverLoader();
  return { ...dados, par: parDaVisita(paresDaVisita, params.edicao, dados.par) };
}
clientLoader.hydrate = true as const;

export default function PaginaDoRetiro({ loaderData }: Route.ComponentProps) {
  const { retiro, par, vazio } = loaderData;
  const base = `/retiros/${retiro.slug}`;
  const razoes = par.fotos.reduce((soma, f) => soma + razaoNaGrade(f.largura, f.altura), 0);
  // a foto aberta só acha as vizinhas na página da grade em que está: depois da primeira, ela vai
  // no endereço
  const abrir = (foto: ItemGaleria) =>
    urlDaGrade(
      `${base}/fotos`,
      { album: par.album ?? undefined },
      { pagina: par.paginas[foto.id], foto: String(foto.id) },
      {},
    );
  return (
    <main className="pagina">
      <div className="retiro" style={{ "--razoes": razoes } as CSSProperties}>
        <header className="retiro-quem">
          <h1
            className="retiro-nome"
            style={{ "--nome": tamanhoDoNome(retiro.numero, retiro.serie) } as CSSProperties}
          >
            <span className="retiro-numero">{retiro.numero}</span>{" "}
            <span className="retiro-serie">{retiro.serie}</span>
          </h1>
          <p className="retiro-data">{periodoPtBr(retiro.data_dia1, retiro.data_dia3)}</p>
          {retiro.padroeiro_nome && (
            <p className="retiro-padroeiro">
              Sob a proteção de {retiro.padroeiro_nome}
              {retiro.padroeiro_invocacao && (
                <>
                  ,<br />
                  {retiro.padroeiro_invocacao}
                </>
              )}
            </p>
          )}
        </header>
        {par.fotos.length > 0 && (
          <div className="retiro-par">
            <GradeFotos itens={par.fotos} urlItem={abrir} emDestaque />
          </div>
        )}
      </div>
      {vazio ? (
        <p className="branco sem-fotos">Nenhuma foto ainda.</p>
      ) : (
        <nav aria-label="Visões da galeria" className="branco caminhos">
          <ul>
            <li>
              <Link to={`${base}/pastas`} className="caminho">
                <span className="nome">Ver por pastas</span>
                <IconeCaretRight tamanho={22} />
              </Link>
            </li>
            <li>
              <Link to={`${base}/linha-do-tempo`} className="caminho">
                <span className="nome">Linha do tempo</span>
                <IconeCaretRight tamanho={22} />
              </Link>
            </li>
          </ul>
          <Link to={`${base}/fotos`} className="caminho-leve">
            Todas as fotos
          </Link>
        </nav>
      )}
    </main>
  );
}
