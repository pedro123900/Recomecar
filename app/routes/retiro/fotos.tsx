import { useEffect, useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import type { Route } from "./+types/fotos";
import { ChipsFiltros } from "~/componentes/chips-filtros";
import { Coracao } from "~/componentes/coracao";
import { GradeFotos } from "~/componentes/grade-fotos";
import { IconeArrowLeft, IconeArrowRight } from "~/componentes/icones";
import { Lightbox } from "~/componentes/lightbox";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import {
  albunsComFotos,
  contarFotosDoAlbum,
  itemDoAlbumPorId,
  itensDoAlbum,
} from "~/lib/albuns.server";
import { contextoCloudflare } from "~/lib/contexto";
import { arranjarFiltros } from "~/lib/filtros-da-grade";
import { levarOFoco } from "~/lib/foco";
import {
  FOTOS_POR_PAGINA,
  aberturaPelaGrade,
  acaoDeFechar,
  alvoDoFocoAoFechar,
  analisarFiltros,
  condicoesGrade,
  diasDoRetiro,
  itemGaleria,
  momentosDosChips,
  mostrarGeral,
  mudancasDoFiltro,
  novaMarcaDeAba,
  paginar,
  precisaContarGeral,
  turnosDosChips,
  urlDaGrade,
  type ItemGaleria,
  type LinhaFotoGaleria,
} from "~/lib/galeria";
import {
  COLUNAS_GRADE,
  CONTAGEM_POR_TIPO,
  DE_FOTOS,
  ORDEM_CRONOLOGICA,
  carregarRetiroPublicado,
  eventosComFotos as consultarEventosComFotos,
  faixasDoCronograma,
  momentosComFotoPublica,
  momentosDoDiaComFotos,
  momentosDoRetiro,
  musicasComFotos,
  temGeral as consultarTemGeral,
  temGeralDoDia,
} from "~/lib/retiro-publico.server";
import { tituloDaAba, topoDaGrade } from "~/lib/topo-da-grade";
import { agruparPorTurno, turnoDoMomento, type Turno } from "~/lib/turnos";

// Marca desta carga da página: vai no estado do histórico quando a foto é
// aberta pela grade, e o Fechar só desfaz o passo quando ela confere. Depois
// de um recarregamento a marca é outra, então o Fechar troca no lugar.
// Só no navegador: o Worker proíbe sortear valor no escopo global, e a marca é
// conceito de aba, que no servidor não existe. Marca vazia sempre troca no
// lugar (acaoDeFechar), que é o certo para a página servida.
const MARCA_DA_ABA = typeof window === "undefined" ? "" : novaMarcaDeAba();

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: tituloDaAba(
        loaderData?.topo.titulo ?? "Fotos",
        loaderData?.retiro.titulo ?? "Retiro",
      ),
    },
    { name: "robots", content: "noindex" },
  ];
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiroPublicado(env.DB, params.edicao);
  const dias = diasDoRetiro(retiro);
  // o cronograma inteiro serve só as faixas dos dias (datas, nada vai para o
  // navegador); a conferência do ?momento=, o dia completado e os chips saem só
  // dos momentos com foto pública: momento sem foto pública cai em silêncio, e
  // o nome dele não sai na resposta
  const faixas = faixasDoCronograma(retiro, await momentosDoRetiro(env.DB, retiro));
  const momentos = await momentosComFotoPublica(env.DB, retiro);

  const url = new URL(request.url);
  const filtros = analisarFiltros(
    {
      dia: url.searchParams.get("dia") ?? undefined,
      turno: url.searchParams.get("turno") ?? undefined,
      momento: url.searchParams.get("momento") ?? undefined,
      musica: url.searchParams.get("musica") ?? undefined,
      evento: url.searchParams.get("evento") ?? undefined,
      album: url.searchParams.get("album") ?? undefined,
    },
    dias,
    momentos,
  );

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

  // dados dos chips: só o que existe no acervo público (helpers centralizados
  // em retiro-publico.server — exclusão de álbum exclusivo embutida; os
  // álbuns vêm do módulo curado, sem o fragmento, de propósito)
  const eventosComFotos = await consultarEventosComFotos(env.DB, retiro);
  const musicas = await musicasComFotos(env.DB, retiro);
  const albunsPublicos = await albunsComFotos(env.DB, retiro);
  // chips de turno e de momento: só com um dia ligado, e sobre os momentos
  // daquele dia que têm foto (uma consulta só serve os dois grupos)
  const diaLigado = dias.find((d) => d.ordinal === filtros.dia);
  const doDiaComFotos = diaLigado
    ? await momentosDoDiaComFotos(env.DB, retiro, diaLigado.data)
    : [];
  const turnosComFoto = diaLigado
    ? agruparPorTurno(diaLigado.ordinal, diaLigado.data, doDiaComFotos).map(
        (g) => g.turno,
      )
    : [];
  const momentosDoGrupo = momentosDosChips(
    momentos,
    diaLigado,
    filtros.turno,
    doDiaComFotos.map((m) => m.id),
    filtros.momento,
  );
  // o chip Geral: sem dia é a edição inteira; com dia, só aquele dia. A
  // contagem só sai quando ela decide a resposta (precisaContarGeral, a mesma
  // fonte de mostrarGeral): com turno ligado, ou com geral ligado, não decide.
  const contarGeral = precisaContarGeral(filtros.turno, filtros.momento);
  const temGeralNoGrupo = mostrarGeral(
    filtros.dia,
    filtros.turno,
    contarGeral && !diaLigado ? await consultarTemGeral(env.DB, retiro) : false,
    contarGeral && diaLigado
      ? await temGeralDoDia(env.DB, retiro, diaLigado.ordinal, faixas, dias)
      : false,
    filtros.momento,
  );
  // turno do momento ligado, para saber se ele sobrevive à troca de turno
  // (turno null = "Geral", que não tem turno)
  const momentoLigado = momentos.find((m) => m.id === filtros.momento);
  const momentoAtivo: { turno: Turno | null } | null =
    filtros.momento === undefined
      ? null
      : {
          turno:
            momentoLigado && diaLigado
              ? turnoDoMomento(diaLigado.ordinal, momentoLigado.dia, momentoLigado.inicio)
              : null,
        };
  const topo = topoDaGrade({
    filtros,
    dias,
    momento:
      momentoLigado && momentoAtivo
        ? { nome: momentoLigado.nome, turno: momentoAtivo.turno }
        : null,
    musicas,
    eventos: eventosComFotos,
    albuns: albunsPublicos,
    fotos: total - videos,
    videos,
    pagina: pag.pagina,
    paginas: pag.paginas,
  });

  // lightbox: foto pedida fora da página atual (URL manual) abre isolada —
  // no contexto do álbum quando o filtro é de álbum
  const fotoBruta = url.searchParams.get("foto");
  let fotoIsolada = null;
  if (fotoBruta && /^\d+$/.test(fotoBruta) && !itens.some((i) => i.id === Number(fotoBruta))) {
    if (filtros.album) {
      fotoIsolada = await itemDoAlbumPorId(
        env.DB,
        retiro,
        filtros.album,
        Number(fotoBruta),
        env.MIDIA_URL_PUBLICA,
      );
    } else {
      const linha = await env.DB.prepare(
        `SELECT ${COLUNAS_GRADE} ${DE_FOTOS} AND f.id = ?`,
      )
        .bind(retiro.id, Number(fotoBruta))
        .first<LinhaFotoGaleria>();
      if (linha) fotoIsolada = itemGaleria(linha, retiro.titulo, env.MIDIA_URL_PUBLICA);
    }
  }

  return {
    retiro,
    dias,
    filtros,
    topo,
    total,
    pag,
    itens,
    fotoIsolada,
    momentosDoGrupo,
    eventosComFotos,
    temGeralNoGrupo,
    momentoAtivo,
    musicas,
    albunsPublicos,
    turnosComFoto,
  };
}

