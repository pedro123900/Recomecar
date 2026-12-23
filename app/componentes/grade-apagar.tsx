import { useEffect, useRef, useState } from "react";
import { Form, Link, useSearchParams } from "react-router";
import { Dialogo } from "~/componentes/dialogo";
import { textoConfirmacaoApagar, tituloApagar } from "~/lib/apagar";
import { contarMidia } from "~/lib/formato";
import type { DiaDoRetiro, ItemGaleria } from "~/lib/galeria";

// Grade do apagar, na tela de upload: todas as fotos e vídeos da edição
// (inclusive os de álbum exclusivo), com os filtros da curadoria, seleção
// múltipla e confirmação. As chaves a apagar saem do banco, no servidor: daqui
// vão os ids e, para conferência, a chave do original que a grade mostrou em
// cada um (apagar.ts, lerChavesVistas).

export interface ItemDoAcervo extends ItemGaleria {
  emAlbum: boolean;
  // chave do original no R2
  chave: string;
}

interface Resultado {
  texto: string;
  sobraram: string[];
}

export function GradeApagar({
  enderecoDaAcao,
  itens,
  total,
  pag,
  dias,
  momentos,
  filtros,
  aoApagar,
}: {
  enderecoDaAcao: string;
  itens: ItemDoAcervo[];
  total: number;
  pag: { pagina: number; paginas: number };
  dias: DiaDoRetiro[];
  momentos: { id: number; nome: string; dia: string }[];
  filtros: { dia: string; momento: string };
  aoApagar: () => void;
}) {
  const [params] = useSearchParams();
  const [selecao, setSelecao] = useState<Set<number>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  // trava síncrona: dois cliques seguidos no "Apagar" do diálogo mandam um
  // pedido só (o estado só muda na renderização seguinte)
  const emPedido = useRef(false);

  // página, filtro ou acervo mudou: a seleção antiga não vale mais
  useEffect(() => setSelecao(new Set()), [itens]);

  const selecionados = itens.filter((i) => selecao.has(i.id));
  const videos = selecionados.filter((i) => i.tipo === "video").length;
  const fotos = selecionados.length - videos;
  const emAlbuns = selecionados.filter((i) => i.emAlbum).length;
  const rotuloDoDia = (data: string) =>
    dias.find((d) => d.data === data)?.rotulo ?? data;
  const temFiltro = filtros.dia !== "" || filtros.momento !== "";

  const urlPagina = (pagina: number) => {
    const q = new URLSearchParams(params);
    q.set("pagina", String(pagina));
    return `?${q.toString()}`;
  };

  const alternar = (id: number) =>
    setSelecao((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });

  async function apagar() {
    if (emPedido.current) return;
    emPedido.current = true;
    setConfirmando(false);
    setApagando(true);
    try {
      const r = await fetch(enderecoDaAcao, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: "apagar",
          ids: selecionados.map((i) => i.id),
          chaves: Object.fromEntries(selecionados.map((i) => [i.id, i.chave])),
        }),
      });
      const corpo = (await r.json()) as {
        erro?: string;
        texto?: string;
        sobraram?: string[];
      };
      setResultado({
        texto: corpo.erro ?? corpo.texto ?? "",
        sobraram: corpo.sobraram ?? [],
      });
    } catch {
      setResultado({
        texto:
          "O site não respondeu, e não dá para saber se as fotos foram apagadas. Recarregue a página e confira a grade.",
        sobraram: [],
      });
    }
    emPedido.current = false;
    setApagando(false);
    aoApagar();
  }

  return (
    <section aria-label="Fotos e vídeos da edição">
      <h2>
        Fotos e vídeos da edição ({total}
        {temFiltro ? " neste filtro" : ""})
      </h2>

      {resultado && (
        <div role="status">
          <p>{resultado.texto}</p>
          {resultado.sobraram.length > 0 && (
            <ul>
              {resultado.sobraram.map((chave) => (
                <li key={chave}>
                  <code style={{ overflowWrap: "anywhere" }}>{chave}</code>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Form method="get" preventScrollReset>
        <label>
          Dia{" "}
          <select name="dia" defaultValue={filtros.dia}>
            <option value="">todos</option>
            {dias.map((d) => (
              <option key={d.ordinal} value={d.ordinal}>
                {d.rotulo}
              </option>
            ))}
          </select>
        </label>{" "}
        <label>
          Momento{" "}
          <select name="momento" defaultValue={filtros.momento}>
            <option value="">todos</option>
            {momentos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome} ({rotuloDoDia(m.dia)})
              </option>
            ))}
            <option value="geral">Geral</option>
          </select>
        </label>{" "}
        <button type="submit">Filtrar</button>
      </Form>

      {itens.length === 0 ? (
        <p>
          {temFiltro
            ? "Nenhuma foto neste filtro."
            : "Esta edição ainda não tem foto nem vídeo."}
        </p>
      ) : (
        <>
          <p>
            <button
              type="button"
              onClick={() => setSelecao(new Set(itens.map((i) => i.id)))}
            >
              Selecionar todas da página
            </button>{" "}
            <button
              type="button"
              disabled={selecao.size === 0}
              onClick={() => setSelecao(new Set())}
            >
              Limpar seleção
            </button>{" "}
            <button
              type="button"
              disabled={selecao.size === 0 || apagando}
              onClick={() => setConfirmando(true)}
            >
              Apagar
            </button>{" "}
            {selecao.size > 0 && (
              <span>{contarMidia(fotos, videos)} na seleção</span>
            )}
          </p>
          <ul
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0.5rem",
              listStyle: "none",
              padding: 0,
            }}
          >
            {itens.map((item) => (
              <li key={item.id} style={{ width: "9rem" }}>
                <label style={{ display: "block", minHeight: "44px" }}>
                  <input
                    type="checkbox"
                    checked={selecao.has(item.id)}
                    onChange={() => alternar(item.id)}
                  />
                  <img
                    src={item.urlExibicao}
                    alt={item.alt}
                    width={item.largura}
                    height={item.altura}
                    loading="lazy"
                    decoding="async"
                    style={{ width: "100%", height: "auto" }}
                  />
                  <small>
                    {item.tipo === "video" ? "Vídeo · " : ""}
                    {item.legenda}
                  </small>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {pag.paginas > 1 && (
        <nav aria-label="Páginas">
          {pag.pagina > 1 && (
            <Link to={urlPagina(pag.pagina - 1)} preventScrollReset>
              ← Página anterior
            </Link>
          )}{" "}
          página {pag.pagina} de {pag.paginas}{" "}
          {pag.pagina < pag.paginas && (
            <Link to={urlPagina(pag.pagina + 1)} preventScrollReset>
              Próxima página →
            </Link>
          )}
        </nav>
      )}

      <Dialogo
        aberto={confirmando}
        aoFechar={() => setConfirmando(false)}
        titulo={selecionados.length > 0 ? tituloApagar(fotos, videos) : ""}
      >
        <p>{textoConfirmacaoApagar(emAlbuns)}</p>
        <button type="button" onClick={() => setConfirmando(false)}>
          Cancelar
        </button>{" "}
        <button type="button" onClick={() => void apagar()}>
          Apagar
        </button>
      </Dialogo>
    </section>
  );
}
