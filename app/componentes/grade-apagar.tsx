import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Form } from "react-router";
import { Caixa } from "~/componentes/caixa";
import { Campo } from "~/componentes/campo";
import { useChegada } from "~/componentes/chegada";
import { Dialogo } from "~/componentes/dialogo";
import { acertarORitmo } from "~/componentes/grade-fotos";
import { IconeTrash } from "~/componentes/icones";
import { Paginas } from "~/componentes/paginas";
import { Problema } from "~/componentes/problema";
import { SeloDeVideo } from "~/componentes/selo-de-video";
import { enderecoDaPagina } from "~/lib/abas-do-upload";
import { textoConfirmacaoApagar, tituloApagar } from "~/lib/apagar";
import type { DiaDoRetiro, ItemGaleria } from "~/lib/galeria";
import { juntar } from "~/lib/na-tela";
import { marcarNoLote } from "~/lib/tela-do-lote";
import {
  barraDaEdicao,
  fraseDaFaixa,
  telaDaEdicao,
  type Acontecimento,
  type RespostaDoApagar,
  type ResultadoDoApagar,
} from "~/lib/tela-da-edicao";

// Grade do apagar, na segunda aba da tela de upload: todas as fotos e vídeos da
// edição (inclusive os de álbum exclusivo), com os filtros da curadoria, seleção
// múltipla e confirmação. As chaves a apagar saem do banco, no servidor: daqui
// vão os ids e, para conferência, a chave do original que a grade mostrou em
// cada um (apagar.ts, lerChavesVistas).

export interface ItemDoAcervo extends ItemGaleria {
  emAlbum: boolean;
  // chave do original no R2
  chave: string;
}

const CartaoDaEdicao = memo(function CartaoDaEdicao({
  item,
  marcado,
  aoAlternar,
}: {
  item: ItemDoAcervo;
  marcado: boolean;
  aoAlternar: (id: number) => void;
}) {
  const { chegada, eventos } = useChegada();
  return (
    <li className="cartao">
      <Caixa
        aria-label={`Selecionar ${item.alt}`}
        checked={marcado}
        onChange={() => aoAlternar(item.id)}
      />
      <div data-chegada={chegada ?? undefined} className="previa">
        <img
          {...eventos}
          src={item.urlExibicao}
          alt={item.alt}
          width={item.largura}
          height={item.altura}
          loading="lazy"
          decoding="async"
          style={{ "--r": item.largura / item.altura } as CSSProperties}
        />
        {chegada === "falhou" && (
          <span aria-hidden="true" className="previa-texto">
            Sem prévia
          </span>
        )}
        {item.tipo === "video" && <SeloDeVideo duracao={item.duracao} />}
      </div>
      <p className="cartao-legenda">{juntar(item.legenda)}</p>
    </li>
  );
});

