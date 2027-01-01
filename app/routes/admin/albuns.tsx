import { useEffect, useRef, useState } from "react";
import { Form, Link, data } from "react-router";
import type { Route } from "./+types/albuns";
import { Coracao } from "~/componentes/coracao";
import { IconeCaretDown } from "~/componentes/icones";
import { validarCor, validarNome } from "~/lib/albuns";
import { leituraDosAlbuns } from "~/lib/albuns.server";
import { contextoCloudflare } from "~/lib/contexto";
import { PALETA, opcoesDeCor, type OpcaoDeCor } from "~/lib/coracoes";
import { fraseDoErro, lerEGravar } from "~/lib/ler-e-gravar.server";
import { esquecerLista } from "~/lib/lista-do-acervo.server";
import type { Retiro } from "~/lib/tipos";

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

interface AlbumComTotal {
  id: number;
  nome: string;
  grupo: string | null;
  cor: string | null;
  ordem: number;
  exclusivo: number;
  total: number;
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);

  // álbum vazio aparece aqui (LEFT JOIN) e some do público
  const { results: albuns } = await db
    .prepare(
      `SELECT a.id, a.nome, a.grupo, a.cor, a.ordem, a.exclusivo,
              COUNT(af.foto_id) AS total
         FROM albuns a LEFT JOIN album_fotos af ON af.album_id = a.id
        WHERE a.retiro_id = ?
        GROUP BY a.id ORDER BY a.ordem, a.id`,
    )
    .bind(retiro.id)
    .all<AlbumComTotal>();

  return { retiro, albuns };
}

