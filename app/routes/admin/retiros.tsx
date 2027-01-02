import { useEffect, useState } from "react";
import { Form, Link, useFetcher, useRevalidator, useSearchParams } from "react-router";
import type { Route } from "./+types/retiros";
import { Eram, useCampos } from "~/componentes/campos-da-tela";
import { Aviso, foiExcluido, FraseDaResposta } from "~/componentes/frase-do-formulario";
import { JanelaDeExcluir } from "~/componentes/janela-de-excluir";
import { juntarCampos } from "~/lib/campos";
import { pedirAoSite } from "~/lib/conexao.client";
import { contextoCloudflare } from "~/lib/contexto";
import { naoSalvou } from "~/lib/corrente";
import { listarDiasLogicos, momentosForaDosDias } from "~/lib/cronograma";
import {
  acoesDoUpload,
  type CampoDaEdicao,
  camposDaEdicao,
  type CamposDaEdicao,
  type EdicaoLida,
  lerCamposDaEdicao,
  marcaDaEdicao,
  nomeDaEdicao,
  oQueMudouNaEdicao,
  perguntaDaEdicao,
  recusaDaEdicao,
  recusaDoEndereco,
} from "~/lib/edicoes";
import { LEITURA_DAS_EDICOES, lerEdicoes } from "~/lib/edicoes.server";
import { fraseDoErro, type Gravar, lerEGravar } from "~/lib/ler-e-gravar.server";
import { jaTinhaExcluido, mudouAPergunta } from "~/lib/outra-pessoa";
import {
  feito,
  perguntar,
  recusar,
  recusarExcluido,
  type Resposta,
  salvou,
} from "~/lib/resposta-do-formulario";
import { aplicarRetag } from "~/lib/retag.server";
import { slugify } from "~/lib/slug";
import type { Momento } from "~/lib/tipos";

export { relerSeMudou as shouldRevalidate } from "~/lib/resposta-do-formulario";

