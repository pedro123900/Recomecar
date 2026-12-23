import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PipelineVideo } from "~/lib/derivadas.client";
import { enviarArquivo, type EscolhaLugar } from "~/lib/envio.client";
import { ListaDeFalhas, ModalEnvio } from "~/componentes/modal-envio";
import { lerExif, type MetadadosExif } from "~/lib/exif";
import { horaDe } from "~/lib/corrente";
import { formatarDuracaoDeVideo } from "~/lib/formato";
import { dataPorExtensoPtBr, type DiaDoRetiro } from "~/lib/galeria";
import { conferirEscolha, resolverLugar } from "~/lib/lugar";
import {
  miniaturaDeFoto,
  miniaturaDeVideo,
  naFila,
} from "~/lib/miniatura.client";
import {
  ehHeic,
  extensaoDoTipo,
  mensagemTipoNaoSuportado,
  tipoDoArquivo,
} from "~/lib/tipo-arquivo";
import { ajusteDaFoto, type AjusteDoBanco } from "~/lib/relogio";
import {
  aplicarEscolha,
  avisosDoLote,
  bytesDoLote,
  criarNumerador,
  mostrarFalhasNaTela,
  terminarArquivo,
  type EstadoDoEnvio,
  destinoGravado,
  formatarTamanho,
  loteQueSobrou,
  recusaPorTamanho,
  recusaDoLimiteNoEnvio,
  rotuloDoEnviar,
  semDerrubarOLote,
  separarRepetidos,
  somarAoLote,
  textoFalha,
  textoFimDoLote,
  horaForaDoLimite,
  horasDoRegistro,
  textoDataDoCartao,
  textoLugarNoCartao,
  textoRepetido,
  textoResumo,
  tirarDoLote,
  type FalhaDoArquivo,
} from "~/lib/upload";

// Envio da tela de upload: escolher os arquivos nunca envia sozinho. A tela
// lê tipo, tamanho e data de cada um, para, mostra os avisos e a opção
// "Organizar manualmente", e só envia no botão. Escolher de novo soma ao lote:
// os que já estavam ficam, com as marcas de lugar. As contas e os textos vêm
// de app/lib/upload.ts e app/lib/lugar.ts; aqui é estado de tela.

export interface MomentoDoUpload {
  id: number;
  nome: string;
  dia: string;
  inicio: string;
  fim: string;
}

export interface EventoDoUpload {
  id: number;
  nome: string;
  data: string;
  horario: string | null;
}

interface Item {
  id: number;
  arquivo: File;
  mime: string;
  ehVideo: boolean;
  exif: MetadadosExif;
  // recusado na leitura (tipo ou tamanho): não entra no envio
  recusa: string | null;
  // lugar escolhido à mão; null = segue o motor
  escolha: EscolhaLugar | null;
  // o que deu errado na última tentativa de envio
  falha: string | null;
}

type Fase = "vazio" | "lendo" | "parado" | "enviando";
type Mostrar = "todos" | "sem-lugar" | "sem-data" | "videos";

const SEM_EXIF: MetadadosExif = {
  capturadaEm: null,
  marca: null,
  modelo: null,
  serial: null,
};

const pausa = () => new Promise<void>((r) => setTimeout(r, 0));

// "dia:dia-2" ou "momento:14", o valor do seletor de lugar
function escolhaDoValor(valor: string): EscolhaLugar | null {
  const [tipo, resto] = valor.split(":");
  if (tipo === "dia" && resto) return { dia: resto };
  if (tipo === "momento" && resto) return { momentoId: Number(resto) };
  return null;
}

const CAIXA_DA_MINIATURA = {
  width: "100%",
  aspectRatio: "4 / 3",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "1px solid",
} as const;