export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);

  const form = await request.formData();
  const intent = form.get("intent");

  try {
    if (intent === "excluir") {
      // CASCADE apaga os vínculos; as fotos voltam ao tempo sozinhas
      // (exclusividade é computada na consulta, nada a re-taggear)
      await db.batch([
        db
          .prepare("DELETE FROM albuns WHERE id = ? AND retiro_id = ?")
          .bind(Number(form.get("id")), retiro.id),
        esquecerLista(db, retiro.id),
      ]);
      return { ok: true };
    }

    const nome = String(form.get("nome") ?? "").trim();
    const grupo = String(form.get("grupo") ?? "").trim() || null;
    const corBruta = String(form.get("cor") ?? "");
    const cor = corBruta === "" ? null : corBruta;
    const ordemBruta = Number(form.get("ordem"));
    const ordem = Number.isInteger(ordemBruta) ? ordemBruta : 0;
    const exclusivo = form.get("exclusivo") ? 1 : 0;
    if (!nome) return data({ erro: "Preencha o nome." }, { status: 400 });

    if (intent !== "adicionar" && intent !== "editar") {
      return data({ erro: "Ação desconhecida." }, { status: 400 });
    }

    const id = intent === "editar" ? Number(form.get("id")) : 0;
    const erro = await lerEGravar(
      db,
      leituraDosAlbuns(retiro.id),
      async (albuns: { id: number; nome: string }[], gravar) => {
        const outros = albuns.filter((a) => a.id !== id).map((a) => a.nome);
        const recusa =
          validarNome(nome, outros) ?? (grupo ? validarNome(grupo, []) : null) ?? validarCor(cor);
        if (recusa) return recusa;
        await gravar(
          intent === "adicionar"
            ? [
                db
                  .prepare(
                    `INSERT INTO albuns (retiro_id, nome, grupo, cor, ordem, exclusivo)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                  )
                  .bind(retiro.id, nome, grupo, cor, ordem, exclusivo),
              ]
            : [
                db
                  .prepare(
                    `UPDATE albuns SET nome = ?, grupo = ?, cor = ?, ordem = ?, exclusivo = ?
                      WHERE id = ? AND retiro_id = ?`,
                  )
                  .bind(nome, grupo, cor, ordem, exclusivo, id, retiro.id),
                esquecerLista(db, retiro.id),
              ],
        );
        return null;
      },
    );
    if (erro) return data({ erro }, { status: 400 });
    return { ok: true };
  } catch (e) {
    return data({ erro: fraseDoErro(e) }, { status: 400 });
  }
}

// Seletor da cor do coração: quem digitava ❤️ no nome de pasta do Drive escolhe
// aqui. Vem fechado, com a cor escolhida à vista, porque a página tem um
// formulário por álbum, e 30 cores abertas em cada um a deixariam enorme.
function SeletorCor({ atual }: { atual: string | null }) {
  const opcoes = opcoesDeCor(atual);
  const [valor, setValor] = useState(opcoes.find((o) => o.marcada)!.valor);
  const escolhida = opcoes.find((o) => o.valor === valor)!;
  // Quem escolhe, sai sem salvar e volta à página recebe do navegador a escolha
  // de volta, antes de o React assumir: o resumo tem que dizer a mesma cor.
  const caixa = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const marcado = caixa.current!.querySelector<HTMLInputElement>("input:checked");
    if (marcado) setValor(marcado.value);
  }, []);
  const radio = (opcao: OpcaoDeCor) => (
    <>
      <input
        type="radio"
        name="cor"
        value={opcao.valor}
        aria-label={opcao.nome}
        defaultChecked={opcao.marcada}
        onChange={() => setValor(opcao.valor)}
      />
      <Coracao cor={opcao.valor || null} tamanho={30} />
    </>
  );
  return (
    <details className="cores" ref={caixa}>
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

function CamposAlbum({ album }: { album?: AlbumComTotal }) {
  return (
    <>
      <label>
        Nome <input name="nome" required defaultValue={album?.nome ?? ""} />
      </label>{" "}
      <label>
        Grupo{" "}
        <input
          name="grupo"
          list="grupos-existentes"
          defaultValue={album?.grupo ?? ""}
        />
      </label>{" "}
      <label>
        Ordem{" "}
        <input
          name="ordem"
          type="number"
          style={{ width: "4em" }}
          defaultValue={album?.ordem ?? 0}
        />
      </label>{" "}
      <label>
        Exclusivo{" "}
        <input
          type="checkbox"
          name="exclusivo"
          defaultChecked={album ? album.exclusivo === 1 : false}
        />
      </label>
      <SeletorCor atual={album?.cor ?? null} />
    </>
  );
}

export default function AdminAlbuns({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { retiro, albuns } = loaderData;
  const erro = actionData && "erro" in actionData ? actionData.erro : null;
  const grupos = [...new Set(albuns.map((a) => a.grupo).filter(Boolean))];

  return (
    <main>
      <h1>Álbuns do {retiro.titulo}</h1>
      <p>
        <Link to="/admin/retiros">← Retiros</Link>
      </p>
      {erro && <p role="alert">{erro}</p>}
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
                {/* key com os valores atuais: mesmo padrão do construtor —
                    inputs não-controlados remontam quando o dado muda */}
                <Form
                  method="post"
                  style={{ display: "inline" }}
                  key={`${a.id}|${a.nome}|${a.grupo}|${a.cor}|${a.ordem}|${a.exclusivo}`}
                >
                  <input type="hidden" name="intent" value="editar" />
                  <input type="hidden" name="id" value={a.id} />
                  <CamposAlbum album={a} />{" "}
                  <button type="submit">Salvar</button>
                </Form>{" "}
                <Form
                  method="post"
                  style={{ display: "inline" }}
                  onSubmit={(ev) => {
                    if (
                      !confirm(
                        `Excluir "${a.nome}"? As fotos continuam no acervo.`,
                      )
                    )
                      ev.preventDefault();
                  }}
                >
                  <input type="hidden" name="intent" value="excluir" />
                  <input type="hidden" name="id" value={a.id} />
                  <button type="submit">Excluir</button>
                </Form>
                <br />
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
      <Form method="post">
        <input type="hidden" name="intent" value="adicionar" />
        <div>
          <CamposAlbum />
        </div>
        <p>
          <button type="submit">Adicionar</button>
        </p>
        <p>
          <small>
            Fotos entram pela curadoria (seleção múltipla), nunca pelo upload.
            Grupo é opcional — um nível, ex.: grupo "Equipes" contém o álbum
            "Anjos".
          </small>
        </p>
      </Form>
    </main>
  );
}
