import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { PipelineVideo } from "~/lib/derivadas.client";
import {
  desistirDoArquivo,
  enviarArquivo,
  nadaFeito,
  redeDoNavegador,
  type ArquivoParaEnviar,
  type EscolhaLugar,
  type JaFeito,
  type ResultadoEnvio,
} from "~/lib/envio.client";
import { CartaoDoLote, type Item } from "~/componentes/cartao-do-lote";
import { ColunaDoLote } from "~/componentes/coluna-do-lote";
import { acertarORitmo } from "~/componentes/grade-fotos";
import { EmCimaDosCartoes, PeDoLugar, type ModoAMao } from "~/componentes/lugar-do-lote";
import { useFicarNaPagina } from "~/componentes/ficar-na-pagina";
import { ModalEnvio } from "~/componentes/modal-envio";
import { enderecoDaAba } from "~/lib/abas-do-upload";
import { lerExif, type MetadadosExif } from "~/lib/exif";
import { criarFila, type Fila } from "~/lib/fila-do-envio";
import { levarOFoco } from "~/lib/foco";
import type { DiaDoRetiro } from "~/lib/galeria";
import { conferirEscolha } from "~/lib/lugar";
import type { JanelaMomento } from "~/lib/motor";
import { juntar } from "~/lib/na-tela";
import {
  barraDoLote,
  cartoesDoLote,
  colunaDoLote,
  lerLugares,
  linhasDoCartao,
  mudarMarcacao,
  rotuloPelaLista,
  SEM_MARCACAO,
  vizinhoDoTirado,
  type Fase,
} from "~/lib/tela-do-lote";
import {
  extensaoDoTipo,
  mensagemTipoNaoSuportado,
  tipoDoArquivo,
} from "~/lib/tipo-arquivo";
import type { AjusteDoBanco } from "~/lib/relogio";
import {
  acabarEnvio,
  andarArquivo,
  aplicarEscolha,
  avisosDoLote,
  comecarEnvio,
  continuarEnvio,
  criarNumerador,
  empatamNaData,
  largarArquivo,
  loteQueSobrou,
  pausarEnvio,
  recusaPorTamanho,
  separarRepetidos,
  somarAoLote,
  tentarSair,
  terminarArquivo,
  textoFimDoLote,
  textoResumo,
  tirarDoLote,
  vaiNoEnvio,
  type EstadoDoEnvio,
  type FalhaDoArquivo,
} from "~/lib/upload";

// Envio da tela de upload: escolher os arquivos nunca envia sozinho. A tela
// lê tipo, tamanho e data de cada um, para, mostra os avisos e a opção
// "Organizar manualmente", e só envia no botão. Escolher de novo soma ao lote:
// os que já estavam ficam, com as marcas de lugar. Aqui é estado de tela: o que
// aparece em cada momento vem de app/lib/tela-do-lote.ts, e as contas e os textos,
// de app/lib/upload.ts e app/lib/lugar.ts.

export interface MomentoDoUpload extends JanelaMomento {
  nome: string;
  dia: string;
}

export interface EventoDoUpload {
  id: number;
  nome: string;
  data: string;
  horario: string | null;
}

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

