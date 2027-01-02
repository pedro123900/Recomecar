import { useState } from "react";
import { Form, Link, useFetcher } from "react-router";
import type { Route } from "./+types/albuns";
import { Eram, useCampos } from "~/componentes/campos-da-tela";
import { Coracao } from "~/componentes/coracao";
import { foiExcluido, FraseDaResposta } from "~/componentes/frase-do-formulario";
import { IconeCaretDown } from "~/componentes/icones";
import { JanelaDeExcluir } from "~/componentes/janela-de-excluir";
import {
  camposDoAlbum,
  type CampoDoAlbum,
  lerCamposDoAlbum,
  marcaDoAlbum,
  oQueMudouNoAlbum,
  perguntaDoAlbum,
  validarCor,
  validarNome,
} from "~/lib/albuns";
import { type AlbumLido, leituraDosAlbuns } from "~/lib/albuns.server";
import { juntarCampos, type Valores } from "~/lib/campos";
import { contextoCloudflare } from "~/lib/contexto";
import { PALETA, opcoesDeCor, type OpcaoDeCor } from "~/lib/coracoes";
import { acharEdicao } from "~/lib/edicoes.server";
import { fraseDoErro, type Gravar, lerEGravar } from "~/lib/ler-e-gravar.server";
import { esquecerLista } from "~/lib/lista-do-acervo.server";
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
import type { Retiro } from "~/lib/tipos";

export { relerSeMudou as shouldRevalidate } from "~/lib/resposta-do-formulario";

export function meta() {
  return [{ title: "Álbuns | Grupo Recomeçar" }];
}

async function carregarRetiro(db: D1Database, slug: string): Promise<Retiro> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);

  // álbum vazio aparece aqui (LEFT JOIN) e some do público
  const { results: albuns } = await db
    .prepare(
      `SELECT a.id, a.nome, a.grupo, a.cor, a.ordem, a.exclusivo,
              COUNT(f.id) AS total, COALESCE(SUM(f.tipo = 'video'), 0) AS videos
         FROM albuns a LEFT JOIN album_fotos af ON af.album_id = a.id
              LEFT JOIN fotos f ON f.id = af.foto_id
        WHERE a.retiro_id = ?
        GROUP BY a.id ORDER BY a.ordem, a.id`,
    )
    .bind(retiro.id)
    .all<AlbumLido>();

  return { retiro, albuns };
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const form = await request.formData();
  const intent = form.get("intent");
  const id = Number(form.get("id")) || null;
  const retiro = await acharEdicao(db, params.edicao);
  if (retiro === null) {
    const nada = intent === "excluir" ? "Nada foi excluído." : "Nada foi salvo.";
    return recusarSemEdicao<CampoDoAlbum>(nada, id);
  }
  const campos = lerCamposDoAlbum(form);

  const responder = async (albuns: AlbumLido[], gravar: Gravar) => {
    const agora = albuns.find((a) => a.id === id);

    if (intent === "excluir") {
      if (agora === undefined) {
        return feito<CampoDoAlbum>({ salvo: jaTinhaExcluido(campos.nome) });
      }
      if (form.get("previa") !== marcaDoAlbum(agora)) {
        return recusar<CampoDoAlbum>(mudouAPergunta("este álbum"), { id, reler: true });
      }
      // CASCADE apaga os vínculos; as fotos voltam ao tempo sozinhas
      // (exclusividade é computada na consulta, nada a re-taggear)
      await gravar([
        db.prepare("DELETE FROM albuns WHERE id = ? AND retiro_id = ?").bind(id, retiro.id),
        esquecerLista(db, retiro.id),
      ]);
      return feito<CampoDoAlbum>();
    }
    if (intent !== "adicionar" && intent !== "editar") {
      return recusar<CampoDoAlbum>("Ação desconhecida.");
    }

    let ficam = campos;
    if (intent === "editar") {
      const era = lerCamposDoAlbum(form, "era_");
      if (agora === undefined) return recusarExcluido<CampoDoAlbum>(`o álbum ${era.nome}`, id);
      const noBanco = camposDoAlbum(agora);
      const juntou = juntarCampos(campos, era, noBanco, ["nome"]);
      if (juntou.choques.length > 0) return perguntar(juntou, noBanco, oQueMudouNoAlbum, id);
      ficam = juntou.ficam;
    }
    const { nome } = ficam;
    const [grupo, cor] = [ficam.grupo || null, ficam.cor || null];
    if (!nome) return recusar<CampoDoAlbum>("Preencha o nome.", { id });
    const outros = albuns.filter((a) => a.id !== id).map((a) => a.nome);
    const erro =
      validarNome(nome, outros) ?? (grupo ? validarNome(grupo, []) : null) ?? validarCor(cor);
    if (erro) return recusar<CampoDoAlbum>(erro, { id, reler: true });
    const valores = [nome, grupo, cor, Number(ficam.ordem), Number(ficam.exclusivo)];
    await gravar(
      intent === "adicionar"
        ? [
            db
              .prepare(
                `INSERT INTO albuns (nome, grupo, cor, ordem, exclusivo, retiro_id)
                 VALUES (?, ?, ?, ?, ?, ?)`,
              )
              .bind(...valores, retiro.id),
          ]
        : [
            db
              .prepare(
                `UPDATE albuns SET nome = ?, grupo = ?, cor = ?, ordem = ?, exclusivo = ?
                  WHERE id = ? AND retiro_id = ?`,
              )
              .bind(...valores, id, retiro.id),
            esquecerLista(db, retiro.id),
          ],
    );
    return salvou(campos, ficam, oQueMudouNoAlbum, { id });
  };

  try {
    return await lerEGravar(db, leituraDosAlbuns(retiro.id), responder);
  } catch (e) {
    return recusar<CampoDoAlbum>(fraseDoErro(e), { id });
  }
}

