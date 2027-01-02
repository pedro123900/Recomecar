import { useState } from "react";
import { Form, Link, useFetcher } from "react-router";
import type { Route } from "./+types/preparacao";
import { Eram, useCampos } from "~/componentes/campos-da-tela";
import { foiExcluido, FraseDaResposta } from "~/componentes/frase-do-formulario";
import { JanelaDeExcluir } from "~/componentes/janela-de-excluir";
import { juntarCampos, type Valores } from "~/lib/campos";
import { contextoCloudflare } from "~/lib/contexto";
import { listarDiasLogicos } from "~/lib/cronograma";
import { acharEdicao } from "~/lib/edicoes.server";
import {
  camposDoEvento,
  type CampoDoEvento,
  eventosEmDiasLogicos,
  lerCamposDoEvento,
  marcaDoEvento,
  normalizarHorario,
  oQueMudouNoEvento,
  perguntaDoEvento,
  validarHorarioNaData,
} from "~/lib/eventos";
import { dataPorExtensoPtBr } from "~/lib/galeria";
import { leituraDoRetiro, type RetiroLido } from "~/lib/leitura-do-retiro.server";
import { fraseDoErro, type Gravar, lerEGravar } from "~/lib/ler-e-gravar.server";
import { jaTinhaExcluido, mudouAPergunta } from "~/lib/outra-pessoa";
import {
  feito,
  perguntar,
  recusar,
  recusarExcluido,
  recusarSemEdicao,
  type Resposta,
  salvou,
} from "~/lib/resposta-do-formulario";
import { aplicarRetag } from "~/lib/retag.server";
import type { Retiro } from "~/lib/tipos";

export { relerSeMudou as shouldRevalidate } from "~/lib/resposta-do-formulario";

export function meta() {
  return [{ title: "Preparação | Grupo Recomeçar" }];
}

async function carregarRetiro(db: D1Database, slug: string): Promise<Retiro> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

interface EventoComTotal {
  id: number;
  nome: string;
  data: string;
  horario: string | null;
  total: number;
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);

  // evento vazio aparece aqui (LEFT JOIN) e some do público
  const { results: eventos } = await db
    .prepare(
      `SELECT e.id, e.nome, e.data, e.horario, COUNT(f.id) AS total
         FROM eventos e LEFT JOIN fotos f ON f.evento_id = e.id
        WHERE e.retiro_id = ?
        GROUP BY e.id ORDER BY e.data, e.horario, e.id`,
    )
    .bind(retiro.id)
    .all<EventoComTotal>();

  const avisos = eventosEmDiasLogicos(eventos, listarDiasLogicos(retiro));
  return { retiro, eventos, avisos };
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const form = await request.formData();
  const intent = form.get("intent");
  const id = Number(form.get("id")) || null;
  const retiro = await acharEdicao(db, params.edicao);
  if (retiro === null) {
    const nada = intent === "excluir" ? "Nada foi excluído." : "Nada foi salvo.";
    return recusarSemEdicao<CampoDoEvento>(nada, id);
  }
  const campos = lerCamposDoEvento(form);

  const responder = async ({ eventos }: RetiroLido, gravar: Gravar) => {
    const agora = eventos.find((e) => e.id === id);

    if (intent === "excluir") {
      if (agora === undefined) {
        return feito<CampoDoEvento>({ salvo: jaTinhaExcluido(campos.nome) });
      }
      if (form.get("previa") !== marcaDoEvento(agora)) {
        return recusar<CampoDoEvento>(mudouAPergunta("este evento"), { id, reler: true });
      }
      // SET NULL manda as fotos ao Geral; o re-tag pode reencaixá-las em
      // outro evento da mesma data
      await gravar([
        db.prepare("DELETE FROM eventos WHERE id = ? AND retiro_id = ?").bind(id, retiro.id),
      ]);
      await aplicarRetag(db, retiro.id);
      return feito<CampoDoEvento>();
    }
    if (intent !== "adicionar" && intent !== "editar") {
      return recusar<CampoDoEvento>("Ação desconhecida.");
    }

    let ficam = campos;
    if (intent === "editar") {
      const era = lerCamposDoEvento(form, "era_");
      if (agora === undefined) return recusarExcluido<CampoDoEvento>(`o evento ${era.nome}`, id);
      const noBanco = camposDoEvento(agora);
      const juntou = juntarCampos(campos, era, noBanco, ["nome"]);
      if (juntou.choques.length > 0) return perguntar(juntou, noBanco, oQueMudouNoEvento, id);
      ficam = juntou.ficam;
    }
    const { nome, data } = ficam;
    const horario = normalizarHorario(ficam.horario);
    if (!nome || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      return recusar<CampoDoEvento>("Preencha nome e data.", { id });
    }
    const erro = validarHorarioNaData(
      horario,
      eventos.filter((e) => e.data === data && e.id !== id),
    );
    if (erro) return recusar<CampoDoEvento>(erro, { id, reler: true });
    await gravar([
      intent === "adicionar"
        ? db
            .prepare("INSERT INTO eventos (retiro_id, nome, data, horario) VALUES (?, ?, ?, ?)")
            .bind(retiro.id, nome, data, horario)
        : db
            .prepare(
              "UPDATE eventos SET nome = ?, data = ?, horario = ? WHERE id = ? AND retiro_id = ?",
            )
            .bind(nome, data, horario, id, retiro.id),
    ]);
    await aplicarRetag(db, retiro.id);
    return salvou(campos, ficam, oQueMudouNoEvento, { id });
  };

  try {
    return await lerEGravar(db, leituraDoRetiro(retiro.id), responder);
  } catch (e) {
    return recusar<CampoDoEvento>(fraseDoErro(e), { id });
  }
}

