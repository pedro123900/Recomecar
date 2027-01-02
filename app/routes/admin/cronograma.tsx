import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  data,
  Link,
  type ShouldRevalidateFunctionArgs,
  useFetcher,
  useLocation,
  useNavigate,
  useNavigation,
} from "react-router";
import type { Route } from "./+types/cronograma";
import { type Foto, pedeCalma, useArraste } from "~/componentes/cronograma-arraste";
import { ColunaDoCronograma, ResumoDoDia } from "~/componentes/cronograma-coluna";
import { DiaDoCronograma } from "~/componentes/cronograma-dia";
import { JanelaDoCronograma } from "~/componentes/cronograma-janelas";
import { LinkDeVoltar } from "~/componentes/link-de-voltar";
import { rolagemAteOMeio } from "~/lib/abas-da-grade";
import { queryDaTela } from "~/lib/abas-do-upload";
import {
  aoAbrir,
  horaDoAparelho,
  quantoRolar,
  type Rolagem,
} from "~/lib/agora-no-cronograma";
import { contextoCloudflare } from "~/lib/contexto";
import {
  assinaturaDaInsercao,
  assinaturaDaOrdem,
  camposDoMomento,
  decidirExclusao,
  decidirInsercao,
  type Desfazer,
  ehHora,
  ERRO_CONFIRMACAO_VELHA,
  ERRO_DESFAZER,
  ERRO_MOMENTO_SUMIU,
  ERRO_ORDEM_VELHA,
  horaDe,
  lerDesfazer,
  type MomentoGravado,
  type MudancaHorario,
  planejarDesfazer,
  registrarDesfazer,
  type ResumoCorrente,
  type RetratoMomento,
  textoAvisoDaAcao,
} from "~/lib/corrente";
import { listarDiasLogicos } from "~/lib/cronograma";
import {
  linhasDoDia,
  linhasLevando,
  type Quem,
  turnoDaOrdem,
} from "~/lib/dia-do-cronograma";
import { acharEdicao } from "~/lib/edicoes.server";
import { levarOFoco } from "~/lib/foco";
import { diasDoRetiro, nomePublicoDoDia } from "~/lib/galeria";
import { leituraDoRetiro, type RetiroLido } from "~/lib/leitura-do-retiro.server";
import { fraseDoErro, type Gravar, lerEGravar } from "~/lib/ler-e-gravar.server";
import { agruparFotosAMao } from "~/lib/lugar";
import { edicaoSumiu, recusaDoCampoMudado } from "~/lib/outra-pessoa";
import {
  edicaoNoDia,
  exclusaoNoDia,
  insercaoNoDia,
  NINGUEM_ANDA,
  ordemNoDia,
  textosDoChoque,
} from "~/lib/plano-do-dia";
import { agoraEmBrasilia } from "~/lib/relogio";
import { comPrazo, guardarLeituras, naoRespondeu } from "~/lib/resposta-do-site";
import { aplicarRetag } from "~/lib/retag.server";
import {
  acontecer,
  type Cena,
  type Evento,
  FECHADA,
  momentosNaTela,
  type Passo,
  type Resposta,
  type Tela,
} from "~/lib/tela-do-cronograma";
import type { Retiro } from "~/lib/tipos";

export function meta() {
  return [{ title: "Cronograma | Grupo Recomeçar" }];
}

async function carregarRetiro(db: D1Database, slug: string): Promise<Retiro> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

async function carregarMomentos(
  db: D1Database,
  retiroId: number,
): Promise<MomentoGravado[]> {
  const { results } = await db
    .prepare("SELECT * FROM momentos WHERE retiro_id = ? ORDER BY inicio, id")
    .bind(retiroId)
    .all<MomentoGravado>();
  return results;
}

// Fotos e vídeos colocados à mão ("Organizar manualmente") em cada momento:
// a confirmação de exclusão diz quantos passam para o dia.
async function carregarFotosAMao(db: D1Database, retiroId: number) {
  const { results } = await db
    .prepare(
      `SELECT momento_id, tipo, dia_manual, COUNT(*) AS n FROM fotos
        WHERE retiro_id = ? AND manual = 1 AND momento_id IS NOT NULL
        GROUP BY momento_id, tipo, dia_manual`,
    )
    .bind(retiroId)
    .all<{
      momento_id: number;
      tipo: "foto" | "video";
      dia_manual: string | null;
      n: number;
    }>();
  return agruparFotosAMao(results);
}

