import { Link, useRevalidator } from "react-router";
import type { Route } from "./+types/upload";
import {
  EnvioUpload,
  type EventoDoUpload,
  type MomentoDoUpload,
} from "~/componentes/envio-upload";
import { GradeApagar } from "~/componentes/grade-apagar";
import {
  COLUNAS_ACERVO,
  consultaAcervoAdmin,
  legendaAcervo,
  type LinhaAcervo,
} from "~/lib/acervo-admin.server";
import { contextoCloudflare } from "~/lib/contexto";
import { faixasDosDias } from "~/lib/faixas";
import {
  FOTOS_POR_PAGINA,
  diasDoRetiro,
  itemGaleria,
  paginar,
} from "~/lib/galeria";
import type { AjusteDoBanco } from "~/lib/relogio";
import { lerAjustes } from "~/lib/relogio.server";
import { ORDEM_CRONOLOGICA } from "~/lib/retiro-publico.server";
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
    `SELECT id, nome, dia, inicio, fim FROM momentos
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

  return {
    retiro,
    dias,
    momentos,
    eventos,
    ajustes,
    acervo,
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

export default function AdminUpload({ loaderData }: Route.ComponentProps) {
  const { retiro, dias, momentos, eventos, ajustes, acervo, total, pag, filtros } =
    loaderData;
  const revalidador = useRevalidator();
  const acao = `/admin/retiros/${retiro.slug}/upload/acao`;
  // envio ou apagar mudam o acervo: a grade busca de novo
  const recarregar = () => void revalidador.revalidate();

  return (
    <main>
      <h1>Upload do {retiro.titulo}</h1>
      <p>
        <Link to="/admin/retiros">← Retiros</Link>
      </p>
      <EnvioUpload
        enderecoDaAcao={acao}
        dias={dias}
        momentos={momentos}
        eventos={eventos}
        ajustes={ajustes}
        aoEnviar={recarregar}
      />
      <GradeApagar
        enderecoDaAcao={acao}
        itens={acervo}
        total={total}
        pag={pag}
        dias={dias}
        momentos={momentos}
        filtros={filtros}
        aoApagar={recarregar}
      />
    </main>
  );
}