// Seletor da cor do coração: quem digitava ❤️ no nome de pasta do Drive escolhe
// aqui. Vem fechado, com a cor escolhida à vista, porque a página tem um
// formulário por álbum, e 30 cores abertas em cada um a deixariam enorme.
function SeletorCor({
  doAlbum,
  cor,
  aoEscolher,
}: {
  // a cor gravada, que pode estar fora da paleta
  doAlbum: string;
  cor: string;
  aoEscolher: (cor: string) => void;
}) {
  const opcoes = opcoesDeCor(doAlbum);
  const escolhida = opcoes.find((o) => o.valor === cor) ?? opcoes.find((o) => o.marcada)!;
  const radio = (opcao: OpcaoDeCor) => (
    <>
      <input
        type="radio"
        name="cor"
        value={opcao.valor}
        aria-label={opcao.nome}
        checked={opcao === escolhida}
        onChange={() => aoEscolher(opcao.valor)}
      />
      <Coracao cor={opcao.valor || null} tamanho={30} />
    </>
  );
  return (
    <details className="cores">
      <summary>
        Cor: <Coracao cor={escolhida.valor || null} tamanho={20} />
        {escolhida.nome}
        <IconeCaretDown tamanho={13} />
      </summary>
      <div role="radiogroup" aria-label="Cor do coração">
        {/* uma família de seis cores por linha */}
        <div className="cores-familias">
          {opcoes.slice(0, PALETA.length).map((opcao) => (
            <label key={opcao.valor} title={opcao.nome}>
              {radio(opcao)}
            </label>
          ))}
        </div>
        {/* a cor antiga, fora da paleta, quando é ela a do álbum, e o Sem cor */}
        {opcoes.slice(PALETA.length).map((opcao) => (
          <label key={opcao.valor} className="cores-solta">
            {radio(opcao)}
            {opcao.nome}
          </label>
        ))}
      </div>
    </details>
  );
}

const NOVO: Valores<CampoDoAlbum> = { nome: "", grupo: "", cor: "", ordem: "0", exclusivo: "0" };