// Os momentos vão todos, e não só os de um dia: a tela troca de dia sem pedir nada, e a
// prévia de uma mudança precisa do dia seguinte.
export async function loader({ context, params }: Route.LoaderArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);
  return {
    titulo: retiro.titulo,
    dias: diasDoRetiro(retiro),
    momentos: await carregarMomentos(db, retiro.id),
    aMao: await carregarFotosAMao(db, retiro.id),
    // só para o primeiro desenho: depois vale a hora do aparelho
    agora: agoraEmBrasilia(new Date()),
  };
}

const leituras = guardarLeituras<Awaited<ReturnType<typeof loader>>>();

// Sem internet, a tela fica com a última leitura, em vez de dar lugar à página de erro.
export function clientLoader({ params, serverLoader }: Route.ClientLoaderArgs) {
  return leituras.ler(params.edicao, serverLoader);
}
// a leitura que veio com a página também fica guardada
clientLoader.hydrate = true as const;

// Por padrão, uma ação recusada (resposta 400) não recarrega a lista. Aqui precisa
// recarregar: quando a recusa é porque o cronograma mudou em outra aba, a tela tem que
// passar a mostrar o cronograma de agora. Só a troca de dia não lê nada, e a edição que
// sumiu do endereço, que trocaria a tela pela página de erro.
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  actionResult,
}: ShouldRevalidateFunctionArgs) {
  return actionResult?.edicaoSumiu !== true && leituras.precisa(currentUrl, nextUrl);
}

// Horários novos dos momentos que a corrente moveu e dos que andam junto do lado, para o
// mesmo lote da operação principal: ou grava tudo, ou não grava nada.
function atualizarHorarios(
  db: D1Database,
  retiroId: number,
  { mudancas, junto }: { mudancas: MudancaHorario[]; junto: MudancaHorario[] },
) {
  return [...mudancas, ...junto].map((m) =>
    db
      .prepare(
        "UPDATE momentos SET inicio = ?, fim = ? WHERE id = ? AND retiro_id = ?",
      )
      .bind(m.inicio, m.fim, m.id, retiroId),
  );
}