export default function Fotos({ loaderData }: Route.ComponentProps) {
  const {
    retiro,
    dias,
    filtros,
    topo,
    pag,
    itens,
    fotoIsolada,
    momentosDoGrupo,
    eventosComFotos,
    temGeralNoGrupo,
    momentoAtivo,
    musicas,
    albunsPublicos,
    turnosComFoto,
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
  // regras de cada troca (página 1, lightbox fechado, excludentes, turno
  // preso ao dia) em mudancasDoFiltro, testada em galeria.test.ts
  const urlFiltro = (chave: string, valor: string | null) =>
    url(mudancasDoFiltro(chave, valor, momentoAtivo ?? undefined));

  const { linhas, grupos, aberto } = arranjarFiltros(
    {
      filtros,
      dias,
      turnos: turnosDosChips(filtros.dia, turnosComFoto, filtros.turno),
      momentos: momentosDoGrupo,
      geral: temGeralNoGrupo,
      albuns: albunsPublicos,
      eventos: eventosComFotos,
      musicas,
    },
    urlFiltro,
  );
  const temFiltro = Object.keys(filtros).length > 0;

  const fotoBruta = params.get("foto");
  const indice = fotoBruta ? itens.findIndex((i) => i.id === Number(fotoBruta)) : -1;
  const aberta = indice >= 0 ? itens[indice] : fotoIsolada;
  const anterior = indice > 0 ? itens[indice - 1] : null;
  const proxima = indice >= 0 && indice < itens.length - 1 ? itens[indice + 1] : null;
  const abertura = aberturaPelaGrade(Boolean(aberta), state, MARCA_DA_ABA);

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
          e o leitor de tela não alcançam chips, paginação nem miniaturas, que
          trocariam a URL por baixo da foto. O menu do topo (root.tsx) ainda
          fica de fora: limite conhecido, registrado no PR #20. */}
      <div inert={aberta ? true : undefined}>
        <header className="topo">
          <LinkDeVoltar para={`/retiros/${retiro.slug}`} destino={retiro.titulo} />
          <h1 className="titulo">
            {topo.coracao && <Coracao cor={topo.coracao.cor} tamanho={30} />}
            <span>{topo.titulo}</span>
          </h1>
          {topo.linha && <p className="subtitulo">{topo.linha}</p>}
        </header>
        <ChipsFiltros linhas={linhas} grupos={grupos} abertoDeInicio={aberto} />
        {itens.length === 0 ? (
          <div className="vazia">
            <p>{temFiltro ? "Nenhuma foto com estes filtros." : "Nenhuma foto ainda."}</p>
            {temFiltro && (
              <Link to={caminho} replace className="botao">
                Ver todas as fotos
              </Link>
            )}
          </div>
        ) : (
          <div className="fotos">
            <GradeFotos
              itens={itens}
              urlItem={(item) => url({ foto: String(item.id) })}
              estadoItem={abertura.estado}
              substituirItem={abertura.substituir}
            />
          </div>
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
                <IconeArrowLeft tamanho={18} />
                Anterior
              </Link>
            ) : (
              <span aria-hidden="true" />
            )}
            <span>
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
                <IconeArrowRight tamanho={18} />
              </Link>
            ) : (
              <span aria-hidden="true" />
            )}
          </nav>
        )}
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
