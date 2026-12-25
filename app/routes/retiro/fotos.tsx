import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigation, useSearchParams } from "react-router";
import type { Route } from "./+types/fotos";
import { AbasDaGrade } from "~/componentes/abas-da-grade";
import { useAbasQueVoltam } from "~/componentes/abas-que-voltam";
import { Ceu } from "~/componentes/ceu";
import { GradeFotos } from "~/componentes/grade-fotos";
import { IconeCaretLeft, IconeCaretRight } from "~/componentes/icones";
import { Lightbox } from "~/componentes/lightbox";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import { NumeroDaGrade } from "~/componentes/numero-da-grade";
import {
  albumExiste,
  albunsComFotos,
  contarFotosDoAlbum,
  itemDoAlbumPorId,
  itensDoAlbum,
} from "~/lib/albuns.server";
import {
  FECHADO,
  arranjarAbas,
  retiroVazio,
  verTodas,
  type Aberto,
  type DadosDasAbas,
  type Toque,
} from "~/lib/abas-da-grade";
import { contextoCloudflare } from "~/lib/contexto";
import { levarOFoco } from "~/lib/foco";
import type { ComFundo } from "~/lib/fundos";
import {
  FOTOS_POR_PAGINA,
  aberturaPelaGrade,
  acaoDeFechar,
  alvoDoFocoAoFechar,
  analisarFiltros,
  condicoesGrade,
  diasDoRetiro,
  itemGaleria,
  novaMarcaDeAba,
  paginar,
  urlDaGrade,
  type DiaDoRetiro,
  type FiltrosGrade,
  type ItemGaleria,
  type LinhaFotoGaleria,
  type MomentoDoFiltro,
} from "~/lib/galeria";
import {
  COLUNAS_GRADE,
  CONTAGEM_POR_TIPO,
  DE_FOTOS,
  ORDEM_CRONOLOGICA,
  carregarRetiroPublicado,
  eventoExiste,
  eventosComFotos,
  faixasDoCronograma,
  momentosComFotoPublica,
  momentosDoRetiro,
  temGeral,
} from "~/lib/retiro-publico.server";
import { semFoto, tituloDaPagina } from "~/lib/topo-da-grade";

// Marca desta carga da página: vai no estado do histórico quando a foto é
// aberta pela grade, e o Fechar só desfaz o passo quando ela confere. Depois
// de um recarregamento a marca é outra, então o Fechar troca no lugar.
// Só no navegador: o Worker proíbe sortear valor no escopo global, e a marca é
// conceito de aba, que no servidor não existe. Marca vazia sempre troca no
// lugar (acaoDeFechar), que é o certo para a página servida.
const MARCA_DA_ABA = typeof window === "undefined" ? "" : novaMarcaDeAba();

// com uma foto aberta, a página inteira é preta: app/lib/fundos.ts
export const handle: ComFundo<Route.ComponentProps["loaderData"]> = {
  fundo: (dados) => (dados?.fotoAberta ? "preto" : "claro"),
};

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? tituloDaPagina(loaderData, loaderData.retiro.titulo)
        : "Fotos | Retiro | Grupo Recomeçar",
    },
    { name: "robots", content: "noindex" },
  ];
}