export function GradeApagar({
  enderecoDaAcao,
  params,
  itens,
  naEdicao,
  total,
  pag,
  dias,
  momentos,
  filtros,
  escondida,
  resultado,
  aoAcontecer,
  aoApagar,
}: {
  enderecoDaAcao: string;
  // o endereço da tela, ou aquele para onde ela já está indo
  params: URLSearchParams;
  itens: ItemDoAcervo[];
  // quantas fotos e vídeos a edição tem, e quantas passam no filtro
  naEdicao: number;
  total: number;
  pag: { pagina: number; paginas: number };
  dias: DiaDoRetiro[];
  momentos: { id: number; nome: string; dia: string }[];
  filtros: { dia: string; momento: string };
  // a outra aba está à vista: esta continua montada, com o que está marcado
  escondida: boolean;
  resultado: ResultadoDoApagar;
  aoAcontecer: (acontecimento: Acontecimento) => void;
  aoApagar: () => void;
}) {
  const [selecao, setSelecao] = useState<Set<number>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  // trava síncrona: dois cliques seguidos no "Apagar" do diálogo mandam um
  // pedido só (o estado só muda na renderização seguinte)
  const emPedido = useRef(false);

  // Página, filtro ou acervo mudou: a seleção antiga não vale mais. O resultado do
  // apagar não sai aqui: o próprio apagar muda o acervo (tela-da-edicao.ts). A janela
  // aberta fecha junto: sem nada marcado, ela não teria o que apagar.
  useEffect(() => {
    setSelecao(new Set());
    setConfirmando(false);
  }, [itens]);

  const grade = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (grade.current) acertarORitmo(grade.current);
  }, [itens]);

  const selecionados = itens.filter((i) => selecao.has(i.id));
  const videos = selecionados.filter((i) => i.tipo === "video").length;
  const fotos = selecionados.length - videos;
  const emAlbuns = selecionados.filter((i) => i.emAlbum).length;
  const rotuloDoDia = (data: string) =>
    dias.find((d) => d.data === data)?.rotulo ?? data;
  const temFiltro = filtros.dia !== "" || filtros.momento !== "";
  const mostra = telaDaEdicao(naEdicao, total, temFiltro);
  const frase = fraseDaFaixa(fotos, videos, resultado);
  const barra = barraDaEdicao(mostra.vazio === null, selecionados.length, resultado);

  const alternar = useCallback(
    (id: number) => {
      setSelecao((atual) => marcarNoLote(atual, [], null, id, false));
      aoAcontecer({ tipo: "marcou" });
    },
    [aoAcontecer],
  );

  async function apagar() {
    if (emPedido.current) return;
    emPedido.current = true;
    setConfirmando(false);
    setApagando(true);
    let resposta: RespostaDoApagar | null = null;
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
      resposta = (await r.json()) as RespostaDoApagar;
    } catch {
      // sem resposta, ou resposta que não é a do site: o problema diz isso
    }
    aoAcontecer({ tipo: "apagou", resposta });
    // o que estava marcado já saiu, ou a grade vai ser lida de novo de qualquer jeito
    setSelecao(new Set());
    emPedido.current = false;
    setApagando(false);
    aoApagar();
  }

  const marcarTodas = (
    <button
      type="button"
      onClick={() => {
        setSelecao(new Set(itens.map((i) => i.id)));
        aoAcontecer({ tipo: "marcou" });
      }}
      className="leve"
    >
      Selecionar todas da página
    </button>
  );
  const limpar = (
    <button
      type="button"
      disabled={selecao.size === 0}
      onClick={() => setSelecao(new Set())}
      className="leve"
    >
      Limpar seleção
    </button>
  );
  const botaoApagar = (
    <button
      type="button"
      disabled={selecao.size === 0 || apagando}
      onClick={() => setConfirmando(true)}
      className="botao"
    >
      <IconeTrash tamanho={20} />
      {apagando ? "Apagando" : "Apagar"}
    </button>
  );
  const problema = resultado?.tipo === "problema" && (
    <div role="status" className="problema-da-edicao">
      <Problema titulo={resultado.texto} arquivos={resultado.sobraram} />
    </div>
  );

  return (
    <section
      aria-label="Fotos e vídeos da edição"
      hidden={escondida}
      className="edicao"
    >
      {mostra.filtros && (
        <Form
          method="get"
          replace
          preventScrollReset
          onSubmit={() => aoAcontecer({ tipo: "filtrou" })}
          className="filtros"
        >
          {/* o formulário monta o endereço só com os campos dele */}
          <input type="hidden" name="aba" value="edicao" />
          <div className="filtros-campos">
            <Campo rotulo="Dia" largura={150} name="dia" defaultValue={filtros.dia}>
              <option value="">todos</option>
              {dias.map((d) => (
                <option key={d.ordinal} value={d.ordinal}>
                  {d.rotulo}
                </option>
              ))}
            </Campo>
            <Campo
              rotulo="Momento"
              largura={300}
              name="momento"
              defaultValue={filtros.momento}
            >
              <option value="">todos</option>
              {momentos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome} ({rotuloDoDia(m.dia)})
                </option>
              ))}
              <option value="geral">Geral</option>
            </Campo>
          </div>
          <button type="submit" className="botao">
            Filtrar
          </button>
          {mostra.noFiltro && <span className="no-filtro">{mostra.noFiltro}</span>}
        </Form>
      )}

      {mostra.vazio !== null ? (
        <>
          {/* sem grade não há faixa: o resultado do apagar vem aqui */}
          {frase && (
            <p role="status" className="vazio">
              {frase}
            </p>
          )}
          {problema && <div className="vazio">{problema}</div>}
          <p className={mostra.filtros ? "vazio vazio-menor" : "vazio"}>{mostra.vazio}</p>
        </>
      ) : (
        <>
          <div className="alto so-largo">
            <div className="faixa-clara">
              {marcarTodas}
              {limpar}
              <div className="faixa-fim">
                <strong role="status" className="contagem">
                  {frase}
                </strong>
                {botaoApagar}
              </div>
              {problema}
            </div>
          </div>
          <div className="cima so-estreito">{marcarTodas}</div>
          <ul ref={grade} className="cartoes">
            {itens.map((item) => (
              <CartaoDaEdicao
                key={item.id}
                item={item}
                marcado={selecao.has(item.id)}
                aoAlternar={alternar}
              />
            ))}
          </ul>
          <Paginas
            pagina={pag.pagina}
            paginas={pag.paginas}
            url={(pagina) => enderecoDaPagina(params, pagina)}
            aoTrocar={() => aoAcontecer({ tipo: "trocou-de-pagina" })}
          />
        </>
      )}

      {barra && (
        <div className="pe so-estreito">
          {problema || (
            <strong role="status" className="contagem">
              {frase}
            </strong>
          )}
          {barra === "botoes" && (
            <div className="pe-linha">
              {limpar}
              {botaoApagar}
            </div>
          )}
        </div>
      )}

      <Dialogo
        aberto={confirmando}
        aoFechar={() => setConfirmando(false)}
        titulo={selecionados.length > 0 ? tituloApagar(fotos, videos) : ""}
      >
        <p>{textoConfirmacaoApagar(emAlbuns)}</p>
        <div className="janela-botoes">
          <button type="button" onClick={() => setConfirmando(false)} className="botao">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void apagar()}
            className="botao botao-cheio"
          >
            Apagar
          </button>
        </div>
      </Dialogo>
    </section>
  );
}