function inserirMomento(
  db: D1Database,
  retiroId: number,
  dia: string,
  m: Omit<RetratoMomento, "id">,
) {
  return db
    .prepare(
      `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim, musica, ao_mesmo_tempo,
         recebe_fotos)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      retiroId,
      m.nome,
      dia,
      m.inicio,
      m.fim,
      m.musica,
      m.ao_mesmo_tempo,
      m.recebe_fotos,
    );
}

// As contas são todas de corrente.ts e de plano-do-dia.ts: aqui só se lê, chama o plano,
// grava num lote e roda o re-tag. Se outra pessoa muda o cronograma entre a leitura e a gravação, a
// ação recomeça (lerEGravar). Toda resposta traz o cronograma de agora, porque a leitura que vem
// depois pode falhar, e a lista não pode ficar com a hora velha.
export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  // quando nem o cronograma deu para ler
  const semCronograma = (erro: string, mais: { edicaoSumiu?: true } = {}) =>
    data<Resposta>({ tipo: "recusa", erro, ...mais, momentos: null, aMao: null }, { status: 400 });
  const retiro = await acharEdicao(db, params.edicao);
  if (retiro === null) return semCronograma(edicaoSumiu("Nada foi salvo."), { edicaoSumiu: true });

  const form = await request.formData();
  const texto = (campo: string): string | null => {
    const valor = form.get(campo);
    return typeof valor === "string" ? valor : null;
  };
  const intent = texto("intent");
  const id = Number(texto("id"));

  const cronogramaDeAgora = async () => ({
    momentos: await carregarMomentos(db, retiro.id),
    aMao: await carregarFotosAMao(db, retiro.id),
  });
  const recusada = async (erro: string) =>
    data<Resposta>(
      { tipo: "recusa", erro, ...(await cronogramaDeAgora()) },
      { status: 400 },
    );
  // O desfazer é o retrato do dia antes e depois, que a tela manda de volta. Ação que
  // não mudou nada não tem aviso nem desfazer.
  const gravada = async (
    desfazer: Desfazer | null,
    resumo: ResumoCorrente,
    adicionado: number | null = null,
  ): Promise<Resposta> => ({
    tipo: "gravou",
    aviso: desfazer ? textoAvisoDaAcao(desfazer, resumo) : null,
    desfazer: desfazer ? JSON.stringify(desfazer) : null,
    adicionado,
    ...(await cronogramaDeAgora()),
  });

  const responder = async ({ datas, momentos }: RetiroLido, gravar: Gravar) => {
    const dias = datas === null ? [] : listarDiasLogicos(datas);

    if (intent === "desfazer") {
      const lido = lerDesfazer(texto("desfazer"));
      // Desfazer a criação de um momento que já recebeu foto à mão é recusado,
      // apontando o "Excluir" (Pedro, 19/12/2026): a mesma contagem que a
      // confirmação de exclusão usa.
      const aMaoDoCriado =
        lido !== null && lido.tipo === "insercao"
          ? ((await carregarFotosAMao(db, retiro.id))[lido.id] ?? null)
          : null;
      const plano = planejarDesfazer(momentos, dias, lido, aMaoDoCriado);
      if (!plano.ok) return recusada(plano.erro);
      await gravar([
        ...(plano.excluir === null
          ? []
          : [
              db
                .prepare("DELETE FROM momentos WHERE id = ? AND retiro_id = ?")
                .bind(plano.excluir, retiro.id),
            ]),
        ...(plano.inserir === null
          ? []
          : [inserirMomento(db, retiro.id, plano.dia, plano.inserir)]),
        ...plano.atualizar.map((x) =>
          db
            .prepare(
              `UPDATE momentos SET nome = ?, inicio = ?, fim = ?, musica = ?,
                 ao_mesmo_tempo = ?, recebe_fotos = ?
               WHERE id = ? AND retiro_id = ?`,
            )
            .bind(
              x.nome,
              x.inicio,
              x.fim,
              x.musica,
              x.ao_mesmo_tempo,
              x.recebe_fotos,
              x.id,
              retiro.id,
            ),
        ),
      ]);
      await aplicarRetag(db, retiro.id);
      // sem desfazer na resposta: não há refazer
      const volta: Resposta = {
        tipo: "gravou",
        aviso: plano.aviso,
        desfazer: null,
        adicionado: null,
        ...(await cronogramaDeAgora()),
      };
      return volta;
    }

    if (intent === "excluir") {
      const plano = exclusaoNoDia(momentos, id);
      if (!plano.ok) return recusada(plano.erro);
      // Só exclui o plano que a confirmação mostrou, com as fotos à mão que
      // ela contou.
      const aMao = (await carregarFotosAMao(db, retiro.id))[id] ?? null;
      if (decidirExclusao(plano, texto("previa"), aMao) === "recusar") {
        return recusada(ERRO_CONFIRMACAO_VELHA);
      }
      await gravar([
        db
          .prepare("DELETE FROM momentos WHERE id = ? AND retiro_id = ?")
          .bind(id, retiro.id),
        ...atualizarHorarios(db, retiro.id, plano),
        ...plano.viramFila.map((entra) =>
          db
            .prepare(
              `UPDATE momentos SET ao_mesmo_tempo = 0, recebe_fotos = 1
               WHERE id = ? AND retiro_id = ?`,
            )
            .bind(entra, retiro.id),
        ),
      ]);
      await aplicarRetag(db, retiro.id);
      return gravada(
        registrarDesfazer(momentos, { tipo: "exclusao", id }, plano.mudancas),
        plano.resumo,
      );
    }

    if (intent === "ordenar") {
      // Soltar já é a confirmação: só grava por cima do dia que a lista mostrava.
      if (texto("previa") !== assinaturaDaOrdem(momentos, id)) {
        return recusada(ERRO_ORDEM_VELHA);
      }
      const vizinho = texto("depois_de");
      const plano = ordemNoDia(momentos, {
        id,
        depoisDe: vizinho === "" ? null : Number(vizinho),
      });
      if (!plano.ok) return recusada(plano.erro);
      // no mesmo lugar não há o que gravar, e o D1 recusa um batch vazio
      if (plano.mudancas.length > 0) {
        await gravar(atualizarHorarios(db, retiro.id, plano));
        await aplicarRetag(db, retiro.id);
      }
      return gravada(
        registrarDesfazer(momentos, { tipo: "ordem", id }, plano.mudancas),
        plano.resumo,
      );
    }

    if (intent !== "editar" && intent !== "adicionar") {
      return recusada("Ação desconhecida.");
    }

    // Na edição, o campo que não veio é o que a pessoa não mexeu, e vale o que está no
    // banco: hora velha nunca é regravada. O que veio traz junto o que a tela mostrava.
    const era = intent === "editar" ? momentos.find((m) => m.id === id) : undefined;
    if (intent === "editar" && era === undefined) return recusada(ERRO_MOMENTO_SUMIU);
    // só com um espaço a mais, o campo também não foi mexido
    const veio = (campo: string): string | null =>
      texto(campo)?.trim() === texto(`era_${campo}`)?.trim() ? null : texto(campo);
    if (era !== undefined) {
      const vieram = Object.keys(camposDoMomento(era)).filter(
        (campo) => veio(campo) !== null && texto(`era_${campo}`) !== null,
      );
      const ler = (prefixo: string) =>
        Object.fromEntries(vieram.map((campo) => [campo, texto(prefixo + campo)!.trim()]));
      const erro = recusaDoCampoMudado(ler(""), ler("era_"), era);
      if (erro !== null) {
        // com o cronograma que a frase conta, e não um mais novo
        const aMao = await carregarFotosAMao(db, retiro.id);
        return data<Resposta>(
          { tipo: "recusa", erro, disseOQueMudou: true, momentos, aMao },
          { status: 400 },
        );
      }
    }
    const nome = (veio("nome") ?? era?.nome ?? "").trim();
    const horaInicio = veio("hora_inicio") ?? (era ? horaDe(era.inicio) : "");
    const horaFim = veio("hora_fim") ?? (era ? horaDe(era.fim) : "");
    const musica = (veio("musica") ?? era?.musica ?? "").trim() || null;
    const lida = veio("recebe_fotos");
    const escolha = lida === "0" ? 0 : lida === "1" ? 1 : null;
    if (!nome || !ehHora(horaInicio) || !ehHora(horaFim)) {
      return recusada(
        "Nada foi salvo. Preencha nome, hora de início e hora de fim (HH:MM).",
      );
    }

    if (era !== undefined) {
      const plano = edicaoNoDia(momentos, { id, nome, horaInicio, horaFim });
      if (!plano.ok) return recusada(plano.erro);
      const { inicio, fim } = plano;
      // quem está na fila recebe sempre, e não tem o que escolher
      const recebe = (era.ao_mesmo_tempo === 1 ? escolha : null) ?? era.recebe_fotos;
      await gravar([
        db
          .prepare(
            `UPDATE momentos SET nome = ?, inicio = ?, fim = ?, musica = ?, recebe_fotos = ?
             WHERE id = ? AND retiro_id = ?`,
          )
          .bind(nome, inicio, fim, musica, recebe, id, retiro.id),
        ...atualizarHorarios(db, retiro.id, plano),
      ]);
      await aplicarRetag(db, retiro.id);
      const ficou = { ...era, nome, musica, inicio, fim, recebe_fotos: recebe };
      return gravada(
        registrarDesfazer(momentos, { tipo: "edicao", ...ficou }, plano.mudancas),
        plano.resumo,
      );
    }

    const dia = texto("dia") ?? "";
    const plano = insercaoNoDia(momentos, dias, { dia, nome, horaInicio, horaFim });
    if (!plano.ok) return recusada(plano.erro);
    const resposta = texto("resposta");
    const decisao = decidirInsercao(plano, resposta, texto("previa"));
    if (decisao === "recusar") return recusada(ERRO_CONFIRMACAO_VELHA);
    // do lado só fica quem cai no horário de alguém da fila
    const doLado = plano.choque && resposta === "ao-mesmo-tempo";
    const faltaDizer = doLado && escolha === null;
    if (plano.previa && (decisao === "perguntar" || faltaDizer)) {
      // Nada é gravado: a tela abre a janela com o que vai mudar.
      const pergunta: Resposta = {
        tipo: "choque",
        choque: {
          textos: textosDoChoque(plano.previa, plano.junto, momentos, dia),
          previa: assinaturaDaInsercao(plano),
        },
        ...(await cronogramaDeAgora()),
      };
      return pergunta;
    }

    // do lado, a fila fica como estava
    const muda = doLado ? NINGUEM_ANDA : plano;
    const { inicio, fim } = plano;
    const novo: Omit<RetratoMomento, "id"> = {
      nome,
      musica,
      inicio,
      fim,
      ao_mesmo_tempo: doLado ? 1 : 0,
      recebe_fotos: doLado && escolha === 0 ? 0 : 1,
    };
    const resultados = await gravar([
      inserirMomento(db, retiro.id, dia, novo),
      ...atualizarHorarios(db, retiro.id, muda),
    ]);
    await aplicarRetag(db, retiro.id);
    const adicionado = resultados[0].meta.last_row_id;
    const insercao = { tipo: "insercao" as const, dia, id: adicionado, ...novo };
    return gravada(
      registrarDesfazer(momentos, insercao, muda.mudancas),
      muda.resumo,
      adicionado,
    );
  };

  try {
    // o await fica aqui, e não em cada return: sem ele, a leitura que falha depois de
    // gravar passaria por fora do catch
    return await lerEGravar(db, leituraDoRetiro(retiro.id), responder);
  } catch (e) {
    return semCronograma(fraseDoErro(e));
  }
}

// O site que não responde em 20 segundos, ou que a rede não alcança, vira uma resposta
// como as outras: a tela diz isso no pé, e o que foi digitado fica.
export async function clientAction({
  params,
  serverAction,
}: Route.ClientActionArgs): Promise<Resposta> {
  try {
    const resposta: Resposta = await comPrazo(serverAction());
    // na recusa por erro do banco, o cronograma não veio
    const { momentos, aMao } = { momentos: null, aMao: null, ...resposta };
    if (momentos !== null && aMao !== null) {
      leituras.trocar(params.edicao, { momentos, aMao });
    }
    return resposta;
  } catch (erro) {
    if (!naoRespondeu(erro)) throw erro;
    return { tipo: "sem-resposta" };
  }
}

export default function AdminCronograma({ loaderData, params }: Route.ComponentProps) {
  // outra edição é outra tela: nada do que estava aberto serve nela
  return <Cronograma key={params.edicao} lido={loaderData} />;
}

type Lido = Route.ComponentProps["loaderData"];
type Momentos = Pick<Lido, "momentos" | "aMao">;

const LARGO = "(min-width: 1024px)";

// A hora do aparelho, de minuto em minuto. No servidor e no primeiro desenho do navegador
// vale a que veio com a página: os dois têm que desenhar a mesma coisa.
const minutoDoAparelho = () => `${horaDoAparelho(new Date()).slice(0, 16)}:00`;

function acompanharORelogio(avisar: () => void) {
  const relogio = setInterval(avisar, 5_000);
  document.addEventListener("visibilitychange", avisar);
  return () => {
    clearInterval(relogio);
    document.removeEventListener("visibilitychange", avisar);
  };
}

// Quem decide é tela-do-cronograma.ts. Aqui se guarda o estado e se cumpre o que ela
// devolve: mandar o pedido, trocar o dia no endereço, levar o foco e rolar a página.
function Cronograma({ lido }: { lido: Lido }) {
  const { titulo, dias } = lido;
  const fetcher = useFetcher<typeof clientAction>();
  const navegar = useNavigate();
  const pedido = queryDaTela(useLocation(), useNavigation().location).get("dia");
  const relogio = useSyncExternalStore(
    acompanharORelogio,
    minutoDoAparelho,
    () => lido.agora,
  );

  // Os momentos são os da última leitura ou os da última resposta, o que chegou depois.
  const [estado, setEstado] = useState<{ tela: Tela } & Momentos>(() => ({
    tela: FECHADA,
    momentos: lido.momentos,
    aMao: lido.aMao,
  }));
  // A cópia que vale entre um gesto e outro: o segundo clique pode chegar antes de a tela
  // ser desenhada de novo.
  const vale = useRef(estado);

  // O dia em que a tela abriu, para o endereço que não diz nenhum. Não troca sozinho na
  // virada da meia-noite.
  const [abertura, setAbertura] = useState(() => ({
    dia: aoAbrir(null, dias, lido.momentos, lido.agora).dia.data,
  }));
  const dia =
    dias.find((d) => d.data === pedido) ??
    dias.find((d) => d.data === abertura.dia) ??
    dias[0];

  const { tela, momentos, aMao } = estado;
  const naMao = tela.levando !== null;
  // o que se desenha é igual no celular: quem troca é o CSS
  const cena: Cena = {
    dias,
    dia,
    momentos: momentosNaTela(tela, momentos),
    aMao,
    cel: false,
  };
  // Com o cartão na mão, a lista já foi medida: a marca de agora espera para trocar de linha.
  const [agora, setAgora] = useState(relogio);
  if (agora !== relogio && !naMao) setAgora(relogio);
  const linhas = linhasDoDia({ ...cena, aberto: tela.aberto, agora });

  const pagina = useRef<HTMLElement>(null);
  const abas = useRef<HTMLElement>(null);
  const coluna = useRef<HTMLElement>(null);
  const tituloDaColuna = useRef<HTMLHeadingElement>(null);
  const nome = useRef<HTMLTextAreaElement>(null);
  const novo = useRef<HTMLButtonElement>(null);
  const pe = useRef<HTMLDivElement>(null);

  // o que falta cumprir depois do próximo desenho
  const falta = useRef<{
    foco?: Passo["foco"];
    // quem tinha o foco antes dele
    comFoco?: Element | null;
    mostrar?: { quem: Quem; onde: Rolagem; suave?: true };
    ficarEm?: number;
    // de onde cada linha sai, e quem vai por cima
    desliza?: Foto;
  }>({});

  const estreita = () => !matchMedia(LARGO).matches;
  const alturaDaBarra = () => (estreita() ? (coluna.current?.offsetHeight ?? 0) : 0);
  const { camada, movimento, gestos } = useArraste({
    pagina,
    naMao,
    lerTela: () => vale.current.tela,
    passar,
    estreita,
    barra: alturaDaBarra,
    turnoDe: (ordem) => turnoDaOrdem(dia, vale.current.momentos, ordem),
  });

  const linhaDe = (qual: Quem | "vago" | "problema") =>
    pagina.current?.querySelector<HTMLElement>(`[data-linha="${qual}"]`) ?? null;

  function rolarAte(linha: HTMLElement, onde: Rolagem, suave = false) {
    const { top: topo, bottom: base } = linha.getBoundingClientRect();
    const janela = { altura: innerHeight, pe: alturaDaBarra() };
    const top = quantoRolar({ topo, base }, janela, onde);
    scrollBy({ top, behavior: suave && !pedeCalma() ? "smooth" : "auto" });
  }

  // O navegador rola a página até quem recebe o foco. Aqui quem decide se ela rola é a
  // tela, então ela volta para onde estava.
  function focar(alvo: HTMLElement | null) {
    if (alvo === null) return;
    const { scrollX, scrollY } = window;
    levarOFoco(alvo);
    scrollTo(scrollX, scrollY);
  }

  // A linha que muda de turno é outra no documento, e a alça dela perde o foco. Os campos
  // de um momento fecham quando a pessoa arrasta outro.
  function devolverOFoco(tinha: Element) {
    const id = tinha.closest<HTMLElement>("[data-momento]")?.dataset.momento;
    const alca = `[data-momento="${id}"] > .alca`;
    focar(pagina.current!.querySelector<HTMLElement>(alca) ?? novo.current);
  }

  useLayoutEffect(() => {
    // este desenho é de antes do último gesto, e o dele ainda vem
    if (estado !== vale.current) return;
    const { foco, comFoco, mostrar, ficarEm, desliza } = falta.current;
    falta.current = {};
    // daqui em diante se mede a lista, que precisa estar parada no lugar
    if (desliza) movimento.current!.limpar();
    if (ficarEm !== undefined) scrollTo(scrollX, ficarEm);
    if (foco === "nome") {
      focar(nome.current);
      const fim = nome.current?.value.length ?? 0;
      nome.current?.setSelectionRange(fim, fim);
    } else if (foco === "titulo") {
      focar(tituloDaColuna.current);
    } else if (foco !== undefined) {
      focar(foco === "novo" ? novo.current : linhaDe(foco));
    } else if (comFoco && !comFoco.isConnected) {
      devolverOFoco(comFoco);
    }
    const linha = mostrar && linhaDe(mostrar.quem);
    if (linha) rolarAte(linha, mostrar.onde, mostrar.suave);
    if (desliza) movimento.current!.deslizar(desliza);
    else movimento.current?.conferir();
  });

  function passar(evento: Evento, novos?: Momentos) {
    const { tela, momentos, aMao } = { ...vale.current, ...novos };
    const cel = estreita();
    const passo = acontecer(tela, evento, { dias, dia, momentos, aMao, cel });
    vale.current = { tela: passo.tela, momentos, aMao };
    setEstado(vale.current);
    falta.current.comFoco = document.activeElement;
    if (passo.foco !== undefined) falta.current.foco = passo.foco;
    if (passo.mostrar) falta.current.mostrar = passo.mostrar;
    if (passo.desliza !== undefined) {
      falta.current.desliza = movimento.current!.fotografar(passo.desliza);
    }
    if (passo.pedido) fetcher.submit(passo.pedido, { method: "post" });
    if (passo.irPara) {
      navegar(`?dia=${passo.irPara}`, { replace: true, preventScrollReset: true });
    }
  }

  // Quem abriu durante o retiro vai para o dia de hoje, no momento de agora, pela hora do
  // aparelho. O roteador leva a página ao alto quando termina de abrir, e com o clientLoader
  // isso só acontece quando a leitura dele chega. Por isso a tela espera por ela, e rola no
  // desenho seguinte: este efeito fica depois do de cima. Quem não vai a lugar nenhum
  // continua onde estava, porque pode ter rolado antes de o JavaScript chegar.
  const [veioComAPagina] = useState(() => !leituras.guardou(lido));
  const abriu = useRef(false);
  useLayoutEffect(() => {
    if (abriu.current || !leituras.guardou(lido)) return;
    abriu.current = true;
    const { dia, rolarAte } = aoAbrir(
      pedido,
      dias,
      lido.momentos,
      horaDoAparelho(new Date()),
    );
    if (rolarAte !== null) falta.current.mostrar = { quem: rolarAte, onde: "agora" };
    else if (veioComAPagina) falta.current.ficarEm = scrollY;
    setAbertura({ dia: dia.data });
  }, [lido]);

  // Num celular estreito as abas não cabem, e a linha delas rola de lado até a ligada.
  useLayoutEffect(() => {
    const linha = abas.current!;
    const ligada = linha.querySelector<HTMLElement>("[aria-current]")!;
    linha.scrollLeft = rolagemAteOMeio(
      { inicio: ligada.offsetLeft, largura: ligada.offsetWidth },
      { largura: linha.clientWidth, conteudo: linha.scrollWidth },
    );
  }, [dia.data]);

  // A resposta vem antes da leitura: as duas podem chegar no mesmo desenho, e o clique que
  // esperava a resposta não pode se perder.
  const respondida = useRef(fetcher.data);
  useEffect(() => {
    const resposta = fetcher.data;
    if (resposta === undefined || resposta === respondida.current) return;
    respondida.current = resposta;
    const { momentos, aMao } = { momentos: null, aMao: null, ...resposta };
    const novos = momentos !== null && aMao !== null ? { momentos, aMao } : undefined;
    passar({ tipo: "respondeu", resposta }, novos);
  }, [fetcher.data]);

  const lidos = useRef(lido.momentos);
  useEffect(() => {
    // com o cartão na mão, a lista não muda embaixo: a leitura entra quando ele sair
    if (naMao || lido.momentos === lidos.current) return;
    lidos.current = lido.momentos;
    passar({ tipo: "leu" }, { momentos: lido.momentos, aMao: lido.aMao });
  }, [lido.momentos, lido.aMao, naMao]);

  const aoTeclar = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape" && !e.isComposing) passar({ tipo: "saiu" });
  });
  useEffect(() => {
    const ouvir = (e: KeyboardEvent) => aoTeclar(e);
    addEventListener("keydown", ouvir);
    return () => removeEventListener("keydown", ouvir);
  }, []);

  // O que cobre o fim da janela tem altura que varia: o pé da coluna e, no celular, a
  // barra inteira. O CSS precisa das duas.
  useEffect(() => {
    const medir = () => {
      const { style } = pagina.current!;
      style.setProperty("--pe", `${pe.current?.offsetHeight ?? 0}px`);
      style.setProperty("--barra", `${coluna.current?.offsetHeight ?? 0}px`);
      // a frase que entra no pé não pode cobrir o campo em que a pessoa está
      const campo = document.activeElement?.closest(".lado-alto :is(input, textarea, button)");
      campo?.scrollIntoView({ block: "nearest" });
    };
    // no quadro seguinte: mudar alturas aqui dentro chamaria o observador de novo
    let quadro = 0;
    const observador = new ResizeObserver(() => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(medir);
    });
    observador.observe(pe.current!);
    observador.observe(coluna.current!);
    return () => {
      cancelAnimationFrame(quadro);
      observador.disconnect();
    };
  }, []);

  const irAte = (qual: "vago" | "problema") => {
    const linha = linhaDe(qual);
    if (linha === null) return;
    focar(linha);
    rolarAte(linha, "link", true);
  };

  return (
    <main ref={pagina} data-levando={naMao || undefined} className="trabalho">
      <header className="trabalho-topo">
        <LinkDeVoltar para="/admin/retiros" destino="Retiros" />
        {/* o número não se separa do nome no fim da linha */}
        <h1>Cronograma do {titulo.replace(" ", "\u00a0")}</h1>
      </header>
      <nav ref={abas} aria-label="Dias" className="partes">
        {dias.map((d) => (
          <Link
            key={d.data}
            to={`?dia=${d.data}`}
            onClick={(e) => {
              // com uma destas, a pessoa quer outra aba do navegador
              if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              passar({ tipo: "clicou", destino: { tipo: "dia", data: d.data } });
            }}
            aria-current={d === dia ? "page" : undefined}
            className={d === dia ? "parte com-pes" : "parte"}
          >
            {nomePublicoDoDia(d)}
          </Link>
        ))}
      </nav>
      <div className="trabalho-corpo cronograma">
        <ColunaDoCronograma
          ref={coluna}
          refs={{ titulo: tituloDaColuna, nome, novo, pe }}
          tela={tela}
          cena={cena}
          aoAcontecer={passar}
          aoIr={irAte}
        />
        <div className="resumo so-estreito">
          <ResumoDoDia cena={cena} gesto="Toque" aoIr={irAte} />
        </div>
        <DiaDoCronograma
          turnos={
            tela.levando === null ? linhas : linhasLevando(linhas, momentos, tela.levando)
          }
          nomeDoDia={nomePublicoDoDia(dia)}
          aberto={tela.aberto?.quem ?? null}
          esperando={tela.espera !== null}
          gestos={gestos}
          aoClicar={(destino) => passar({ tipo: "clicou", destino })}
        />
      </div>
      <JanelaDoCronograma janela={tela.janela} aoAcontecer={passar} />
      {/* o cartão que está na mão, e o React não sabe o que há aqui dentro */}
      <div ref={camada} inert className="por-cima" />
    </main>
  );
}