// A miniatura só é gerada quando o cartão chega perto da tela, uma por vez
// (fila em miniatura.client.ts): o lote tem centenas de arquivos.
function Miniatura({
  item,
  aoVideo,
}: {
  item: Item;
  aoVideo: (id: number, video: PipelineVideo) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  // Campos soltos, e não o item: marcar um lugar cria um item novo, e a
  // miniatura não pode ser gerada de novo por causa disso.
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
            // o cartão saiu da tela no meio (lote novo, modo manual desligado)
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

  const espera = falhou
    ? "Sem prévia"
    : item.ehVideo
      ? "Vídeo"
      : ehHeic(item.mime)
        ? "HEIC"
        : "";
  return (
    <div ref={ref} style={CAIXA_DA_MINIATURA}>
      {url ? (
        <img
          src={url}
          alt={`Prévia de ${item.arquivo.name}`}
          style={{ maxWidth: "100%", maxHeight: "100%" }}
        />
      ) : (
        <small>{espera}</small>
      )}
    </div>
  );
}

const Cartao = memo(function Cartao({
  item,
  selecionado,
  lugar,
  data,
  limite,
  duracao,
  aoAlternar,
  aoVideo,
  aoTirar,
}: {
  item: Item;
  selecionado: boolean;
  lugar: string;
  // a recusa pelo limite da data de captura, quando a foto está barrada
  limite: string | null;
  // a data que a tela mostra: a lida do arquivo e, com a câmera ajustada, a
  // corrigida junto (textoDataDoCartao, em upload.ts)
  data: string;
  duracao: number | null;
  aoAlternar: (id: number, comShift: boolean) => void;
  aoVideo: (id: number, video: PipelineVideo) => void;
  aoTirar: (id: number) => void;
}) {
  const duracaoTexto = duracao === null ? null : formatarDuracaoDeVideo(duracao);
  const detalhe = item.ehVideo
    ? ["Vídeo", formatarTamanho(item.arquivo.size), duracaoTexto]
        .filter(Boolean)
        .join(" · ")
    : data;
  return (
    <li style={{ width: "9rem" }}>
      <label style={{ display: "block", minHeight: "44px" }}>
        <input
          type="checkbox"
          checked={selecionado}
          onChange={(e) =>
            aoAlternar(item.id, (e.nativeEvent as MouseEvent).shiftKey === true)
          }
        />{" "}
        <Miniatura item={item} aoVideo={aoVideo} />
        <span style={{ overflowWrap: "anywhere" }}>{item.arquivo.name}</span>
        <br />
        <small>{detalhe}</small>
        <br />
        <small>{lugar}</small>
        {limite !== null && (
          <>
            <br />
            <small role="status">{limite}</small>
          </>
        )}
      </label>
      <button
        type="button"
        aria-label={`Tirar do lote: ${item.arquivo.name}`}
        onClick={() => aoTirar(item.id)}
      >
        Tirar do lote
      </button>
      {item.falha && (
        <p>
          <small>{item.falha}</small>
        </p>
      )}
    </li>
  );
});

export function EnvioUpload({
  enderecoDaAcao,
  dias,
  momentos,
  eventos,
  ajustes,
  aoEnviar,
}: {
  enderecoDaAcao: string;
  dias: DiaDoRetiro[];
  momentos: MomentoDoUpload[];
  eventos: EventoDoUpload[];
  // ajustes de relógio da edição: a hora de uma foto de câmera ajustada é
  // corrigida ANTES do motor, aqui e no servidor, com a mesma função
  ajustes: AjusteDoBanco[];
  // chamado quando pelo menos um arquivo entrou no acervo
  aoEnviar: () => void;
}) {
  const [fase, setFase] = useState<Fase>("vazio");
  const [itens, setItens] = useState<Item[]>([]);
  const [leitura, setLeitura] = useState({ lidos: 0, total: 0 });
  const [manual, setManual] = useState(false);
  const [selecao, setSelecao] = useState<Set<number>>(new Set());
  const [lugar, setLugar] = useState("");
  const [mostrar, setMostrar] = useState<Mostrar>("todos");
  const [linhas, setLinhas] = useState<{ id: number; nome: string; texto: string }[]>([]);
  const [fim, setFim] = useState<string | null>(null);
  // o modal do lote: enquanto não é nulo, ele está aberto
  const [envio, setEnvio] = useState<EstadoDoEnvio | null>(null);
  const [deNovo, setDeNovo] = useState(false);
  const [duracoes, setDuracoes] = useState<Record<number, number>>({});
  // nomes dos arquivos escolhidos de novo que já estavam no lote
  const [repetidos, setRepetidos] = useState<string[]>([]);
  const entrada = useRef<HTMLInputElement>(null);
  const escolher = useRef<HTMLButtonElement>(null);
  // fechado o modal, o foco volta para "Escolher arquivos": o botão que abriu
  // o modal sai da tela durante o envio, e o <dialog> largaria o foco no corpo
  const voltarFoco = useRef(false);
  const videos = useRef(new Map<number, PipelineVideo>());
  const ultimoClicado = useRef<number | null>(null);
  // ids que não se repetem, nem de um lote para o seguinte (upload.ts)
  const [numerar] = useState(criarNumerador);

  // fechar a aba no meio do envio perde o resto do lote: o navegador pergunta
  useEffect(() => {
    if (fase !== "enviando") return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [fase]);

  // o efeito roda depois de o modal sair do DOM, quando o botão já pode receber
  // o foco; sem isso o teclado recomeçaria do topo da página
  useEffect(() => {
    if (envio || !voltarFoco.current) return;
    voltarFoco.current = false;
    escolher.current?.focus();
  }, [envio]);

  const pendentes = useMemo(() => itens.filter((i) => !i.recusa), [itens]);
  const recusados = useMemo(() => itens.filter((i) => i.recusa), [itens]);

  // Lugar de cada arquivo, antes do envio: a escolha à mão (se o modo está
  // ligado) ou a prévia do motor, pelas mesmas funções que o servidor usa.
  const lugares = useMemo(() => {
    const textos: Record<
      number,
      { lugar: string; data: string; limite: string | null }
    > = {};
    for (const item of pendentes) {
      const conferida = manual
        ? conferirEscolha(item.escolha, momentos, dias)
        : null;
      const lugarManual = conferida?.ok ? conferida.lugar : null;
      // a mesma conta do servidor: ajuste da câmera primeiro, motor depois
      const minutos = ajusteDaFoto(
        ajustes,
        item.exif.marca,
        item.exif.modelo,
        item.exif.serial,
      );
      const horas = horasDoRegistro(item.exif.capturadaEm, minutos);
      const gravado = resolverLugar(
        lugarManual,
        horas.corrigida,
        momentos,
        eventos,
      );
      textos[item.id] = {
        lugar: textoLugarNoCartao(
          destinoGravado(
            gravado,
            item.ehVideo ? "video" : "foto",
            horas.corrigida,
            momentos,
            eventos,
            dias,
          ),
        ),
        data: textoDataDoCartao(item.exif.capturadaEm, minutos),
        // A foto cuja hora corrigida não cabe na data de captura fica no lote,
        // com a frase no cartão, e é barrada só enquanto não tiver lugar
        // escolhido à mão (decisão do Pedro, 20/12/2026).
        limite: recusaDoLimiteNoEnvio(
          item.arquivo.name,
          item.ehVideo ? "video" : "foto",
          item.exif,
          ajustes,
          lugarManual !== null,
        ),
      };
    }
    return textos;
  }, [pendentes, manual, momentos, eventos, dias, ajustes]);

  // O que o botão envia: o barrado pelo limite da data de captura continua no
  // lote, com a frase no cartão, e entra assim que tiver lugar escolhido à mão.
  const aEnviar = useMemo(
    () => pendentes.filter((i) => lugares[i.id]?.limite == null),
    [pendentes, lugares],
  );
  // A frase de cada foto barrada pelo limite. Vai numa lista própria, e não só
  // no cartão, porque os cartões só aparecem com "Organizar manualmente"
  // ligado: sem ela, o botão diria "Enviar 0 arquivos" sem explicar por quê.
  const barrados = useMemo(
    () =>
      pendentes
        .map((i) => lugares[i.id]?.limite ?? null)
        .filter((t): t is string => t !== null),
    [pendentes, lugares],
  );

  // O que falhou fica na tela depois do modal: no automático, nesta lista;
  // no manual, na frase do cartão de cada arquivo (decisão do Pedro, 20/12).
  const falhasNaTela = useMemo(
    () =>
      itens
        .filter((i) => i.falha !== null)
        .map((i) => ({ id: i.id, nome: i.arquivo.name, texto: i.falha as string })),
    [itens],
  );

  const doLote = useMemo(
    () =>
      itens.map((i) => ({
        tipo: i.ehVideo ? ("video" as const) : ("foto" as const),
        semData: i.exif.capturadaEm === null,
        recusado: i.recusa !== null,
        marcado: i.escolha !== null,
        foraDoLimite:
          horaForaDoLimite(
            i.exif.capturadaEm,
            ajusteDaFoto(ajustes, i.exif.marca, i.exif.modelo, i.exif.serial),
          ) !== null,
      })),
    [itens, ajustes],
  );
  const avisos = useMemo(() => avisosDoLote(doLote, manual), [doLote, manual]);

  const visiveis = useMemo(
    () =>
      pendentes.filter((i) => {
        if (mostrar === "sem-lugar") return i.escolha === null;
        if (mostrar === "sem-data") return !i.ehVideo && i.exif.capturadaEm === null;
        if (mostrar === "videos") return i.ehVideo;
        return true;
      }),
    [pendentes, mostrar],
  );

  // Leitura prévia do que foi escolhido: tipo, tamanho e data de cada arquivo.
  // O exifr lê só o começo do arquivo, e a cada punhado a tela respira. O que
  // já estava no lote fica, com as marcas; o repetido não entra de novo.
  async function ler(arquivos: FileList) {
    const { novos: lista, repetidos: jaNoLote } = separarRepetidos(
      itens.map((i) => i.arquivo),
      [...arquivos],
    );
    setRepetidos(jaNoLote);
    setLinhas([]);
    setFim(null);
    setDeNovo(false);
    // o que entra aparece: o filtro volta a mostrar todos
    setMostrar("todos");
    if (lista.length === 0) return;
    setFase("lendo");
    setLeitura({ lidos: 0, total: lista.length });
    const ids = numerar(lista.length);
    const lidos: Item[] = [];
    for (let i = 0; i < lista.length; i++) {
      const arquivo = lista[i];
      // Resolvido uma vez: o navegador pode mandar o tipo vazio (.HEIC no
      // Chrome do Windows), e o mesmo tipo vale para ler, assinar e enviar.
      const mime = tipoDoArquivo(arquivo.name, arquivo.type);
      const recusa = extensaoDoTipo(mime)
        ? recusaPorTamanho(arquivo.name, arquivo.size)
        : mensagemTipoNaoSuportado(arquivo.name, mime);
      const ehVideo = mime.startsWith("video/");
      // vídeo entra sempre sem data (CLAUDE.md, "Motor de tags")
      const exif = recusa || ehVideo ? SEM_EXIF : await lerExif(arquivo);
      lidos.push({ id: ids[i], arquivo, mime, ehVideo, exif, recusa, escolha: null, falha: null });
      if (i % 8 === 7) {
        setLeitura({ lidos: i + 1, total: lista.length });
        await pausa();
      }
    }
    // sobre o lote de agora: marcar ou tirar durante a leitura não se perde
    setItens((atuais) => somarAoLote(atuais, lidos));
    setFase("parado");
  }

  const atualizarLinha = useCallback((id: number, texto: string) => {
    setLinhas((ls) =>
      ls.map((l) => (l.id === id && l.texto !== texto ? { ...l, texto } : l)),
    );
  }, []);

  async function enviar() {
    const fila = aEnviar;
    const nomes = new Map(momentos.map((m) => [m.id, m.nome]));
    setFase("enviando");
    setFim(null);
    setRepetidos([]);
    setLinhas(fila.map((i) => ({ id: i.id, nome: i.arquivo.name, texto: "Na fila" })));
    setEnvio({
      total: fila.length,
      totalBytes: bytesDoLote(fila.map((i) => i.arquivo)),
      terminados: 0,
      feitosBytes: 0,
      atual: null,
      falhas: [],
      fim: null,
    });
    let enviados = 0;
    const falhas = new Map<number, FalhaDoArquivo>();
    let lugarRecusado = false;
    for (const item of fila) {
      setEnvio((e) =>
        e === null
          ? e
          : {
              ...e,
              atual: {
                nome: item.arquivo.name,
                bytes: item.arquivo.size,
                fase: "preparando",
                fracao: 0,
              },
            },
      );
      const escolha = manual ? item.escolha : null;
      // erro que nenhuma etapa do envio previu vira falha deste arquivo, e o
      // laço segue nos outros (upload.ts, semDerrubarOLote)
      const resultado = await semDerrubarOLote(
        () =>
          enviarArquivo(
            {
              arquivo: item.arquivo,
              mime: item.mime,
              ehVideo: item.ehVideo,
              exif: item.exif,
              escolha,
              nomeDoMomento:
                escolha && "momentoId" in escolha
                  ? (nomes.get(escolha.momentoId) ?? null)
                  : null,
              video: videos.current.get(item.id),
            },
            enderecoDaAcao,
            (texto, andamento) => {
              atualizarLinha(item.id, texto);
              setEnvio((e) =>
                e === null || e.atual === null
                  ? e
                  : { ...e, atual: { ...e.atual, ...andamento } },
              );
            },
          ),
        { ok: false, texto: textoFalha({ tipo: "pagina" }) },
      );
      atualizarLinha(item.id, resultado.texto);
      if (resultado.ok) enviados++;
      else {
        const recusado = resultado.lugarRecusado === true;
        falhas.set(item.id, { texto: resultado.texto, lugarRecusado: recusado });
        if (recusado) lugarRecusado = true;
      }
      // O arquivo que falha anda o tamanho dele do mesmo jeito: a barra conta
      // o que já foi processado, não o que entrou no acervo (upload.ts).
      setEnvio((e) =>
        e === null
          ? e
          : terminarArquivo(
              e,
              { id: item.id, nome: item.arquivo.name, bytes: item.arquivo.size },
              resultado,
            ),
      );
    }
    const resumo = textoFimDoLote(enviados, falhas.size);
    setFim(resumo);
    // o modal só pode ser fechado a partir daqui
    setEnvio((e) => (e === null ? e : { ...e, fim: resumo }));
    // Depois do envio o lote recomeça: ficam o que falhou e o que o envio nem
    // tentou (upload.ts), que é a foto barrada pelo limite da data de captura,
    // à espera do lugar à mão. O que entrou e o que foi recusado na leitura saem.
    const tentados = new Set(fila.map((i) => i.id));
    const sobrou = loteQueSobrou(pendentes, falhas, tentados);
    setItens(sobrou);
    setSelecao(new Set());
    // o que sobrou aparece inteiro: um filtro de antes do envio esconderia o
    // cartão do arquivo que falhou, com o motivo
    setMostrar("todos");
    ultimoClicado.current = null;
    const ficaram = new Set(sobrou.map((i) => i.id));
    setDuracoes((d) =>
      Object.fromEntries(Object.entries(d).filter(([id]) => ficaram.has(Number(id)))),
    );
    for (const id of [...videos.current.keys()]) {
      if (!ficaram.has(id)) videos.current.delete(id);
    }
    setDeNovo(falhas.size > 0);
    setFase(sobrou.length > 0 ? "parado" : "vazio");
    // Recarrega o acervo e o cronograma da tela: entrou arquivo, ou o servidor
    // recusou um lugar, e o seletor precisa mostrar os momentos de agora.
    if (enviados > 0 || lugarRecusado) aoEnviar();
  }

  const alternar = useCallback(
    (id: number, comShift: boolean) => {
      setSelecao((atual) => {
        const nova = new Set(atual);
        const ids = visiveis.map((i) => i.id);
        const de = ultimoClicado.current === null ? -1 : ids.indexOf(ultimoClicado.current);
        const ate = ids.indexOf(id);
        if (comShift && de >= 0 && ate >= 0) {
          // intervalo: do último clicado até este, todos marcados
          for (let i = Math.min(de, ate); i <= Math.max(de, ate); i++) nova.add(ids[i]);
        } else if (nova.has(id)) {
          nova.delete(id);
        } else {
          nova.add(id);
        }
        return nova;
      });
      ultimoClicado.current = id;
    },
    [visiveis],
  );

  const guardarVideo = useCallback((id: number, video: PipelineVideo) => {
    videos.current.set(id, video);
    setDuracoes((d) => ({ ...d, [id]: video.duracao }));
  }, []);

  const tirar = useCallback((id: number) => {
    setItens((atuais) => tirarDoLote(atuais, id));
    // o aviso de repetido é da última escolha, e o lote mudou
    setRepetidos([]);
    setSelecao((atual) => {
      if (!atual.has(id)) return atual;
      const nova = new Set(atual);
      nova.delete(id);
      return nova;
    });
    videos.current.delete(id);
    if (ultimoClicado.current === id) ultimoClicado.current = null;
  }, []);

  function colocar(escolha: EscolhaLugar | null) {
    const aVista = new Set(visiveis.map((i) => i.id));
    setItens((atuais) => aplicarEscolha(atuais, selecao, aVista, escolha));
    setSelecao(new Set());
  }

  // o lugar do seletor pode ter saído do cronograma (tela recarregada depois
  // de uma recusa): aí o seletor volta para "escolha"
  const escolhaDoSeletor = escolhaDoValor(lugar);
  const escolhaAtual =
    escolhaDoSeletor && conferirEscolha(escolhaDoSeletor, momentos, dias).ok
      ? escolhaDoSeletor
      : null;
  const ocupado = fase === "lendo" || fase === "enviando";
  // O lote fica na tela enquanto mais arquivos são lidos; sem arquivo nenhum
  // (todos tirados), a tela volta ao começo.
  const loteNaTela = itens.length > 0 && (fase === "parado" || fase === "lendo");

  return (
    <section aria-label="Enviar fotos e vídeos">
      <p>
        {/* O campo do navegador fica escondido: o texto dele ("Nenhum arquivo
            escolhido") contradiz o resumo, que já conta o lote. */}
        <input
          ref={entrada}
          type="file"
          hidden
          multiple
          accept="image/*,video/*,.heic,.heif"
          disabled={ocupado}
          onChange={(e) => {
            if (e.target.files?.length) void ler(e.target.files);
            // o campo volta vazio: quem decide o que é repetido é o lote
            e.target.value = "";
          }}
        />
        <button
          type="button"
          ref={escolher}
          disabled={ocupado}
          onClick={() => entrada.current?.click()}
        >
          Escolher arquivos
        </button>
      </p>
      <p>
        <small>
          Escolher os arquivos não envia nada. Antes do envio, a tela lê a
          data de cada um e mostra para onde ele vai.
        </small>
      </p>

      {fase === "lendo" && (
        <p role="status">
          Lendo a data dos arquivos: {leitura.lidos} de {leitura.total}.
        </p>
      )}

      {/* A frase do fim e as falhas são do modal enquanto ele está aberto:
          na tela elas entram quando ele fecha, e não as duas coisas ao mesmo
          tempo (regra 3 da forma aprovada). */}
      {!envio && fim && <p role="status">{fim}</p>}
      {mostrarFalhasNaTela({
        modalAberto: envio !== null,
        fim,
        manual,
        falhas: falhasNaTela,
      }) && <ListaDeFalhas falhas={falhasNaTela} />}

      {loteNaTela && (
        <>
          {!deNovo && <p>{textoResumo(doLote)}</p>}
          {repetidos.length > 0 && (
            <ul aria-label="Arquivos que já estavam no lote">
              {repetidos.map((nome, i) => (
                <li key={`${i}:${nome}`}>{textoRepetido(nome)}</li>
              ))}
            </ul>
          )}
          {recusados.length > 0 && (
            <ul aria-label="Arquivos recusados">
              {recusados.map((i) => (
                <li key={i.id}>{i.recusa}</li>
              ))}
            </ul>
          )}
          {/* Com "Organizar manualmente" ligado a frase já está no cartão de
              cada foto: a lista só existe para o automático, que não tem
              cartão nenhum. */}
          {!manual && barrados.length > 0 && (
            <ul aria-label="Arquivos sem lugar pelo limite da data">
              {barrados.map((texto) => (
                <li key={texto}>{texto}</li>
              ))}
            </ul>
          )}
          {avisos.map((aviso) => (
            <p key={aviso} role="status">
              {aviso}
            </p>
          ))}

          {pendentes.length > 0 && (
            <>
              <p>
                <label>
                  <input
                    type="checkbox"
                    checked={manual}
                    onChange={(e) => setManual(e.target.checked)}
                  />{" "}
                  Organizar manualmente
                </label>
                <br />
                <small>
                  Escolha o dia ou o momento de cada foto ou vídeo
                  selecionados. O que você não marcar entra sozinho, pela data
                  e hora da foto.
                </small>
              </p>

              {manual && (
                <>
                  <div
                    style={{
                      position: "sticky",
                      top: 0,
                      background: "var(--pagina-fundo)",
                      padding: "0.5rem 0",
                      borderBottom: "1px solid",
                      zIndex: 1,
                    }}
                  >
                    <p>
                      {selecao.size}{" "}
                      {selecao.size === 1 ? "selecionado" : "selecionados"}{" "}
                      <button
                        type="button"
                        onClick={() => setSelecao(new Set(visiveis.map((i) => i.id)))}
                      >
                        Selecionar todos
                      </button>{" "}
                      <button
                        type="button"
                        disabled={selecao.size === 0}
                        onClick={() => setSelecao(new Set())}
                      >
                        Limpar seleção
                      </button>
                    </p>
                    <p>
                      <label>
                        Lugar{" "}
                        <select
                          value={escolhaAtual ? lugar : ""}
                          onChange={(e) => setLugar(e.target.value)}
                        >
                          <option value="">escolha</option>
                          {dias.map((d) => (
                            <optgroup
                              key={d.ordinal}
                              label={`${d.rotulo} (${dataPorExtensoPtBr(d.data)})`}
                            >
                              <option value={`dia:${d.ordinal}`}>
                                {d.rotulo}, sem momento
                              </option>
                              {momentos
                                .filter((m) => m.dia === d.data)
                                .map((m) => (
                                  <option key={m.id} value={`momento:${m.id}`}>
                                    {horaDe(m.inicio)} {m.nome}
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                        </select>
                      </label>{" "}
                      <button
                        type="button"
                        disabled={selecao.size === 0 || escolhaAtual === null}
                        onClick={() => colocar(escolhaAtual)}
                      >
                        Colocar no lugar
                      </button>{" "}
                      <button
                        type="button"
                        disabled={selecao.size === 0}
                        onClick={() => colocar(null)}
                      >
                        Tirar o lugar
                      </button>
                    </p>
                    <p>
                      <label>
                        Mostrar{" "}
                        <select
                          value={mostrar}
                          onChange={(e) => {
                            // a seleção vale para o que está à vista
                            setMostrar(e.target.value as Mostrar);
                            setSelecao(new Set());
                            ultimoClicado.current = null;
                          }}
                        >
                          <option value="todos">todos</option>
                          <option value="sem-lugar">sem lugar escolhido</option>
                          <option value="sem-data">sem data</option>
                          <option value="videos">vídeos</option>
                        </select>
                      </label>
                    </p>
                  </div>
                  <ul
                    aria-label="Arquivos do lote"
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      listStyle: "none",
                      padding: 0,
                    }}
                  >
                    {visiveis.map((item) => (
                      <Cartao
                        key={item.id}
                        item={item}
                        selecionado={selecao.has(item.id)}
                        lugar={lugares[item.id]?.lugar ?? ""}
                        data={lugares[item.id]?.data ?? "Sem data"}
                        limite={lugares[item.id]?.limite ?? null}
                        duracao={duracoes[item.id] ?? null}
                        aoAlternar={alternar}
                        aoVideo={guardarVideo}
                        aoTirar={tirar}
                      />
                    ))}
                  </ul>
                </>
              )}

              <p>
                <button
                  type="button"
                  disabled={fase === "lendo" || aEnviar.length === 0}
                  onClick={() => void enviar()}
                >
                  {rotuloDoEnviar(aEnviar.length, deNovo)}
                </button>
              </p>
            </>
          )}
        </>
      )}
      {envio && (
        <ModalEnvio
          envio={envio}
          linhas={linhas}
          aoFechar={() => {
            voltarFoco.current = true;
            setEnvio(null);
            // a lista arquivo por arquivo não volta para a tela
            setLinhas([]);
          }}
        />
      )}
    </section>
  );
}