function FormularioDoAlbum({
  id = null,
  noBanco = NOVO,
  resposta,
  aoExcluir,
}: {
  // sem ele, é o álbum novo
  id?: number | null;
  noBanco?: Valores<CampoDoAlbum>;
  // a última, se ela fala deste álbum
  resposta: Resposta<CampoDoAlbum> | undefined;
  aoExcluir?: () => void;
}) {
  const { valem, eram, campo, caixa, mudar, formulario } = useCampos(
    noBanco,
    resposta,
    ["nome"],
  );
  return (
    <Form {...formulario} method="post" preventScrollReset>
      <input type="hidden" name="intent" value={id === null ? "adicionar" : "editar"} />
      {id !== null && (
        <>
          <input type="hidden" name="id" value={id} />
          <Eram campos={eram} />
        </>
      )}
      <label>
        Nome <input {...campo("nome")} required />
      </label>{" "}
      <label>
        Grupo <input {...campo("grupo")} list="grupos-existentes" />
      </label>{" "}
      <label>
        Ordem <input {...campo("ordem")} type="number" style={{ width: "4em" }} />
      </label>{" "}
      <label>
        Exclusivo <input {...caixa("exclusivo")} />
      </label>
      <SeletorCor doAlbum={noBanco.cor} cor={valem.cor} aoEscolher={(cor) => mudar("cor", cor)} />{" "}
      {!foiExcluido(resposta) && (
        <>
          <button type="submit">{id === null ? "Adicionar" : "Salvar"}</button>{" "}
          {aoExcluir && (
            <button type="button" onClick={aoExcluir}>
              Excluir
            </button>
          )}
        </>
      )}
      <FraseDaResposta resposta={resposta} />
    </Form>
  );
}

export default function AdminAlbuns({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { retiro, albuns } = loaderData;
  const grupos = [...new Set(albuns.map((a) => a.grupo).filter(Boolean))];

  const excluir = useFetcher<typeof action>();
  const [excluindo, setExcluindo] = useState<number | null>(null);
  const alvo = albuns.find((a) => a.id === excluindo);

  return (
    <main>
      <h1>Álbuns do {retiro.titulo}</h1>
      <p>
        <Link to="/admin/retiros">← Retiros</Link>
      </p>
      <p>
        <small>
          As duas fotos da página do retiro saem do álbum{" "}
          <strong>Instagramáveis</strong>, sorteadas a cada visita. Sem foto
          nele, ou com outro nome, o site escolhe duas do retiro.
        </small>
      </p>

      <datalist id="grupos-existentes">
        {grupos.map((g) => (
          <option key={g} value={g!} />
        ))}
      </datalist>

      <JanelaDeExcluir
        pergunta={alvo ? perguntaDoAlbum(alvo) : null}
        campos={alvo ? { id: String(alvo.id), nome: alvo.nome, previa: marcaDoAlbum(alvo) } : {}}
        pedido={excluir}
        aoFechar={() => setExcluindo(null)}
      />

      <table border={1}>
        <thead>
          <tr>
            <th>Álbum (nome, grupo, ordem, exclusivo, cor)</th>
          </tr>
        </thead>
        <tbody>
          {albuns.map((a) => (
            <tr key={a.id}>
              <td>
                <FormularioDoAlbum
                  id={a.id}
                  noBanco={camposDoAlbum(a)}
                  resposta={actionData?.id === a.id ? actionData : undefined}
                  aoExcluir={() => {
                    excluir.reset();
                    setExcluindo(a.id);
                  }}
                />
                <small>
                  <Link to={`/admin/retiros/${retiro.slug}/albuns/${a.id}`}>
                    Curadoria
                  </Link>{" "}
                  · {a.total} {a.total === 1 ? "foto" : "fotos"}
                  {a.total === 0 && " (vazio: não aparece no site)"}
                  {a.exclusivo === 1 &&
                    " · exclusivo: as fotos saem das grades do tempo"}
                </small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Novo álbum</h2>
      <FormularioDoAlbum resposta={actionData?.id === null ? actionData : undefined} />
      <p>
        <small>
          Fotos entram pela curadoria (seleção múltipla), nunca pelo upload.
          Grupo é opcional — um nível, ex.: grupo "Equipes" contém o álbum
          "Anjos".
        </small>
      </p>
    </main>
  );
}
