import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigation,
  useRevalidator,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import type { Route } from "./+types/upload";
import {
  EnvioUpload,
  type EventoDoUpload,
  type MomentoDoUpload,
} from "~/componentes/envio-upload";
import { GradeApagar } from "~/componentes/grade-apagar";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import {
  abaDoEndereco,
  criarLeituraDoAcervo,
  enderecoDaAba,
  esperandoALista,
  queryDaTela,
  type AbaDoUpload,
  type Atraso,
  type Novidade,
} from "~/lib/abas-do-upload";
import {
  COLUNAS_ACERVO,
  consultaAcervoAdmin,
  legendaAcervo,
  type LinhaAcervo,
} from "~/lib/acervo-admin.server";
import { esperarOSite, venceuOLogin } from "~/lib/conexao.client";
import { contextoCloudflare } from "~/lib/contexto";
import { faixasDosDias } from "~/lib/faixas";
import { milhar } from "~/lib/formato";
import {
  FOTOS_POR_PAGINA,
  diasDoRetiro,
  itemGaleria,
  paginar,
} from "~/lib/galeria";
import { COLUNAS_DA_JANELA } from "~/lib/motor";
import type { AjusteDoBanco } from "~/lib/relogio";
import { lerAjustes } from "~/lib/relogio.server";
import { ORDEM_CRONOLOGICA } from "~/lib/retiro-publico.server";
import { resultadoDoApagar } from "~/lib/tela-da-edicao";
import type { Retiro } from "~/lib/tipos";

export function meta() {
  return [{ title: "Upload | Grupo Recomeçar" }];
}

async function carregarRetiro(db: D1Database, slug: string): Promise<Retiro> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiro(env.DB, params.edicao);
  const dias = diasDoRetiro(retiro);

  // cronograma e eventos: os lugares do modo manual e a prévia do motor
  const { results: momentos } = await env.DB.prepare(
    `SELECT ${COLUNAS_DA_JANELA}, nome, dia FROM momentos
      WHERE retiro_id = ? ORDER BY inicio, id`,
  )
    .bind(retiro.id)
    .all<MomentoDoUpload>();
  const { results: eventos } = await env.DB.prepare(
    "SELECT id, nome, data, horario FROM eventos WHERE retiro_id = ?",
  )
    .bind(retiro.id)
    .all<EventoDoUpload>();
  // ajustes de relógio da edição: o cartão calcula o lugar pela hora corrigida,
  // com os mesmos dados que o servidor usa no gravar
  const ajustes: AjusteDoBanco[] = await lerAjustes(env.DB, retiro.id);

  // grade do apagar: o acervo inteiro da edição (consulta e prova em
  // acervo-admin.server.ts)
  const url = new URL(request.url);
  const consulta = consultaAcervoAdmin(
    retiro.id,
    {
      dia: url.searchParams.get("dia") ?? undefined,
      momento: url.searchParams.get("momento") ?? undefined,
    },
    faixasDosDias(
      dias.map((d) => d.data),
      momentos,
    ),
    dias,
  );
  const contagem = await env.DB.prepare(`SELECT COUNT(*) AS total ${consulta.de}`)
    .bind(...consulta.binds)
    .first<{ total: number }>();
  const total = contagem?.total ?? 0;
  const pag = paginar(total, url.searchParams.get("pagina") ?? undefined);
  const { results } = await env.DB.prepare(
    `SELECT ${COLUNAS_ACERVO} ${consulta.de} ${ORDEM_CRONOLOGICA} LIMIT ? OFFSET ?`,
  )
    .bind(...consulta.binds, FOTOS_POR_PAGINA, pag.offset)
    .all<LinhaAcervo>();
  const acervo = results.map((l) => ({
    ...itemGaleria(l, retiro.titulo, env.MIDIA_URL_PUBLICA),
    legenda: legendaAcervo(l),
    emAlbum: l.em_album === 1,
    chave: l.arquivo_r2,
  }));

  // o número da segunda aba é o da edição inteira, também com filtro
  const naEdicao = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM fotos WHERE retiro_id = ?",
  )
    .bind(retiro.id)
    .first<{ total: number }>();

  return {
    retiro,
    dias,
    momentos,
    eventos,
    ajustes,
    acervo,
    naEdicao: naEdicao?.total ?? 0,
    total,
    pag,
    filtros: {
      dia: consulta.filtros.dia ?? "",
      momento:
        consulta.filtros.momento === undefined
          ? ""
          : String(consulta.filtros.momento),
    },
  };
}

// As ações vivem na resource route irmã (upload-acao.ts, POST em ./acao):
// rota com componente devolveria o HTML do documento num POST puro.

// Mora aqui fora porque o clientLoader e o shouldRevalidate também moram.
const leituraDoAcervo =
  criarLeituraDoAcervo<Awaited<ReturnType<Route.ClientLoaderArgs["serverLoader"]>>>(
    venceuOLogin,
  );

// Sem resposta do site, a tela fica com a última lista. O hydrate guarda também a que veio
// com a página.
export function clientLoader({ request, params, serverLoader }: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  return leituraDoAcervo.ler(params.edicao, url, serverLoader, request.signal);
}
clientLoader.hydrate = true as const;

