import { memo, useEffect, useId, useRef, useState } from "react";
import type { PipelineVideo } from "~/lib/derivadas.client";
import { miniaturaDeFoto, miniaturaDeVideo, naFila } from "~/lib/miniatura.client";
import { cortarNome, juntar } from "~/lib/na-tela";
import {
  cliqueNoX,
  previaDoCartao,
  type ArquivoDaTela,
  type LinhasDoCartao,
} from "~/lib/tela-do-lote";
import { Caixa } from "./caixa";
import { IconeWarningCircle, IconeX } from "./icones";

export interface Item extends ArquivoDaTela {
  arquivo: File;
  mime: string;
}

// A prévia só é gerada quando o cartão chega perto da tela, uma por vez (fila em
// miniatura.client.ts): o lote tem centenas de arquivos.
function Previa({
  item,
  aoVideo,
}: {
  item: Item;
  aoVideo: (id: number, video: PipelineVideo) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  // Campos soltos, e não o item: marcar um lugar cria um item novo, e a prévia não
  // pode ser gerada de novo por causa disso.
  const { id, arquivo, ehVideo, mime } = item;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let vivo = true;
    let criada: string | null = null;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (!entradas.some((e) => e.isIntersecting)) return;
        observador.disconnect();
        naFila(async () => {
          if (!vivo) return;
          let blob: Blob;
          if (ehVideo) {
            const video = await miniaturaDeVideo(arquivo);
            // o cartão saiu da tela no meio (tirado do lote, ou envio começado)
            if (!vivo) return;
            aoVideo(id, video);
            blob = video.thumb.blob;
          } else {
            blob = await miniaturaDeFoto(arquivo, mime);
          }
          if (!vivo) return;
          criada = URL.createObjectURL(blob);
          setUrl(criada);
        }).catch(() => {
          if (vivo) setFalhou(true);
        });
      },
      { rootMargin: "400px" },
    );
    observador.observe(el);
    return () => {
      vivo = false;
      observador.disconnect();
      if (criada) URL.revokeObjectURL(criada);
    };
  }, [id, arquivo, ehVideo, mime, aoVideo]);

  const { chegada, texto } = previaDoCartao({ pronta: url !== null, falhou, ehVideo, mime });
  return (
    <div ref={ref} data-chegada={chegada} className="previa">
      {url && <img src={url} alt={`Prévia de ${arquivo.name}`} />}
      {texto && <span className="previa-texto">{texto}</span>}
    </div>
  );
}

// O cartão de um arquivo do lote. Fica montado enquanto o arquivo está no lote, e a
// prévia mora sempre no mesmo lugar dele: trocar de modo, de filtro ou de aba não a
// refaz. No modo à mão, a caixa de marcar cobre o cartão inteiro.
export const CartaoDoLote = memo(function CartaoDoLote({
  item,
  manual,
  marcado,
  aVista,
  detalhe,
  lugar,
  aMao,
  motivo,
  barrada,
  aoAlternar,
  aoVideo,
  aoTirar,
}: {
  item: Item;
  manual: boolean;
  marcado: boolean;
  aVista: boolean;
  // o motivo é o da foto que não entra, e não o de uma falha
  barrada: boolean;
  aoAlternar: (id: number, comShift: boolean) => void;
  aoVideo: (id: number, video: PipelineVideo) => void;
  aoTirar: (id: number, peloTeclado: boolean) => void;
} & LinhasDoCartao) {
  const { name: nome } = item.arquivo;
  const [inicio, fim] = cortarNome(nome);
  // o que o leitor de tela conta depois do nome, ao chegar na caixa
  const linhas = useId();
  return (
    // o nome inteiro mora aqui: no modo à mão a caixa cobre o texto
    <li hidden={!aVista} title={nome} className="cartao">
      {manual && (
        <Caixa
          aria-label={`Selecionar ${nome}`}
          aria-describedby={linhas}
          checked={marcado}
          onChange={(e) =>
            aoAlternar(item.id, (e.nativeEvent as MouseEvent).shiftKey === true)
          }
        />
      )}
      <Previa item={item} aoVideo={aoVideo} />
      <p className="cartao-nome">
        <span>{inicio}</span>
        <span>{fim}</span>
      </p>
      <div id={linhas}>
        {detalhe !== null && <p className="cartao-linha">{detalhe}</p>}
        {lugar !== null && (
          <p data-a-mao={aMao || undefined} className="cartao-linha">
            {juntar(lugar)}
          </p>
        )}
        {motivo !== null && (
          <p role={barrada ? "status" : undefined} className="cartao-motivo">
            <IconeWarningCircle tamanho={18} />
            <span>{juntar(motivo)}</span>
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label={`Tirar ${nome} do lote`}
        title="Tirar do lote"
        data-tirar={item.id}
        onClick={(e) => {
          const { vale, peloTeclado } = cliqueNoX(e.detail);
          if (vale) aoTirar(item.id, peloTeclado);
        }}
        className="cartao-tirar"
      >
        <span>
          <IconeX tamanho={14} />
        </span>
      </button>
    </li>
  );
});
