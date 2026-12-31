import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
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
import { enderecoDaPagina, type Atraso } from "~/lib/abas-do-upload";
import { textoConfirmacaoApagar, tituloApagar } from "~/lib/apagar";
import { pedirAoSite, perguntarAteResponder } from "~/lib/conexao.client";
import type { DiaDoRetiro, ItemGaleria } from "~/lib/galeria";
import { juntar } from "~/lib/na-tela";
import { marcarNoLote } from "~/lib/tela-do-lote";
import {
  barraDaEdicao,
  continuaMarcado,
  fraseDaFaixa,
  marcadasNaListaNova,
  problemaDaEdicao,
  telaDaEdicao,
  type Acontecimento,
  type Pedida,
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

// o pedido do apagar, e o da pergunta de quais ainda existem
const pedidoDe = (intent: "apagar" | "restam", fotos: Pedida[]) => ({
  intent,
  ids: fotos.map((f) => f.id),
  chaves: Object.fromEntries(fotos.map((f) => [f.id, f.chave])),
});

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
  atraso,
  esperando,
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
  // a lista é a de antes, porque o site não respondeu
  atraso: Atraso | null;
  // a pessoa pediu outra lista, e ela ainda não veio
  esperando: boolean;
  // a outra aba está à vista: esta continua montada, com o que está marcado
  escondida: boolean;
  resultado: ResultadoDoApagar;
  aoAcontecer: (acontecimento: Acontecimento) => void;
  // alguma foto saiu, que se saiba
  aoApagar: (saiu: boolean) => void;
}) {
  const [selecao, setSelecao] = useState<Set<number>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  // trava síncrona: dois cliques seguidos no "Apagar" do diálogo mandam um
  // pedido só (o estado só muda na renderização seguinte)
  const emPedido = useRef(false);

  // Sem a resposta do apagar, as fotos continuam marcadas: é delas que a tela fala.
  const emDuvida = resultado?.tipo === "duvida" ? resultado.pedidas : null;

  // Página, filtro ou acervo mudou: a seleção antiga não vale mais. O resultado do
  // apagar não sai aqui: o próprio apagar muda o acervo (tela-da-edicao.ts). A janela
  // aberta fecha junto: sem nada marcado, ela não teria o que apagar. Vale antes de pintar:
  // senão a foto nova, com o número da que saiu, apareceria marcada por um ou dois quadros.
  const desmarcar = useEffectEvent(() => {
    setSelecao((atual) => marcadasNaListaNova(atual, resultado, itens));
  });
  useLayoutEffect(() => {
    desmarcar();
    setConfirmando(false);
  }, [itens]);

  // Com uma lista mais nova que a do pedido, o site diz quais das fotos ainda existem. Olhar
  // a página não basta: um envio no meio tempo empurra fotos para a seguinte.
  const listaDoPedido = useRef<ItemDoAcervo[]>(null);
  useEffect(() => {
    if (emDuvida === null || listaDoPedido.current === itens) return;
    return perguntarAteResponder(
      enderecoDaAcao,
      pedidoDe("restam", emDuvida),
      ({ restam }) => {
        if (!Array.isArray(restam)) return;
        setSelecao((atual) => continuaMarcado(atual, emDuvida, restam));
        aoAcontecer({ tipo: "conferiu", restam });
      },
    );
  }, [emDuvida, itens, enderecoDaAcao, aoAcontecer]);

  const grade = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (grade.current) acertarORitmo(grade.current);
  }, [itens]);

  // O filtro que não chegou a valer sai dos campos: eles dizem o que a lista mostra.
  const formulario = useRef<HTMLFormElement>(null);
  const { dia, momento } = filtros;
  useEffect(() => {
    if (!atraso?.troca) return;
    const campos = formulario.current?.elements;
    for (const [nome, valor] of Object.entries({ dia, momento })) {
      const campo = campos?.namedItem(nome) as HTMLSelectElement | null | undefined;
      if (campo) campo.value = valor;
    }
  }, [atraso, dia, momento]);

  const selecionados = itens.filter((i) => selecao.has(i.id));
  const videos = selecionados.filter((i) => i.tipo === "video").length;
  const fotos = selecionados.length - videos;
  const emAlbuns = selecionados.filter((i) => i.emAlbum).length;
  const rotuloDoDia = (data: string) =>
    dias.find((d) => d.data === data)?.rotulo ?? data;
  const temFiltro = filtros.dia !== "" || filtros.momento !== "";
  const mostra = telaDaEdicao(naEdicao, total, temFiltro, Boolean(atraso?.falta));
  const oProblema = problemaDaEdicao(resultado, atraso, esperando);
  const frase = fraseDaFaixa(fotos, videos, resultado);
  const barra = barraDaEdicao(
    mostra.grade,
    selecionados.length,
    frase !== "" || oProblema !== null,
  );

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
    listaDoPedido.current = itens;
    // nulo quando o site não respondeu, ou quando a resposta não é a dele
    const resposta: RespostaDoApagar | null = await pedirAoSite(
      enderecoDaAcao,
      pedidoDe("apagar", selecionados),
    ).catch(() => null);
    aoAcontecer({ tipo: "apagou", resposta, pedidas: selecionados });
    // o que estava marcado já saiu, ou a grade vai ser lida de novo de qualquer jeito
    if (resposta !== null) setSelecao(new Set());
    emPedido.current = false;
    setApagando(false);
    aoApagar(Boolean(resposta?.apagadas));
  }

  const marcarTodas = (
    <button
      type="button"
      disabled={esperando}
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
      disabled={selecionados.length === 0}
      onClick={() => {
        setSelecao(new Set());
        aoAcontecer({ tipo: "marcou" });
      }}
      className="leve"
    >
      Limpar seleção
    </button>
  );
  const botaoApagar = (
    <button
      type="button"
      disabled={selecionados.length === 0 || apagando || esperando}
      onClick={() => setConfirmando(true)}
      className="botao"
    >
      <IconeTrash tamanho={20} />
      {apagando ? "Apagando" : "Apagar"}
    </button>
  );
  const problema = oProblema && (
    <div role="status" className="problema-da-edicao">
      <Problema titulo={oProblema.texto} arquivos={oProblema.sobraram} />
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
          ref={formulario}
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

      {!mostra.grade ? (
        <>
          {/* sem grade não há faixa: o resultado do apagar e o problema vêm aqui */}
          {frase && (
            <p role="status" className="vazio">
              {frase}
            </p>
          )}
          {problema && <div className="vazio">{problema}</div>}
          {mostra.vazio !== null && (
            <p className={mostra.filtros ? "vazio vazio-menor" : "vazio"}>
              {mostra.vazio}
            </p>
          )}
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
          <ul
            ref={grade}
            aria-busy={esperando}
            data-esperando={esperando || undefined}
            className="cartoes troca"
          >
            {itens.map((item) => (
              <CartaoDaEdicao
                key={item.id}
                item={item}
                marcado={selecao.has(item.id)}
                aoAlternar={alternar}
              />
            ))}
          </ul>
          <div data-esperando={esperando || undefined} className="troca">
            <Paginas
              pagina={pag.pagina}
              paginas={pag.paginas}
              url={(pagina) => enderecoDaPagina(params, pagina)}
              aoTrocar={() => aoAcontecer({ tipo: "trocou-de-pagina" })}
            />
          </div>
        </>
      )}

      {barra && (
        <div className="pe so-estreito">
          {problema}
          {(barra === "botoes" || !problema) && (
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