const lerFiltros = (
  query: URLSearchParams,
  dias: DiaDoRetiro[],
  momentos: MomentoDoFiltro[],
): FiltrosGrade => {
  const de = (chave: string) => query.get(chave) ?? undefined;
  return analisarFiltros(
    {
      dia: de("dia"),
      turno: de("turno"),
      momento: de("momento"),
      evento: de("evento"),
      album: de("album"),
    },
    dias,
    momentos,
  );
};

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiroPublicado(env.DB, params.edicao);
  const dias = diasDoRetiro(retiro);
  // O que as abas mostram, do retiro inteiro e de uma vez, para a aba mudar no
  // toque. Só o que tem foto pública: o ?momento= de um momento que não tem cai em
  // silêncio, e o nome dele não sai na resposta. Os álbuns vêm do módulo curado,
  // que não leva a exclusão do álbum exclusivo, de propósito. Já o cronograma
  // inteiro serve só as faixas dos dias, e nada dele vai para o navegador.
  // Todas juntas: cada ida ao banco é tempo de espera em cada troca de aba.
  const [cronograma, momentos, albuns, eventos, geral] = await Promise.all([
    momentosDoRetiro(env.DB, retiro),
    momentosComFotoPublica(env.DB, retiro),
    albunsComFotos(env.DB, retiro),
    eventosComFotos(env.DB, retiro),
    temGeral(env.DB, retiro),
  ]);
  const faixas = faixasDoCronograma(retiro, cronograma);

  const url = new URL(request.url);
  // sem foto nenhuma não há o que filtrar, e a página não mostra nem as abas
  const filtros = retiroVazio({ momentos, albuns, eventos, geral })
    ? {}
    : lerFiltros(url.searchParams, dias, momentos);

  // O álbum ou o evento do endereço que não está na lista ficou sem foto ou não
  // existe mais, e só então vale a consulta: o que existe vem ligado nas abas, para
  // poder ser tirado.
  const { album, evento } = filtros;
  let vazio: DadosDasAbas["vazio"] = null;
  if (album && !albuns.some((a) => a.id === album)) {
    if (await albumExiste(env.DB, retiro, album)) vazio = { chave: "album", id: album };
  } else if (evento && !eventos.some((e) => e.id === evento)) {
    if (await eventoExiste(env.DB, retiro, evento)) vazio = { chave: "evento", id: evento };
  }

  const paginaBruta = url.searchParams.get("pagina") ?? undefined;
  let total: number;
  let videos: number;
  let pag: ReturnType<typeof paginar>;
  let itens: ItemGaleria[];
  if (filtros.album) {
    // álbum é sobreposição curada: consulta própria (albuns.server), ordem
    // manual da curadoria e SEM o fragmento de exclusão — a grade do álbum é
    // exatamente onde foto de álbum exclusivo aparece
    ({ total, videos } = await contarFotosDoAlbum(env.DB, retiro, filtros.album));
    pag = paginar(total, paginaBruta);
    itens = await itensDoAlbum(
      env.DB,
      retiro,
      filtros.album,
      env.MIDIA_URL_PUBLICA,
      FOTOS_POR_PAGINA,
      pag.offset,
    );
  } else {
    const cond = condicoesGrade(filtros, faixas, dias);
    const onde = cond.sql ? ` AND ${cond.sql}` : "";
    const contagem = await env.DB.prepare(
      `SELECT ${CONTAGEM_POR_TIPO} ${DE_FOTOS}${onde}`,
    )
      .bind(retiro.id, ...cond.binds)
      .first<{ total: number; videos: number }>();
    total = contagem?.total ?? 0;
    videos = contagem?.videos ?? 0;
    pag = paginar(total, paginaBruta);
    const { results } = await env.DB.prepare(
      `SELECT ${COLUNAS_GRADE} ${DE_FOTOS}${onde} ${ORDEM_CRONOLOGICA} LIMIT ? OFFSET ?`,
    )
      .bind(retiro.id, ...cond.binds, FOTOS_POR_PAGINA, pag.offset)
      .all<LinhaFotoGaleria>();
    itens = results.map((l) =>
      itemGaleria(l, retiro.titulo, env.MIDIA_URL_PUBLICA),
    );
  }

  // A foto do endereço, só quando ela abre mesmo. Fora da página atual (URL manual)
  // ela é buscada sozinha, no contexto do álbum quando o filtro é de álbum.
  const fotoBruta = url.searchParams.get("foto");
  const idDaFoto = fotoBruta && /^\d+$/.test(fotoBruta) ? Number(fotoBruta) : null;
  let fotoAberta = itens.find((i) => i.id === idDaFoto) ?? null;
  if (idDaFoto !== null && !fotoAberta) {
    if (filtros.album) {
      fotoAberta = await itemDoAlbumPorId(
        env.DB,
        retiro,
        filtros.album,
        idDaFoto,
        env.MIDIA_URL_PUBLICA,
      );
    } else {
      const linha = await env.DB.prepare(
        `SELECT ${COLUNAS_GRADE} ${DE_FOTOS} AND f.id = ?`,
      )
        .bind(retiro.id, idDaFoto)
        .first<LinhaFotoGaleria>();
      if (linha) fotoAberta = itemGaleria(linha, retiro.titulo, env.MIDIA_URL_PUBLICA);
    }
  }

  return {
    retiro,
    dias,
    filtros,
    momentos,
    albuns,
    eventos,
    geral,
    vazio,
    total,
    videos,
    pag,
    itens,
    fotoAberta,
  };
}