export function EnvioUpload({
  enderecoDaAcao,
  dias,
  momentos,
  eventos,
  ajustes,
  escondida,
  aoComecar,
  aoTerminar,
  aoEnviar,
}: {
  enderecoDaAcao: string;
  dias: DiaDoRetiro[];
  momentos: MomentoDoUpload[];
  eventos: EventoDoUpload[];
  // ajustes de relógio da edição: a hora de uma foto de câmera ajustada é
  // corrigida ANTES do motor, aqui e no servidor, com a mesma função
  ajustes: AjusteDoBanco[];
  // a outra aba está à vista: esta continua montada, porque o lote, as marcas e as
  // prévias só existem na memória da tela
  escondida: boolean;
  aoComecar: () => void;
  aoTerminar: () => void;
  // o acervo ou o cronograma podem ter mudado; `entrou`, se algum arquivo foi
  aoEnviar: (entrou: boolean) => void;
}) {
  const [fase, setFase] = useState<Fase>("parado");
  const [itens, setItens] = useState<Item[]>([]);
  const [leitura, setLeitura] = useState({ lidos: 0, total: 0 });
  const [leituras, setLeituras] = useState(0);
  const [manual, setManual] = useState(false);
  const [lugar, setLugar] = useState("");
  const [{ marcados, mostrar }, marcar] = useReducer(mudarMarcacao, SEM_MARCACAO);
  const [linhas, setLinhas] = useState<{ id: number; nome: string; texto: string }[]>([]);
  const [fim, setFim] = useState<string | null>(null);
  // o modal do lote: enquanto não é nulo, ele está aberto
  const [envio, setEnvio] = useState<EstadoDoEnvio | null>(null);
  const [duracoes, setDuracoes] = useState<Record<number, number>>({});
  // nomes dos arquivos escolhidos de novo que já estavam no lote
  const [repetidos, setRepetidos] = useState<string[]>([]);
  const entrada = useRef<HTMLInputElement>(null);
  const escolher = useRef<HTMLButtonElement>(null);
  // fechado o modal, o foco volta para "Escolher arquivos": o botão que abriu
  // o modal sai da tela durante o envio, e o <dialog> largaria o foco no corpo
  const voltarFoco = useRef(false);
  const videos = useRef(new Map<number, PipelineVideo>());
  // o que já andou dos arquivos que a pessoa parou no meio (envio.client.ts)
  const feitos = useRef(new Map<number, JaFeito>());
  const fila = useRef<Fila<Item> | null>(null);
  const focoDepoisDeTirar = useRef<{ id: number | null; peloTeclado: boolean } | null>(null);
  // ids que não se repetem, nem de um lote para o seguinte (upload.ts)
  const [numerar] = useState(criarNumerador);

  // o Voltar e o Esc no meio do envio: a página fica, e a janela responde
  const responderAQuemSai = () => setEnvio((e) => (e === null ? e : tentarSair(e)));
  useFicarNaPagina(fase === "enviando", responderAQuemSai);
  // A tela que sai mesmo assim leva o envio junto: sem a janela, ninguém veria o que falta, e o
  // navegador não perguntaria mais nada a quem fechasse a aba.
  useEffect(() => () => fila.current?.parar(), []);

  // o efeito roda depois de o modal sair do DOM, quando o botão já pode receber
  // o foco; sem isso o teclado recomeçaria do topo da página
  useEffect(() => {
    if (envio || !voltarFoco.current) return;
    voltarFoco.current = false;
    if (escolher.current) levarOFoco(escolher.current);
  }, [envio]);

  // o lugar de cada arquivo antes do envio, com o que a tela conta dele
  const lugares = useMemo(
    () => lerLugares(itens, manual, { dias, momentos, eventos, ajustes }),
    [itens, manual, dias, momentos, eventos, ajustes],
  );
  const doLote = useMemo(() => itens.map((i) => lugares[i.id].conta), [itens, lugares]);
  // O que o botão envia e o resumo conta: a foto barrada pelo limite da data de
  // captura continua no lote, com o motivo no cartão, e entra assim que tiver lugar
  // escolhido à mão.
  const aEnviar = useMemo(
    () => itens.filter((i) => vaiNoEnvio(lugares[i.id].conta)),
    [itens, lugares],
  );
  const avisos = useMemo(() => avisosDoLote(doLote, manual).map(juntar), [doLote, manual]);

  const cartoes = useMemo(
    () => cartoesDoLote(itens, lugares, manual, mostrar),
    [itens, lugares, manual, mostrar],
  );
  const idsAVista = useMemo(
    () => cartoes.filter((c) => c.aVista).map((c) => c.arquivo.id),
    [cartoes],
  );

  // as prévias que ainda não chegaram respiram todas juntas, também as de arquivos
  // que entraram no lote depois
  const grade = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (grade.current) acertarORitmo(grade.current);
  }, [cartoes]);

  // Leitura prévia do que foi escolhido: tipo, tamanho e data de cada arquivo.
  // O exifr lê só o começo do arquivo, e a cada punhado a tela respira. O que
  // já estava no lote fica, com as marcas; o repetido não entra de novo.
  async function ler(arquivos: FileList) {
    const { novos: lista, repetidos: jaNoLote } = separarRepetidos(
      itens.map((i) => i.arquivo),
      [...arquivos],
    );
    setLeituras((n) => n + 1);
    setRepetidos(jaNoLote);
    setLinhas([]);
    setFim(null);
    marcar({ tipo: "leu" });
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

  // A fila ouve o navegador, que sabe da queda e da volta antes dela. E quem volta para esta
  // aba pode ter acabado de entrar de novo na outra.
  useEffect(() => {
    if (fase !== "enviando") return;
    const conferir = () => fila.current?.conferir();
    const seVoltou = () => {
      if (!document.hidden) conferir();
    };
    window.addEventListener("online", conferir);
    window.addEventListener("offline", conferir);
    document.addEventListener("visibilitychange", seVoltou);
    return () => {
      window.removeEventListener("online", conferir);
      window.removeEventListener("offline", conferir);
      document.removeEventListener("visibilitychange", seVoltou);
    };
  }, [fase]);

  async function enviar() {
    const lote = aEnviar;
    const nomes = new Map(momentos.map((m) => [m.id, m.nome]));
    const mudar = (passo: (e: EstadoDoEnvio) => EstadoDoEnvio) =>
      setEnvio((e) => (e === null ? e : passo(e)));
    aoComecar();
    setFase("enviando");
    setFim(null);
    setRepetidos([]);
    setLinhas(lote.map((i) => ({ id: i.id, nome: i.arquivo.name, texto: "Na fila" })));
    setEnvio(comecarEnvio(lote.map((i) => i.arquivo)));
    // a barra desta janela começa do zero, e nenhum deles a faz voltar
    for (const feito of feitos.current.values()) feito.andou = false;

    const daJanela = (item: Item) => ({
      id: item.id,
      nome: item.arquivo.name,
      bytes: item.arquivo.size,
    });
    const paraEnviar = (item: Item): ArquivoParaEnviar => {
      const escolha = manual ? item.escolha : null;
      const feito = feitos.current.get(item.id) ?? nadaFeito();
      feitos.current.set(item.id, feito);
      return {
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
        feito,
      };
    };

    let enviados = 0;
    const falhas = new Map<number, FalhaDoArquivo>();
    const rede = redeDoNavegador(enderecoDaAcao);
    fila.current = criarFila<Item, ResultadoEnvio>({
      enviar: (item, passo) =>
        enviarArquivo(paraEnviar(item), passo, rede, (texto, andamento) => {
          atualizarLinha(item.id, texto);
          mudar((e) => andarArquivo(e, daJanela(item), andamento));
        }),
      desistir: (item, erro, sinal) =>
        desistirDoArquivo(paraEnviar(item), erro, rede, sinal),
      sondar: rede.conferir,
      // Uma queda joga fora o que já subiu de um vídeo, e não de três. E três juntos não
      // terminariam antes: quem limita um arquivo grande é a internet.
      naoDivide: (item) => item.ehVideo,
      empatam: (a, b) => empatamNaData(a, b, ajustes),
      aoDevolver: (item) => {
        atualizarLinha(item.id, "Na fila, para tentar de novo");
        mudar((e) => largarArquivo(e, item.id));
      },
      aoTerminar: (item, resultado) => {
        atualizarLinha(item.id, resultado.texto);
        if (resultado.ok) {
          enviados++;
          // as derivadas dele saem da memória: num lote de centenas, pesam
          feitos.current.delete(item.id);
        } else {
          falhas.set(item.id, {
            texto: resultado.texto,
            lugarRecusado: resultado.lugarRecusado === true,
          });
        }
        // O arquivo que falha anda o tamanho dele do mesmo jeito: a barra conta
        // o que já foi processado, não o que entrou no acervo (upload.ts).
        mudar((e) => terminarArquivo(e, daJanela(item), resultado));
      },
      aoPausar: (pausa) => mudar((e) => pausarEnvio(e, pausa)),
      aoContinuar: () => mudar(continuarEnvio),
    });
    const parados = await fila.current.rodar(lote);
    fila.current = null;
    for (const { id } of parados) atualizarLinha(id, "Não enviado: continua no lote.");

    const resumo = textoFimDoLote(enviados, falhas.size + parados.length);
    setFim(resumo);
    // o modal só pode ser fechado a partir daqui
    mudar((e) => acabarEnvio(e, resumo, parados.length));
    // Depois do envio o lote recomeça: ficam o que falhou, o que a pessoa parou e o
    // que o envio nem tentou (upload.ts), que é a foto barrada pelo limite da data de
    // captura, à espera do lugar à mão. O que entrou e o que foi recusado na leitura saem.
    const naoTerminaram = new Set(parados);
    const tentados = new Set(lote.filter((i) => !naoTerminaram.has(i)).map((i) => i.id));
    const sobrou = loteQueSobrou(
      itens.filter((i) => i.recusa === null),
      falhas,
      tentados,
    );
    setItens(sobrou);
    marcar({ tipo: "terminou-o-envio" });
    const ficaram = new Set(sobrou.map((i) => i.id));
    setDuracoes((d) =>
      Object.fromEntries(Object.entries(d).filter(([id]) => ficaram.has(Number(id)))),
    );
    for (const guardados of [videos.current, feitos.current]) {
      for (const id of [...guardados.keys()]) if (!ficaram.has(id)) guardados.delete(id);
    }
    setFase("parado");
    aoTerminar();
    // Recarrega o acervo e o cronograma da tela: entrou arquivo, ou o servidor
    // recusou um lugar, e o seletor precisa mostrar os momentos de agora.
    const lugarRecusado = [...falhas.values()].some((f) => f.lugarRecusado);
    if (enviados > 0 || lugarRecusado || parados.length > 0) aoEnviar(enviados > 0);
  }

  const alternar = useCallback(
    (id: number, comShift: boolean) =>
      marcar({ tipo: "tocou", id, comShift, ids: idsAVista }),
    [idsAVista],
  );

  const guardarVideo = useCallback((id: number, video: PipelineVideo) => {
    videos.current.set(id, video);
    setDuracoes((d) => ({ ...d, [id]: video.duracao }));
  }, []);

  const tirar = useCallback((id: number, peloTeclado: boolean) => {
    focoDepoisDeTirar.current = { id: vizinhoDoTirado(idsAVista, id), peloTeclado };
    setItens((atuais) => tirarDoLote(atuais, id));
    // o aviso de repetido é da última escolha, e o lote mudou
    setRepetidos([]);
    marcar({ tipo: "tirou", id });
    videos.current.delete(id);
    feitos.current.delete(id);
  }, [idsAVista]);

  // o X que tinha o foco saiu da tela: sem isto o teclado recomeçaria do alto da
  // página. Com o mouse, a página não rola atrás do foco.
  useEffect(() => {
    const destino = focoDepoisDeTirar.current;
    if (!destino) return;
    // durante uma leitura, "Escolher arquivos" está desligado: o foco espera por ele
    if (destino.id === null && fase === "lendo") return;
    focoDepoisDeTirar.current = null;
    // quem já foi para outro lugar fica onde está
    if (document.activeElement !== document.body) return;
    const x =
      destino.id === null
        ? escolher.current
        : grade.current?.querySelector<HTMLElement>(`[data-tirar="${destino.id}"]`);
    // o anel é de quem usa o teclado, e aqui quem decide não é o navegador
    x?.focus({
      preventScroll: !destino.peloTeclado,
      focusVisible: destino.peloTeclado,
    } as FocusOptions);
  }, [itens, fase]);

  function colocar(escolha: EscolhaLugar | null) {
    setItens((atuais) => aplicarEscolha(atuais, marcados, new Set(idsAVista), escolha));
    marcar({ tipo: "colocou" });
  }

  // o lugar do seletor pode ter saído do cronograma (tela recarregada depois
  // de uma recusa): aí o seletor volta para "escolha"
  const escolhaDoSeletor = escolhaDoValor(lugar);
  const escolhaAtual =
    escolhaDoSeletor && conferirEscolha(escolhaDoSeletor, momentos, dias).ok
      ? escolhaDoSeletor
      : null;

  const mostra = colunaDoLote({
    fase,
    escolhidos: itens.length,
    cartoes: cartoes.length,
    fim,
    janelaAberta: envio !== null,
  });
  const barra = barraDoLote(mostra.cartoes, manual, marcados.size);
  const modo: ModoAMao = {
    marcados: marcados.size,
    dias,
    momentos,
    lugar: escolhaAtual ? lugar : "",
    mostrar,
    aoEscolherLugar: setLugar,
    aoMostrar: (novo) => marcar({ tipo: "mostrou", mostrar: novo }),
    aoColocar: () => colocar(escolhaAtual),
    aoTirarLugar: () => colocar(null),
    aoMarcarTodos: () => marcar({ tipo: "marcou-todos", ids: idsAVista }),
    aoLimpar: () => marcar({ tipo: "limpou" }),
  };

  return (
    <section
      aria-label="Enviar fotos e vídeos"
      hidden={escondida}
      className="enviar"
    >
      {/* O campo do navegador fica escondido: o texto dele ("Nenhum arquivo
          escolhido") contradiz o resumo, que já conta o lote. */}
      <input
        ref={entrada}
        type="file"
        hidden
        multiple
        accept="image/*,video/*,.heic,.heif"
        disabled={!mostra.podeEscolher}
        onChange={(e) => {
          if (e.target.files?.length) void ler(e.target.files);
          // o campo volta vazio: quem decide o que é repetido é o lote
          e.target.value = "";
        }}
      />
      <ColunaDoLote
        mostra={mostra}
        leitura={leitura}
        leituras={leituras}
        resumo={textoResumo(doLote)}
        fim={fim}
        recusados={itens.flatMap((i) => i.recusa ?? [])}
        barradas={itens
          .filter((i) => lugares[i.id].limite !== null)
          .map((i) => i.arquivo.name)}
        repetidos={repetidos}
        avisos={avisos}
        manual={manual}
        escolher={escolher}
        aoEscolher={() => entrada.current?.click()}
        aoOrganizar={setManual}
      />

      {/* O pé vem antes dos cartões no HTML: com 300 arquivos, quem usa o teclado
          não passa por 600 controles até chegar ao Enviar. */}
      {barra && (
        <div className={barra === "lugar" ? "pe pe-com-lugar" : "pe"}>
          <button
            type="button"
            disabled={!mostra.podeEscolher || aEnviar.length === 0}
            onClick={() => void enviar()}
            className={
              barra === "lugar" ? "botao botao-cheio so-largo" : "botao botao-cheio"
            }
          >
            {rotuloPelaLista(aEnviar)}
          </button>
          {barra === "lugar" && <PeDoLugar modo={modo} />}
        </div>
      )}

      {mostra.cartoes && (
        <div className="mesa">
          {manual && <EmCimaDosCartoes modo={modo} />}
          <ul
            ref={grade}
            aria-label="Arquivos do lote"
            hidden={idsAVista.length === 0}
            className={manual ? "cartoes" : "cartoes cartoes-sem-alto"}
          >
            {cartoes.map(({ arquivo: item, aVista }) => (
              <CartaoDoLote
                key={item.id}
                item={item}
                manual={manual}
                marcado={marcados.has(item.id)}
                aVista={aVista}
                barrada={lugares[item.id].limite !== null}
                {...linhasDoCartao(item, lugares[item.id], {
                  tamanho: item.arquivo.size,
                  duracao: duracoes[item.id] ?? null,
                })}
                aoAlternar={alternar}
                aoVideo={guardarVideo}
                aoTirar={tirar}
              />
            ))}
          </ul>
          {idsAVista.length === 0 && (
            <p className="vazio vazio-menor">Nenhum arquivo neste filtro.</p>
          )}
        </div>
      )}

      {envio && (
        <ModalEnvio
          envio={envio}
          linhas={linhas}
          // depois de entrar, a pessoa vê as fotos que já foram, e não um lote vazio
          entrar={enderecoDaAba(new URLSearchParams(), "edicao")}
          aoParar={() => fila.current?.parar()}
          aoTentarSair={responderAQuemSai}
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