export function meta() {
  return [{ title: "Gestão de retiros | Grupo Recomeçar" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  return { retiros: await lerEdicoes(context.get(contextoCloudflare).env.DB) };
}

// O que vai para as colunas, na ordem dos dois comandos. Campo vazio que pode faltar vira nulo.
const valores = (c: CamposDaEdicao) => [
  c.serie,
  Number(c.numero),
  c.slug,
  c.titulo,
  c.data_pre || null,
  c.data_dia1,
  c.data_dia2,
  c.data_dia3,
  c.padroeiro_nome || null,
  c.padroeiro_invocacao || null,
  c.link_drive || null,
  Number(c.publicado),
];

export async function action({ request, context }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const form = await request.formData();
  const intent = form.get("intent");
  const id = Number(form.get("id"));
  const campos = lerCamposDaEdicao(form);

  const responder = async (edicoes: EdicaoLida[], gravar: Gravar) => {
    const agora = edicoes.find((e) => e.id === id);

    if (intent === "excluir") {
      if (agora === undefined) {
        return feito<CampoDaEdicao>({ salvo: jaTinhaExcluido(form.get("quem")) });
      }
      // só sai o que a pergunta mostrou, e a edição com foto não sai
      if (!perguntaDaEdicao(agora).pode || form.get("previa") !== marcaDaEdicao(agora)) {
        return recusar<CampoDaEdicao>(mudouAPergunta("esta edição"), { reler: true });
      }
      await gravar([db.prepare("DELETE FROM retiros WHERE id = ?").bind(id)]);
      return feito<CampoDaEdicao>();
    }

    if (intent === "criar") {
      const nova = { ...campos, slug: campos.slug || slugify(`${campos.numero} ${campos.serie}`) };
      const erro = recusaDaEdicao(nova, edicoes, null);
      // a frase diz que a edição repetida está na lista
      if (erro) return recusar<CampoDaEdicao>(erro, { reler: true });
      await gravar([
        db
          .prepare(
            `INSERT INTO retiros (serie, numero, slug, titulo, data_pre, data_dia1,
               data_dia2, data_dia3, padroeiro_nome, padroeiro_invocacao,
               link_drive, publicado)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(...valores(nova)),
      ]);
      return feito<CampoDaEdicao>();
    }

    if (intent !== "editar") return recusar<CampoDaEdicao>("Ação desconhecida.");

    const era = lerCamposDaEdicao(form, "era_");
    if (agora === undefined) {
      return recusarExcluido<CampoDaEdicao>(`a edição ${nomeDaEdicao(era)}`, id);
    }
    const noBanco = camposDaEdicao(agora);
    const juntou = juntarCampos(campos, era, noBanco, ["serie", "numero"]);
    if (juntou.choques.length > 0) return perguntar(juntou, noBanco, oQueMudouNaEdicao, id);
    const { ficam } = juntou;
    // Slug nunca é recalculado de série/número/título: vai para o banco o que está no campo.
    const travado = ficam.slug === agora.slug ? null : recusaDoEndereco(agora);
    if (travado) return recusar<CampoDaEdicao>(naoSalvou(travado), { id, reler: true });
    const erro = recusaDaEdicao(ficam, edicoes, id);
    if (erro) return recusar<CampoDaEdicao>(erro, { id, reler: true });
    await gravar([
      db
        .prepare(
          `UPDATE retiros SET serie = ?, numero = ?, slug = ?, titulo = ?,
             data_pre = ?, data_dia1 = ?, data_dia2 = ?, data_dia3 = ?,
             padroeiro_nome = ?, padroeiro_invocacao = ?, link_drive = ?,
             publicado = ?
           WHERE id = ?`,
        )
        .bind(...valores(ficam), id),
    ]);

    // Datas editadas com cronograma existente: momentos cujo dia lógico
    // saiu do intervalo geram aviso (nunca bloqueio), e o re-tag roda como
    // em qualquer mudança que afeta o match.
    const { results: momentos } = await db
      .prepare("SELECT * FROM momentos WHERE retiro_id = ?")
      .bind(id)
      .all<Momento>();
    const fora = momentosForaDosDias(
      momentos,
      listarDiasLogicos({ ...ficam, data_pre: ficam.data_pre || null }),
    );
    await aplicarRetag(db, id);
    return salvou(campos, ficam, oQueMudouNaEdicao, {
      id,
      aviso:
        fora.length > 0
          ? `Aviso: Momentos com dia lógico fora das datas do retiro: ${fora
              .map((m) => `"${m.nome}" (${m.dia})`)
              .join(", ")}. Ajuste as datas ou o cronograma.`
          : null,
    });
  };

  try {
    return await lerEGravar(db, LEITURA_DAS_EDICOES, responder);
  } catch (e) {
    return recusar<CampoDaEdicao>(fraseDoErro(e), { id: intent === "editar" ? id : null });
  }
}

const NOVA: CamposDaEdicao = {
  serie: "Recomeçar",
  numero: "",
  slug: "",
  titulo: "",
  data_pre: "",
  data_dia1: "",
  data_dia2: "",
  data_dia3: "",
  padroeiro_nome: "",
  padroeiro_invocacao: "",
  link_drive: "",
  publicado: "0",
};

export default function AdminRetiros({
  loaderData: { retiros },
  actionData,
}: Route.ComponentProps) {
  const [params] = useSearchParams();
  const editandoId = Number(params.get("editar"));
  const editando = retiros.find((r) => r.id === editandoId) ?? null;

  const excluir = useFetcher<typeof action>();
  const [excluindo, setExcluindo] = useState<number | null>(null);
  const alvo = retiros.find((r) => r.id === excluindo);
  const midia = useMidia(alvo?.tem_foto === 1 ? acoesDoUpload(alvo) : null);

  return (
    <main>
      <h1>Gestão de retiros</h1>

      <JanelaDeExcluir
        pergunta={alvo ? perguntaDaEdicao(alvo, midia) : null}
        campos={
          alvo ? { id: String(alvo.id), quem: nomeDaEdicao(alvo), previa: marcaDaEdicao(alvo) } : {}
        }
        pedido={excluir}
        aoFechar={() => setExcluindo(null)}
      />

      <table border={1}>
        <thead>
          <tr>
            <th>Edição</th>
            <th>Endereço</th>
            <th>Datas</th>
            <th>Publicado</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          {retiros.map((r) => (
            <tr key={r.id}>
              <td>
                {r.numero} {r.serie} · {r.titulo}
              </td>
              <td>{r.slug}</td>
              <td>
                {r.data_pre ? `pré ${r.data_pre} · ` : ""}
                {r.data_dia1} a {r.data_dia3}
              </td>
              <td>{r.publicado ? "sim" : "não"}</td>
              <td>
                <Link to={`?editar=${r.id}`}>Editar</Link>{" "}
                <Link to={`/admin/retiros/${r.slug}/cronograma`}>
                  Cronograma
                </Link>{" "}
                <Link to={`/admin/retiros/${r.slug}/preparacao`}>
                  Preparação
                </Link>{" "}
                <Link to={`/admin/retiros/${r.slug}/albuns`}>Álbuns</Link>{" "}
                <Link to={`/admin/retiros/${r.slug}/upload`}>Upload</Link>{" "}
                <Link to={`/admin/retiros/${r.slug}/relogio`}>Relógio</Link>{" "}
                <button
                  type="button"
                  onClick={() => {
                    excluir.reset();
                    setExcluindo(r.id);
                  }}
                >
                  Excluir
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{editando ? `Editar: ${editando.titulo}` : "Nova edição"}</h2>
      <FormularioDaEdicao
        key={editando?.id ?? "nova"}
        edicao={editando}
        // a da edição que saiu da lista não é da nova
        resposta={actionData?.id === (editando?.id ?? null) ? actionData : undefined}
      />
    </main>
  );
}

// As fotos e os vídeos da edição, quando a janela de excluir abre. Sem resposta, o título dela fica
// sem a conta. Se não há mais nenhum, a lista está velha, e a tela lê de novo.
function useMidia(acoes: string | null) {
  const [midia, setMidia] = useState<{ fotos: number; videos: number } | null>(null);
  const { revalidate } = useRevalidator();
  useEffect(() => {
    if (acoes === null) return;
    let vale = true;
    pedirAoSite(acoes, { intent: "contar" }).then(
      ({ fotos, videos }) => {
        if (!vale) return;
        const conta = { fotos: Number(fotos), videos: Number(videos) };
        if (conta.fotos + conta.videos > 0) setMidia(conta);
        else void revalidate();
      },
      () => {},
    );
    return () => {
      vale = false;
      setMidia(null);
    };
  }, [acoes]);
  return midia;
}

function FormularioDaEdicao({
  edicao,
  resposta,
}: {
  // nula na edição nova
  edicao: EdicaoLida | null;
  resposta: Resposta<CampoDaEdicao> | undefined;
}) {
  const noBanco = edicao ? camposDaEdicao(edicao) : NOVA;
  const { eram, campo, caixa, formulario } = useCampos(noBanco, resposta, ["serie", "numero"]);
  const travado = edicao && recusaDoEndereco(edicao);
  return (
    <Form {...formulario} method="post" preventScrollReset>
      <input type="hidden" name="intent" value={edicao ? "editar" : "criar"} />
      {edicao && (
        <>
          <input type="hidden" name="id" value={edicao.id} />
          {/* travado, o endereço é o do banco, também se a pessoa já tinha digitado outro */}
          <Eram campos={travado ? { ...eram, slug: noBanco.slug } : eram} />
        </>
      )}
      <p>
        <label>
          Série{" "}
          <select {...campo("serie")}>
            <option>Recomeçar</option>
            <option>Renascer</option>
          </select>
        </label>{" "}
        <label>
          Número <input {...campo("numero")} type="number" min={1} required />
        </label>
      </p>
      {/* o que não muda vira texto: um campo desligado parece igual aos outros */}
      {travado ? (
        <div>
          <p>
            Endereço <span className="campo-travado">{noBanco.slug}</span>
            <input type="hidden" name="slug" value={noBanco.slug} />
          </p>
          <div className="razao-da-trava">
            <Aviso>{travado}</Aviso>
          </div>
        </div>
      ) : (
        <p>
          <label>
            Endereço{" "}
            <input {...campo("slug")} placeholder="em branco: gera de número+série" />
          </label>
        </p>
      )}
      <p>
        <label>
          Título <input {...campo("titulo")} required />
        </label>
      </p>
      <p>
        <label>
          Pré-retiro (opcional) <input {...campo("data_pre")} type="date" />
        </label>{" "}
        <label>
          Dia 1 <input {...campo("data_dia1")} type="date" required />
        </label>{" "}
        <label>
          Dia 2 <input {...campo("data_dia2")} type="date" required />
        </label>{" "}
        <label>
          Dia 3 <input {...campo("data_dia3")} type="date" required />
        </label>
      </p>
      <p>
        <label>
          Padroeiro <input {...campo("padroeiro_nome")} />
        </label>{" "}
        <label>
          Invocação <input {...campo("padroeiro_invocacao")} />
        </label>
      </p>
      <p>
        <label>
          Link do Drive (edições antigas) <input {...campo("link_drive")} type="url" />
        </label>
      </p>
      <p>
        <label>
          <input {...caixa("publicado")} /> Publicado
        </label>
      </p>
      <p>
        {!foiExcluido(resposta) && <button type="submit">{edicao ? "Salvar" : "Criar"}</button>}{" "}
        {edicao && <Link to="/admin/retiros">Cancelar</Link>}
      </p>
      <FraseDaResposta resposta={resposta} />
    </Form>
  );
}