export default function Fotos({ loaderData }: Route.ComponentProps) {
  const {
    retiro,
    dias,
    filtros,
    momentos,
    total,
    videos,
    pag,
    itens,
    fotoAberta: aberta,
  } = loaderData;
  const [params] = useSearchParams();
  const { state } = useLocation();
  const caminho = `/retiros/${retiro.slug}/fotos`;

  // a base é o que a leitura normalizou, não a query crua: filtro descartado
  // não volta no clique seguinte, e o dia completado a partir do momento
  // aparece. Página e foto não são filtro, e vêm da query.
  const url = (mudancas: Record<string, string | null>) =>
    urlDaGrade(
      caminho,
      filtros,
      { pagina: params.get("pagina"), foto: params.get("foto") },
      mudancas,
    );

  // As abas mudam no toque: enquanto as fotos novas não chegam, elas já mostram os
  // filtros do endereço para onde a página está indo. O número e as fotos continuam
  // com os da resposta. Só há espera quando os dois são diferentes: abrir foto e virar
  // a página também são navegações daqui, e não mexem em filtro.
  const { location: indo } = useNavigation();
  const filtrosDasAbas =
    indo?.pathname === caminho
      ? lerFiltros(new URLSearchParams(indo.search), dias, momentos)
      : filtros;
  const endereco = urlDaGrade(caminho, filtros, {}, {});
  const enderecoDasAbas = urlDaGrade(caminho, filtrosDasAbas, {}, {});
  const esperando = enderecoDasAbas !== endereco;

  // O que a pessoa só abriu, por endereço: o toque guarda o que fica aberto no endereço
  // novo, e as abas só o mostram quando passam para ele, todas juntas.
  const [abertos, setAbertos] = useState<Record<string, Aberto>>({});
  const arranjo = arranjarAbas(
    loaderData,
    filtrosDasAbas,
    abertos[enderecoDasAbas] ?? FECHADO,
    caminho,
  );
  const voltam = useAbasQueVoltam(endereco, pag.pagina);
  const tocar = (toque: Toque) => {
    setAbertos((antes) => ({ ...antes, [toque.url ?? enderecoDasAbas]: toque.aberto }));
    voltam.tocou(toque.url);
  };

  const temAbas = arranjo.abas.length > 0;
  const vazia = itens.length === 0 ? semFoto(filtros, dias) : null;

  // -1 = sem foto aberta, ou aberta sozinha, fora desta página
  const indice = itens.findIndex((i) => i.id === aberta?.id);
  const anterior = indice > 0 ? itens[indice - 1] : null;
  const proxima = indice >= 0 && indice < itens.length - 1 ? itens[indice + 1] : null;

  // Até 120 fotos, que só são desenhadas de novo quando algo delas muda: um toque nas
  // abas desenha a página duas vezes antes de a aba acender, e num celular fraco o peso
  // da grade atrasaria a resposta.
  const grade = useMemo(() => {
    const abertura = aberturaPelaGrade(Boolean(aberta), state, MARCA_DA_ABA);
    return (
      <GradeFotos
        itens={itens}
        urlItem={(item) => url({ foto: String(item.id) })}
        estadoItem={abertura.estado}
        substituirItem={abertura.substituir}
      />
    );
  }, [loaderData, params, state]);

  // Ao fechar a foto, o foco volta para a miniatura dela, se ela estiver na
  // página, ou para o começo da grade (alvoDoFocoAoFechar). Roda depois de a
  // página sair do inert, no mesmo commit em que o lightbox some.
  const idAberta = aberta?.id ?? null;
  const ultimaAberta = useRef<number | null>(null);
  useEffect(() => {
    if (idAberta !== null) {
      ultimaAberta.current = idAberta;
      return;
    }
    const fechada = ultimaAberta.current;
    if (fechada === null) return;
    ultimaAberta.current = null;
    const alvo = alvoDoFocoAoFechar(
      fechada,
      itens.map((i) => i.id),
    );
    if (alvo === null) return;
    const miniatura = document.querySelector<HTMLElement>(`a[data-foto="${alvo}"]`);
    if (miniatura) levarOFoco(miniatura);
  }, [idAberta, itens]);

  return (
    <main className="pagina">
      {/* Com uma foto aberta, a página atrás do lightbox fica inert: o teclado
          e o leitor de tela não alcançam abas, paginação nem miniaturas, que
          trocariam a URL por baixo da foto. O menu do topo (root.tsx) ainda
          fica de fora: limite conhecido, registrado no PR #20. */}
      <div inert={aberta ? true : undefined} className="pagina-dentro">
        <header className="topo">
          <LinkDeVoltar para={`/retiros/${retiro.slug}`} destino={retiro.titulo} />
          {temAbas ? (
            <NumeroDaGrade
              fotos={total - videos}
              videos={videos}
              esperando={esperando}
            />
          ) : (
            <h1 className="titulo-vazio">Nenhuma foto ainda</h1>
          )}
        </header>
        {temAbas && (
          <>
            <div ref={voltam.lugar} className="abas-lugar" />
            <AbasDaGrade ref={voltam.abas} arranjo={arranjo} tocar={tocar} />
          </>
        )}
        <div ref={voltam.branco} className="branco">
          {temAbas && (
            <div
              ref={voltam.fotos}
              aria-busy={esperando}
              data-esperando={esperando || undefined}
              className={arranjo.linha || vazia ? "fotos troca" : "fotos sem-linha troca"}
            >
              {vazia ? (
                <div className="vazia">
                  <p>{vazia.frase}</p>
                  {vazia.verTodas && (
                    <Link
                      to={caminho}
                      replace
                      preventScrollReset
                      onClick={() => tocar(verTodas(caminho))}
                      className="botao"
                    >
                      Ver todas as fotos
                    </Link>
                  )}
                </div>
              ) : (
                grade
              )}
              {pag.paginas > 1 && (
                <nav aria-label="Páginas" className="paginas">
                  {/* na primeira e na última página, o lugar do botão fica vazio */}
                  {pag.pagina > 1 ? (
                    <Link
                      to={url({ pagina: String(pag.pagina - 1), foto: null })}
                      replace
                      aria-label="Página anterior"
                      className="botao"
                    >
                      <IconeCaretLeft tamanho={18} />
                      Anterior
                    </Link>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                  <span className="paginas-conta">
                    {pag.pagina} de {pag.paginas}
                  </span>
                  {pag.pagina < pag.paginas ? (
                    <Link
                      to={url({ pagina: String(pag.pagina + 1), foto: null })}
                      replace
                      aria-label="Próxima página"
                      className="botao"
                    >
                      Próxima
                      <IconeCaretRight tamanho={18} />
                    </Link>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                </nav>
              )}
            </div>
          )}
        </div>
        <Ceu />
      </div>
      {aberta && (
        <Lightbox
          item={aberta}
          urlFechar={url({ foto: null })}
          urlAnterior={anterior ? url({ foto: String(anterior.id) }) : null}
          urlProxima={proxima ? url({ foto: String(proxima.id) }) : null}
          acaoFechar={acaoDeFechar(state, MARCA_DA_ABA)}
          estado={state}
        />
      )}
    </main>
  );
}