export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return defaultShouldRevalidate && leituraDoAcervo.precisa(currentUrl, nextUrl);
}

// Quando só a edição muda no endereço, a tela recomeça vazia: sem a chave, o lote
// montado numa edição passaria para a outra.
export default function AdminUpload({ loaderData, params }: Route.ComponentProps) {
  return <TelaDeUpload key={params.edicao} loaderData={loaderData} />;
}

function TelaDeUpload({ loaderData }: Pick<Route.ComponentProps, "loaderData">) {
  const { retiro, dias, momentos, eventos, ajustes, acervo, naEdicao, total, pag, filtros } =
    loaderData;
  const agora = useLocation();
  const { location: indoPara } = useNavigation();
  const params = queryDaTela(agora, indoPara);
  const aba = abaDoEndereco(params);
  const revalidador = useRevalidator();
  // mora aqui porque o envio, que é da outra aba, também tira o resultado da tela
  const [resultado, acontecer] = useReducer(resultadoDoApagar, null);
  const acao = `/admin/retiros/${retiro.slug}/upload/acao`;
  // envio ou apagar mudam o acervo: a grade busca de novo
  const recarregar = (novidade: Novidade | null) =>
    void leituraDoAcervo.pedir(retiro.slug, novidade, () => revalidador.revalidate());

  // a lista de antes se atualiza sozinha quando o site volta
  const atraso = "atraso" in loaderData ? loaderData.atraso : null;
  const lerDeNovo = useEffectEvent(() => recarregar(null));
  // A causa vem com o atraso e pode mudar na espera: a internet volta com o login já vencido.
  // Na dúvida do "Apagar", com a lista em dia, quem sabe dela é a grade. Vale a última resposta.
  const [soube, setSoube] = useState<{ atraso: Atraso | null; login: boolean } | null>(null);
  const aoSaber = useCallback((login: boolean) => setSoube({ atraso, login }), [atraso]);
  useEffect(() => {
    if (!atraso) return;
    return esperarOSite(
      acao,
      () => lerDeNovo(),
      (causa) => aoSaber(causa === "login"),
    );
  }, [atraso, acao, aoSaber]);

  // Trocar de aba leva ao alto na hora. O roteador só rola quando a navegação termina,
  // e com uma leitura no meio a pessoa já estaria descendo pelos cartões.
  const abaDeAntes = useRef(aba);
  useLayoutEffect(() => {
    if (abaDeAntes.current !== aba) window.scrollTo(0, 0);
    abaDeAntes.current = aba;
  }, [aba]);

  return (
    <main className="trabalho">
      <header className="trabalho-topo">
        <LinkDeVoltar para="/admin/retiros" destino="Retiros" />
        <h1>Upload do {retiro.titulo}</h1>
      </header>
      <nav aria-label="Partes da tela" className="partes">
        <Parte qual="enviar" ligada={aba} params={params}>
          Enviar
        </Parte>
        <Parte qual="edicao" ligada={aba} params={params}>
          Fotos e vídeos da edição ({milhar(naEdicao)})
        </Parte>
      </nav>
      {/* As duas partes ficam montadas, e trocar de aba só esconde uma: o lote, o que
          está marcado e as prévias prontas só existem na memória da tela. */}
      <div className="trabalho-corpo">
        <EnvioUpload
          enderecoDaAcao={acao}
          dias={dias}
          momentos={momentos}
          eventos={eventos}
          ajustes={ajustes}
          escondida={aba !== "enviar"}
          aoComecar={() => acontecer({ tipo: "enviou" })}
          aoTerminar={() => acontecer({ tipo: "terminou-o-envio" })}
          aoEnviar={(entrou) => recarregar(entrou ? "envio" : null)}
        />
        <GradeApagar
          enderecoDaAcao={acao}
          params={params}
          itens={acervo}
          naEdicao={naEdicao}
          total={total}
          pag={pag}
          dias={dias}
          momentos={momentos}
          filtros={filtros}
          atraso={atraso}
          venceu={soube?.atraso === atraso ? soube.login : undefined}
          aoSaber={aoSaber}
          esperando={esperandoALista(agora, indoPara)}
          escondida={aba !== "edicao"}
          resultado={resultado}
          aoAcontecer={acontecer}
          aoApagar={(saiu) => recarregar(saiu ? "apagar" : null)}
        />
      </div>
    </main>
  );
}

function Parte({
  qual,
  ligada,
  params,
  children,
}: {
  qual: AbaDoUpload;
  ligada: AbaDoUpload;
  params: URLSearchParams;
  children: React.ReactNode;
}) {
  const estaLigada = qual === ligada;
  return (
    <Link
      to={enderecoDaAba(params, qual)}
      replace
      // quem leva ao alto é a própria tela, na hora da troca
      preventScrollReset
      // a aba já ligada não navega: a leitura do acervo desmarcaria a segunda parte
      onClick={(e) => {
        if (estaLigada) e.preventDefault();
      }}
      aria-current={estaLigada ? "page" : undefined}
      className={estaLigada ? "parte com-pes" : "parte"}
    >
      {children}
    </Link>
  );
}
