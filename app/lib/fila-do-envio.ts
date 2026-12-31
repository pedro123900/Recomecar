// A fila do envio: três arquivos ao mesmo tempo, o prazo de quem trava e a pausa quando a
// conexão cai. Aqui não há rede nem tela: quem usa entrega os passos de um arquivo e o jeito
// de conferir a conexão, e ouve o que acontece. É o que deixa testar tudo com relógio falso.

import type { FalhaEnvio } from "./upload";

// Com internet boa, três leva metade do tempo de um. Com mais, cada arquivo demora mais
// para subir, e uma queda no meio joga fora mais do que já tinha ido.
export const AO_MESMO_TEMPO = 3;

// O arquivo que passa este tempo sem dar sinal, com a conexão boa, larga o lugar.
export const PRAZO_MS = 60_000;

// O pedido que já estava aberto quando a conexão voltou tem este tempo para dar sinal. Às
// vezes ele morreu com a conexão velha, e o navegador não avisa.
const PRAZO_DA_VOLTA_MS = 20_000;

// Todos calados por este tempo: a conexão pode ter caído sem o navegador perceber.
const SILENCIO_MS = 10_000;
const ENTRE_CONFERENCIAS_MS = 5_000;

// A pausa mais curta que isto não chega à tela, e a que chegou fica o mínimo: a janela
// piscaria.
const PISCAR_MS = 3_000;
const NO_MINIMO_MS = 2_000;

// O mesmo pedido, sem resposta e com a conexão boa, é repetido depois destas esperas.
const ESPERAS_MS = [1_000, 3_000, 10_000];

// O arquivo tenta de novo uma vez, no fim da fila.
const TENTATIVAS = 2;

// Tantas quedas em cima do mesmo arquivo, e ele passa a vez. Ele recomeça do zero a cada uma:
// numa internet que cai toda hora, um vídeo comprido prenderia os outros vídeos para sempre.
const QUEDAS = 2;

const TIQUE_MS = 1_000;
// O navegador atrasa o relógio da aba escondida para um tique por minuto, e o computador
// que dormiu acorda horas depois. O teto serve aos dois: escondida, o prazo ainda corre;
// dormindo, o tempo parado não conta inteiro.
const TETO_DO_TIQUE_MS = 30_000;

export type Causa = "internet" | "site" | "login";

export interface Pausa {
  causa: Causa;
  // quando a conexão deu o último sinal; se a causa mudou no meio, quando a nova apareceu
  desde: number;
}

// O pedido ficou sem resposta, ou ela foi um erro que costuma passar. Vale repetir.
export class SemResposta extends Error {
  constructor(readonly falha: FalhaEnvio) {
    super(`sem resposta: ${falha.tipo}`);
  }
}

// O arquivo passou do prazo.
export class Travou extends Error {
  constructor(readonly falha: FalhaEnvio) {
    super(`travou: ${falha.tipo}`);
  }
}

// A pessoa parou o envio. Quem usa a fila nunca vê este erro.
class Parou extends Error {}

// Vai para o fim da fila sem gastar a tentativa: a culpa é da conexão. Este também não sai
// daqui.
class PassouAVez extends Error {}

export interface Passo {
  // O que se faz no navegador, um arquivo de cada vez: abrir três fotos de 24 MP juntas
  // ocuparia uns 300 MB de memória. Quando o `sinal` manda, o arquivo já largou o lugar, e quem
  // o abria solta o que puder: o seguinte começa ao lado.
  umPorVez<T>(fazer: (sinal: AbortSignal) => Promise<T>): Promise<T>;
  // Um pedido pela rede. Quem o faz chama `andou` a cada sinal de vida e larga tudo quando
  // o `sinal` manda.
  pelaRede<T>(pedir: (sinal: AbortSignal, andou: () => void) => Promise<T>): Promise<T>;
  // Espera os que entraram antes e empatam com este. Vai logo antes do registro: é a ordem
  // dele que desempata no site. Quem espera já subiu, e não ocupa lugar. O `aoEsperar` só é
  // chamado se houver por quem esperar.
  minhaVez(aoEsperar: () => void): Promise<void>;
}

export interface OQueAcontece<I, R> {
  // foi para o fim da fila, para tentar mais uma vez
  aoDevolver(item: I): void;
  aoTerminar(item: I, resultado: R): void;
  aoPausar(pausa: Pausa): void;
  aoContinuar(): void;
}