export default function AdminPreparacao({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { retiro, eventos, avisos } = loaderData;

  const excluir = useFetcher<typeof action>();
  const [excluindo, setExcluindo] = useState<number | null>(null);
  const alvo = eventos.find((e) => e.id === excluindo);

  return (
    <main>
      <h1>Preparação do {retiro.titulo}</h1>
      <p>
        <Link to="/admin/retiros">← Retiros</Link>
      </p>

      {avisos.length > 0 && (
        <ul>
          {avisos.map((a) => (
            <li key={a.id}>
              "{a.nome}" cai num dia lógico do retiro ({a.data}): as janelas do
              cronograma vencem; o evento só recebe fotos fora delas.
            </li>
          ))}
        </ul>
      )}

      <JanelaDeExcluir
        pergunta={alvo ? perguntaDoEvento(alvo) : null}
        campos={alvo ? { id: String(alvo.id), nome: alvo.nome, previa: marcaDoEvento(alvo) } : {}}
        pedido={excluir}
        aoFechar={() => setExcluindo(null)}
      />

      <table border={1}>
        <thead>
          <tr>
            <th>Evento (nome, data, horário)</th>
          </tr>
        </thead>
        <tbody>
          {eventos.map((e) => (
            <tr key={e.id}>
              <td>
                <FormularioDoEvento
                  id={e.id}
                  noBanco={camposDoEvento(e)}
                  resposta={actionData?.id === e.id ? actionData : undefined}
                  aoExcluir={() => {
                    excluir.reset();
                    setExcluindo(e.id);
                  }}
                />
                <small>
                  {dataPorExtensoPtBr(e.data)} · {e.total}{" "}
                  {e.total === 1 ? "foto" : "fotos"}
                  {e.total === 0 && " (vazio: não aparece no site)"}
                </small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Novo evento</h2>
      <Form method="post" preventScrollReset>
        <input type="hidden" name="intent" value="adicionar" />
        <p>
          <label>
            Nome <input name="nome" required />
          </label>{" "}
          <label>
            Data <input name="data" type="date" required />
          </label>{" "}
          <label>
            Horário <input name="horario" type="time" />
          </label>{" "}
          <button type="submit">Adicionar</button>
        </p>
        <FraseDaResposta resposta={actionData?.id === null ? actionData : undefined} />
        <p>
          <small>
            Modo dia inteiro: foto com EXIF na data entra sozinha no evento —
            o upload continua sem nenhum campo. Horário só é necessário com
            mais de um evento na mesma data (desempate).
          </small>
        </p>
      </Form>
    </main>
  );
}

function FormularioDoEvento({
  id,
  noBanco,
  resposta,
  aoExcluir,
}: {
  id: number;
  noBanco: Valores<CampoDoEvento>;
  // a última, se ela fala deste evento
  resposta: Resposta<CampoDoEvento> | undefined;
  aoExcluir: () => void;
}) {
  const { eram, campo, formulario } = useCampos(noBanco, resposta, ["nome"]);
  return (
    <Form {...formulario} method="post" preventScrollReset>
      <input type="hidden" name="intent" value="editar" />
      <input type="hidden" name="id" value={id} />
      <Eram campos={eram} />
      <input {...campo("nome")} required />
      <input {...campo("data")} type="date" required />
      <input {...campo("horario")} type="time" />
      {!foiExcluido(resposta) && (
        <>
          <button type="submit">Salvar</button>{" "}
          <button type="button" onClick={aoExcluir}>
            Excluir
          </button>
        </>
      )}
      <FraseDaResposta resposta={resposta} />
    </Form>
  );
}