export interface Fila<I> {
  // Devolve o que não chegou a terminar, na ordem do lote: quase sempre nada, a não ser que
  // a pessoa tenha parado.
  rodar(itens: I[]): Promise<I[]>;
  parar(): void;
  // para os avisos do navegador de que a conexão caiu ou voltou
  conferir(): void;
}

export function criarFila<I, R>({
  enviar,
  desistir,
  sondar,
  naoDivide,
  empatam,
  ...acontece
}: {
  enviar(item: I, passo: Passo): Promise<R>;
  // As duas tentativas acabaram, ou o envio lançou um erro que não passa.
  desistir(item: I, erro: unknown, sinal: AbortSignal): Promise<R>;
  // nulo quando a conexão está boa
  sondar(): Promise<Causa | null>;
  // Destes vai um de cada vez, e os outros arquivos passam pelos outros dois lugares.
  naoDivide(item: I): boolean;
  // a data dos dois é a mesma, ou nenhum tem
  empatam(a: I, b: I): boolean;
} & OQueAcontece<I, R>): Fila<I> {
  interface EmAndamento {
    naRede: boolean;
    // a hora do último sinal, e quanto do tempo depois dele já conta para o prazo
    sinalEm: number;
    silencio: number;
    // já estava aberto quando a conexão voltou, e ainda não deu sinal
    deAntesDaPausa: boolean;
    controle: AbortController;
  }

  interface Vez {
    item: I;
    // o lugar dele no lote
    posicao: number;
    tentativa: number;
    // quantas vezes ele já voltou para a fila
    voltas: number;
  }

  const naFila: Vez[] = [];
  // os que estão no meio, do que entrou primeiro ao último
  const emCurso = new Set<I>();
  // destes, os que já subiram e esperam a vez de gravar
  const jaSubiram = new Set<I>();
  const andamento = new Set<EmAndamento>();
  const fim = new AbortController();
  // `comecou` é o da pausa inteira, e `naTela`, quando ela apareceu. `voltou`: a conexão já
  // está boa, e só falta o tempo mínimo na tela.
  let pausa:
    | (Pausa & { comecou: number; naTela: number | null; voltou: boolean })
    | null = null;
  let conferindo: Promise<boolean> | null = null;
  let conferidaEm = -Infinity;
  // Quando a conexão deu o último sinal: um arquivo andou, uma resposta chegou ou a conferência
  // achou tudo no lugar. Quem o deu pode já ter saído do andamento, como o que acaba de cair.
  let ultimoSinal = Date.now();
  let naEspera: (() => void)[] = [];

  const parou = () => fim.signal.aborted;
  const quandoParar = new Promise<null>((seguir) => {
    fim.signal.addEventListener("abort", () => seguir(null));
  });

  function vigiados(): EmAndamento[] {
    const todos = [...andamento];
    const pelaRede = todos.filter((p) => p.naRede);
    return pelaRede.length > 0 ? pelaRede : todos;
  }

  function pausar(causa: Causa, comecou: number) {
    if (pausa === null) {
      pausa = { causa, desde: ultimoSinal, comecou, naTela: null, voltou: false };
    } else if (pausa.causa !== causa) {
      pausa.causa = causa;
      pausa.desde = Date.now();
      if (pausa.naTela !== null) acontece.aoPausar({ causa, desde: pausa.desde });
    }
    pausa.voltou = false;
    mostrarAPausa();
  }

  function mostrarAPausa() {
    if (pausa === null || pausa.naTela !== null) return;
    if (Date.now() - pausa.comecou < PISCAR_MS) return;
    pausa.naTela = Date.now();
    acontece.aoPausar({ causa: pausa.causa, desde: pausa.desde });
  }

  function continuar() {
    if (pausa === null) return;
    const { naTela } = pausa;
    if (naTela !== null && Date.now() - naTela < NO_MINIMO_MS) {
      // quem continua é o tique: nada anda atrás de uma janela que ainda diz que parou
      pausa.voltou = true;
      return;
    }
    pausa = null;
    for (const passo of andamento) {
      darSinal(passo);
      passo.deAntesDaPausa = passo.naRede;
    }
    soltar();
    if (naTela !== null) acontece.aoContinuar();
  }

  function soltar() {
    const todos = naEspera;
    naEspera = [];
    for (const seguir of todos) seguir();
  }

  // Uma conferência de cada vez: três arquivos que caem juntos fazem uma pergunta só. Quem para
  // não espera a resposta, e ela não mexe na janela que já terminou. `comecou` é a hora da queda,
  // se for uma: a de agora, ou a do último sinal quando a rede ficou muda.
  function conferir(comecou = Date.now()): Promise<boolean> {
    conferindo ??= Promise.race([
      sondar().catch((): Causa => "site"),
      quandoParar,
    ]).then((causa) => {
      conferindo = null;
      if (parou()) return false;
      conferidaEm = Date.now();
      if (causa === null) {
        ultimoSinal = conferidaEm;
        continuar();
      } else pausar(causa, comecou);
      // Aqui também, e não só no tique: com a aba escondida e todos calados, cada tique começa
      // uma pergunta, e ninguém venceria nunca.
      if (pausa === null) vencer();
      return causa === null;
    });
    return conferindo;
  }

  function darSinal(passo: EmAndamento) {
    passo.sinalEm = ultimoSinal = Date.now();
    passo.silencio = 0;
  }

  function vencer() {
    for (const passo of andamento) {
      const prazo = passo.deAntesDaPausa ? PRAZO_DA_VOLTA_MS : PRAZO_MS;
      if (passo.silencio >= prazo) passo.controle.abort();
    }
  }

  // O navegador avisou que algo mudou. A pergunta que já estava no ar pode ter saído antes:
  // quando ela acaba, a tela faz outra na hora, e não daqui a 5 segundos.
  async function algoMudouNaRede() {
    await conferindo;
    if (!parou()) void conferir();
  }

  // Quem espera a pausa acabar, a vez de gravar ou um lugar livre acorda a cada mudança e
  // confere de novo.
  const algoMudar = () => new Promise<void>((seguir) => naEspera.push(seguir));

  async function livre() {
    while (pausa !== null && !parou()) await algoMudar();
    if (parou()) throw new Parou();
  }

  function esperar(ms: number): Promise<void> {
    return new Promise((seguir) => {
      const relogio = setTimeout(seguir, ms);
      const largar = () => {
        clearTimeout(relogio);
        seguir();
      };
      fim.signal.addEventListener("abort", largar, { once: true });
    });
  }

  let ultimoTique = 0;
  function tique() {
    const agora = Date.now();
    const passou = Math.min(agora - ultimoTique, TETO_DO_TIQUE_MS);
    ultimoTique = agora;
    if (pausa !== null) {
      mostrarAPausa();
      if (pausa.voltou) continuar();
      else if (agora - conferidaEm >= ENTRE_CONFERENCIAS_MS) void conferir();
      return;
    }
    // O tique que demorou não faz ninguém mais calado do que esteve: quem deu sinal há 5
    // segundos está calado há 5.
    for (const passo of andamento) {
      passo.silencio = Math.min(passo.silencio + passou, agora - passo.sinalEm);
    }
    const calados = vigiados();
    const todosCalados =
      calados.length > 0 && calados.every((p) => p.silencio >= SILENCIO_MS);
    if (todosCalados && agora - conferidaEm >= SILENCIO_MS) void conferir(ultimoSinal);
    // Com uma conferência no meio, ninguém vence: se a conexão caiu, a culpa não é do arquivo.
    if (conferindo === null) vencer();
  }

  // Um passo até ele dar certo, vencer o prazo ou esgotar as repetições. O `cortado` é
  // chamado quando a conexão volta, e o pedido que estava aberto não.
  async function fazer<T>(
    naRede: boolean,
    cortado: () => void,
    pedir: (sinal: AbortSignal, andou: () => void) => Promise<T>,
  ): Promise<T> {
    for (let repeticoes = 0; ; ) {
      await livre();
      const passo: EmAndamento = {
        naRede,
        sinalEm: Date.now(),
        silencio: 0,
        deAntesDaPausa: false,
        controle: new AbortController(),
      };
      const { signal } = passo.controle;
      const largou = new Promise<never>((_, recusar) => {
        signal.addEventListener("abort", () => recusar(new Parou()));
      });
      const andou = () => {
        darSinal(passo);
        passo.deAntesDaPausa = false;
      };
      andamento.add(passo);
      let erro: unknown;
      try {
        // Sem esperar o `pedir`: quem abre uma foto não tem como largar no meio.
        const feito = await Promise.race([pedir(signal, andou), largou]);
        if (naRede) darSinal(passo);
        return feito;
      } catch (e) {
        erro = e;
      } finally {
        andamento.delete(passo);
      }
      if (parou()) throw new Parou();
      if (signal.aborted) {
        // A conexão voltou, e este pedido não. Começa outro, e a tentativa não se perde.
        if (passo.deAntesDaPausa) {
          cortado();
          continue;
        }
        throw new Travou({ tipo: naRede ? "parado" : "parado-abrindo" });
      }
      if (!(erro instanceof SemResposta)) throw erro;
      passo.controle.abort();
      // com a pausa ainda na tela, a conexão já voltou, e este pedido é um dos que ela cortou
      if (!(await conferir()) || pausa !== null) {
        await livre();
        cortado();
        continue;
      }
      if (repeticoes === ESPERAS_MS.length) throw erro;
      await esperar(ESPERAS_MS[repeticoes++]);
    }
  }

  let ultimoDaVez: Promise<unknown> = Promise.resolve();
  function passoDe(item: I): Passo {
    let quedas = 0;
    function cortado() {
      quedas++;
      // sem ninguém esperando, não há para quem passar
      if (quedas >= QUEDAS && naFila.length + jaSubiram.size > 0) throw new PassouAVez();
    }
    function temNaFrente() {
      for (const outro of emCurso) {
        if (outro === item) return false;
        if (empatam(outro, item)) return true;
      }
      return false;
    }
    return {
      pelaRede: (pedir) => fazer(true, cortado, pedir),
      async minhaVez(aoEsperar) {
        if (!temNaFrente()) return;
        aoEsperar();
        jaSubiram.add(item);
        soltar();
        while (temNaFrente()) await algoMudar();
        jaSubiram.delete(item);
      },
      async umPorVez(abrir) {
        const antes = ultimoDaVez;
        let passarAVez!: () => void;
        ultimoDaVez = new Promise<void>((seguir) => {
          passarAVez = seguir;
        });
        await antes;
        try {
          return await fazer(false, cortado, abrir);
        } finally {
          passarAVez();
        }
      },
    };
  }

  // Quem volta vai para depois dos que ainda não tiveram a vez. Entre os que voltaram, vai
  // primeiro quem voltou menos vezes: só pela ordem do lote, com dois vídeos compridos numa
  // internet que cai toda hora, o segundo nunca teria a vez. Ela desempata: três cortados pela
  // mesma queda não trocam de ordem.
  function voltarParaAFila(vez: Vez) {
    naFila.push({ ...vez, voltas: vez.voltas + 1 });
    naFila.sort((a, b) => a.voltas - b.voltas || a.posicao - b.posicao);
  }

  async function rodar(itens: I[]): Promise<I[]> {
    const terminados = new Set<I>();
    naFila.push(...itens.map((item, posicao) => ({ item, posicao, tentativa: 1, voltas: 0 })));

    async function tentar(vez: Vez) {
      const { item, tentativa } = vez;
      let resultado: R;
      try {
        resultado = await enviar(item, passoDe(item));
      } catch (erro) {
        if (parou()) return;
        const gastou = erro instanceof SemResposta || erro instanceof Travou;
        if (erro instanceof PassouAVez || (gastou && tentativa < TENTATIVAS)) {
          voltarParaAFila({ ...vez, tentativa: gastou ? tentativa + 1 : tentativa });
          acontece.aoDevolver(item);
          return;
        }
        resultado = await desistir(item, erro, fim.signal);
      }
      terminados.add(item);
      acontece.aoTerminar(item, resultado);
    }

    async function ocuparLugar(vez: Vez) {
      emCurso.add(vez.item);
      // O erro que chega aqui é o do próprio desistir, e nem ele pode prender a janela: o
      // arquivo conta como quem não terminou.
      await tentar(vez).catch(() => {});
      emCurso.delete(vez.item);
      soltar();
    }

    const temLugar = () => emCurso.size - jaSubiram.size < AO_MESMO_TEMPO;

    // O primeiro que pode ir. Pode não haver nenhum: só sobraram os que não dividem, e um
    // deles está no meio.
    function proximo() {
      const ocupado = [...emCurso].some(naoDivide);
      const i = naFila.findIndex(({ item }) => !ocupado || !naoDivide(item));
      return i < 0 ? undefined : naFila.splice(i, 1)[0];
    }

    ultimoTique = Date.now();
    const relogio = setInterval(tique, TIQUE_MS);
    for (;;) {
      while (!parou() && temLugar()) {
        const vez = proximo();
        if (vez === undefined) break;
        void ocuparLugar(vez);
      }
      if (emCurso.size === 0) break;
      await algoMudar();
    }
    clearInterval(relogio);
    // a resposta de uma pergunta que ainda está no ar não mexe na janela que já terminou
    fim.abort();
    return itens.filter((item) => !terminados.has(item));
  }

  function parar() {
    fim.abort();
    for (const passo of andamento) passo.controle.abort();
    soltar();
  }

  return { rodar, parar, conferir: () => void algoMudouNaRede() };
}
