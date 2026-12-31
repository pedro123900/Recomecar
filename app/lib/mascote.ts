// Mascote em pixel art que caminha sobre a barra do modal de envio do admin.
//
// Única animação decorativa do site, exceção ao DESIGN.md decidida pelo Pedro
// em 20/12/2026: vale só para este mascote, só no modal de envio, só a partir
// de 768 px de largura de tela.
//
// Aqui mora só a conta: qual tira, qual quadro e qual posição em cada momento.
// O componente guarda o relógio e desenha.

export const LADO_DA_ARTE = 32;
export const ESCALA = 3;
/** O quadro na tela: 32 px de arte ampliados 3x, sem borrar. */
export const LADO = LADO_DA_ARTE * ESCALA;

/**
 * O quanto o quadro recua para o pé da frente cair na ponta do preenchimento,
 * e não a borda esquerda do quadro.
 */
export const RECUO_DO_PE = 66;

/**
 * O ponto mais à direita em que o mascote cabe inteiro sobre a barra. É o
 * limite físico do passeio: só ele pode mover o mascote sem caminhada, porque
 * barra que encolheu o deixaria fora dela.
 */
export function limiteDaBarra(largura: number): number {
  return Math.max(largura - LADO, 0);
}

/**
 * Onde o mascote quer estar: o pé da frente na ponta do preenchimento, sem
 * nunca sair dos limites da barra. Barra mais estreita que o quadro do
 * mascote não tem para onde andar, e o alvo fica em 0.
 */
export function alvoDoMascote(fracao: number, largura: number): number {
  const presa = Math.min(Math.max(fracao, 0), 1);
  return Math.min(Math.max(presa * largura - RECUO_DO_PE, 0), limiteDaBarra(largura));
}

export type Tira = "caminhada" | "espera" | "virar" | "aureola" | "joinha";

/**
 * As cinco tiras da arte, aprovada pelo Pedro em 20/12/2026. Cada arquivo é
 * uma tira horizontal de quadros de 32x32 px lado a lado, da esquerda para a
 * direita: o quadro N começa no x = 32 * (N - 1). Os quadros são contados a
 * partir de 1, como na tabela da arte.
 */
export const TIRAS: Record<Tira, { arquivo: string; quadros: number }> = {
  caminhada: { arquivo: "/mascote/mascote-caminhada.png", quadros: 5 },
  espera: { arquivo: "/mascote/mascote-espera.png", quadros: 4 },
  virar: { arquivo: "/mascote/mascote-virar.png", quadros: 2 },
  aureola: { arquivo: "/mascote/mascote-aureola.png", quadros: 3 },
  joinha: { arquivo: "/mascote/mascote-joinha.png", quadros: 3 },
};

/** Um passo da caminhada avança 3 px na tela, que é 1 px da arte. */
export const PASSO_PX = 3;
export const QUADRO_MS = 110;
/** Piso do quadro quando ele corre: abaixo disso a troca vira borrão. */
export const QUADRO_MS_MIN = 45;
export const VELOCIDADE_BASE = PASSO_PX / QUADRO_MS;
/** Um ciclo inteiro da caminhada: 5 quadros de 3 px. */
export const CICLO_PX = PASSO_PX * TIRAS.caminhada.quadros;
/** Ficando para trás, ele alcança o alvo em cerca de um segundo. */
export const ALCANCAR_MS = 1000;
export const LARGURA_MINIMA_DA_TELA = 768;
/**
 * Teto de quadros por chamada. O requestAnimationFrame chega a cada ~17 ms, e
 * o quadro mais curto da arte dura 45 ms: em funcionamento normal uma chamada
 * nunca precisa de mais de um quadro. Mais que isso quer dizer que o relógio
 * saltou — aba em segundo plano, ou thread principal travada convertendo HEIC
 * ou gerando derivadas de vídeo. O tempo perdido então não vira quadro: o
 * mascote anda o teto e reancora no agora, para alcançar o alvo caminhando, em
 * vez de aparecer de uma vez lá na frente.
 */
export const TETO_DE_QUADROS = 2;

export interface QuadroDaSequencia {
  tira: Tira;
  quadro: number;
  /** quanto o quadro dura; null fica até o modal fechar */
  ms: number | null;
}

/**
 * A espera: 1 parado, 2 respira, 3 pisca, 4 olha para trás. Recomeça do
 * primeiro item cada vez que ele para, e repete enquanto ele ficar parado.
 * A ordem e os tempos vêm da arte aprovada pelo Pedro em 20/12/2026.
 */
export const ESPERA: QuadroDaSequencia[] = [
  { tira: "espera", quadro: 1, ms: 1000 },
  { tira: "espera", quadro: 2, ms: 500 },
  { tira: "espera", quadro: 1, ms: 900 },
  { tira: "espera", quadro: 3, ms: 120 },
  { tira: "espera", quadro: 1, ms: 700 },
  { tira: "espera", quadro: 2, ms: 500 },
  { tira: "espera", quadro: 1, ms: 600 },
  { tira: "espera", quadro: 4, ms: 1100 },
  { tira: "espera", quadro: 1, ms: 700 },
  { tira: "espera", quadro: 2, ms: 500 },
];

/** Lote inteiro enviado: ele vira de frente, ganha auréola e faz joinha. */
export const FIM_ENVIADO: QuadroDaSequencia[] = [
  { tira: "espera", quadro: 1, ms: 160 },
  { tira: "virar", quadro: 1, ms: 90 },
  { tira: "virar", quadro: 2, ms: 700 },
  { tira: "aureola", quadro: 1, ms: 70 },
  { tira: "aureola", quadro: 2, ms: 90 },
  { tira: "aureola", quadro: 3, ms: 1000 },
  { tira: "joinha", quadro: 1, ms: 80 },
  { tira: "joinha", quadro: 2, ms: 90 },
  { tira: "joinha", quadro: 3, ms: null },
];

/** Com uma falha que seja: ele só vira de frente. Sem auréola, sem joinha. */
export const FIM_COM_FALHA: QuadroDaSequencia[] = [
  { tira: "espera", quadro: 1, ms: 160 },
  { tira: "virar", quadro: 1, ms: 90 },
  { tira: "virar", quadro: 2, ms: null },
];

export type Fase = "esperando" | "andando" | "fim";

export interface EstadoDoMascote {
  fase: Fase;
  tira: Tira;
  /** contado a partir de 1, como na arte */
  quadro: number;
  /** px a partir da borda esquerda da barra */
  x: number;
  /** posição dentro da sequência da fase (ou dentro do ciclo da caminhada) */
  item: number;
  /** só vale na fase "fim" */
  comFalha: boolean;
  /** o ms do relógio em que o quadro de agora começou */
  desde: number;
  /** quanto o quadro de agora dura; null fica até o modal fechar */
  duracao: number | null;
  /** px por ms da caminhada de agora; volta à base toda vez que ele para */
  velocidade: number;
}

export interface EntradaDoMascote {
  agora: number;
  alvo: number;
  /** o limite físico do passeio, de `limiteDaBarra` */
  limite: number;
  terminou: boolean;
  temFalha: boolean;
}

export function estadoInicial(agora: number): EstadoDoMascote {
  return {
    fase: "esperando",
    tira: "espera",
    quadro: 1,
    x: 0,
    item: 0,
    comFalha: false,
    desde: agora,
    duracao: ESPERA[0].ms,
    velocidade: VELOCIDADE_BASE,
  };
}

function sequenciaDoFim(comFalha: boolean): QuadroDaSequencia[] {
  return comFalha ? FIM_COM_FALHA : FIM_ENVIADO;
}

/**
 * O ritmo da caminhada. No passo base são 3 px a cada 110 ms. Ficando para
 * trás, a cadência encurta antes de o passo crescer, até o piso de 45 ms:
 * assim o pé quase não escorrega, e a corrida se lê pela troca rápida de
 * quadros. A velocidade do quadro anterior entra no máximo porque, sem ela,
 * recalcular a distância a cada quadro faria ele desacelerar sem nunca chegar.
 */
function ritmo(
  x: number,
  alvo: number,
  velocidadeAnterior: number,
): { velocidade: number; duracao: number } {
  const distancia = Math.max(alvo - x, 0);
  const velocidade = Math.max(
    VELOCIDADE_BASE,
    distancia / ALCANCAR_MS,
    velocidadeAnterior,
  );
  const duracao = Math.min(
    Math.max(PASSO_PX / velocidade, QUADRO_MS_MIN),
    QUADRO_MS,
  );
  return { velocidade, duracao };
}

function precisaAndar(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
): boolean {
  if (estado.fase === "fim") return false;
  const distancia = entrada.alvo - estado.x;
  if (distancia <= 0) return false;
  // começada a caminhada, ele vai até o alvo: parar no meio seria andar no lugar
  if (estado.fase === "andando") return true;
  // no fim do lote ele anda qualquer distância, para virar na ponta da barra
  if (entrada.terminou) return true;
  // a barra anda ~1 px por segundo: só um ciclo inteiro de distância tira ele
  // do lugar, senão ele passaria o envio andando sem sair do lugar
  return distancia >= CICLO_PX;
}

function comecarAndar(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
  agora: number,
): EstadoDoMascote {
  const { velocidade, duracao } = ritmo(estado.x, entrada.alvo, VELOCIDADE_BASE);
  return {
    ...estado,
    fase: "andando",
    tira: "caminhada",
    quadro: 1,
    item: 0,
    desde: agora,
    duracao,
    velocidade,
  };
}

function comecarEsperar(estado: EstadoDoMascote, agora: number): EstadoDoMascote {
  const primeiro = ESPERA[0];
  return {
    ...estado,
    fase: "esperando",
    tira: primeiro.tira,
    quadro: primeiro.quadro,
    item: 0,
    desde: agora,
    duracao: primeiro.ms,
    velocidade: VELOCIDADE_BASE,
  };
}

function comecarFim(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
  agora: number,
): EstadoDoMascote {
  const primeiro = sequenciaDoFim(entrada.temFalha)[0];
  return {
    ...estado,
    fase: "fim",
    comFalha: entrada.temFalha,
    tira: primeiro.tira,
    quadro: primeiro.quadro,
    item: 0,
    desde: agora,
    duracao: primeiro.ms,
    velocidade: VELOCIDADE_BASE,
  };
}

/** Mudança de fase que não espera o quadro de agora vencer. */
function transicao(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
  agora: number,
): EstadoDoMascote {
  if (estado.fase === "fim") return estado;
  if (precisaAndar(estado, entrada)) {
    return estado.fase === "andando"
      ? estado
      : comecarAndar(estado, entrada, agora);
  }
  if (entrada.terminou) return comecarFim(estado, entrada, agora);
  if (estado.fase === "andando") return comecarEsperar(estado, agora);
  return estado;
}

function trocarQuadro(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
  agora: number,
): EstadoDoMascote {
  if (estado.fase === "andando") {
    // a posição anda uma distância fixa por quadro, nunca entre quadros
    const x = Math.min(
      estado.x + estado.velocidade * (estado.duracao ?? 0),
      entrada.alvo,
    );
    const item = (estado.item + 1) % TIRAS.caminhada.quadros;
    const { velocidade, duracao } = ritmo(x, entrada.alvo, estado.velocidade);
    return { ...estado, x, item, quadro: item + 1, desde: agora, duracao, velocidade };
  }
  const sequencia =
    estado.fase === "fim" ? sequenciaDoFim(estado.comFalha) : ESPERA;
  // A espera recomeça sozinha. A sequência do fim para no último quadro: hoje
  // quem segura é o `ms: null` dele, e o Math.min é a trava para o dia em que
  // alguém puser um tempo ali e o joinha voltar sozinho para a espera.
  const item =
    estado.fase === "fim"
      ? Math.min(estado.item + 1, sequencia.length - 1)
      : (estado.item + 1) % sequencia.length;
  const passo = sequencia[item];
  return {
    ...estado,
    item,
    tira: passo.tira,
    quadro: passo.quadro,
    desde: agora,
    duracao: passo.ms,
  };
}

/** A posição que a barra impõe, sem caminhada. Ver o comentário em `avancar`. */
function prender(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
): EstadoDoMascote {
  const x = Math.min(
    estado.fase === "fim" ? Math.max(estado.x, entrada.alvo) : estado.x,
    entrada.limite,
  );
  return x === estado.x ? estado : { ...estado, x };
}

/**
 * Leva o mascote até `entrada.agora`. Função pura: o componente só guarda o
 * estado que sai daqui e desenha.
 */
export function avancar(
  estado: EstadoDoMascote,
  entrada: EntradaDoMascote,
): EstadoDoMascote {
  // Na pose do fim ele mora na ponta: barra que mudou de largura o leva junto,
  // como no caminho de movimento reduzido. Fora dela, só o limite físico da
  // barra o move sem caminhada (barra que encolheu o deixaria fora dela). Alvo
  // que recuou com a barra do mesmo tamanho — o envio de um arquivo que
  // recomeça depois de renovar a URL assinada zera a fração dele — deixa o
  // mascote parado: andar para trás não existe, porque não há arte dele virado
  // para a esquerda, e saltar para trás é justamente o que a regra 3 proíbe.
  // Ele nunca fica encalhado por isso: no fim do lote o alvo é o próprio
  // limite, então a caminhada final sempre acontece. Se a pessoa para o envio
  // com a barra atrás dele, ele vira de frente onde está.
  let e = prender(estado, entrada);
  e = transicao(e, entrada, entrada.agora);

  let voltas = 0;
  while (voltas < TETO_DE_QUADROS) {
    if (e.duracao === null) break;
    const vence = e.desde + e.duracao;
    if (entrada.agora < vence) break;
    e = trocarQuadro(e, entrada, vence);
    e = transicao(e, entrada, vence);
    voltas += 1;
  }
  // relógio que saltou (aba em segundo plano) reancora em vez de rodar tudo
  if (voltas >= TETO_DE_QUADROS) e = { ...e, desde: entrada.agora };
  return e;
}

/**
 * O mascote é só do computador: abaixo de 768 px ele não aparece, e nenhum
 * relógio de animação roda.
 */
export function mascoteVisivel(larguraDaTela: number): boolean {
  return larguraDaTela >= LARGURA_MINIMA_DA_TELA;
}

/**
 * Com `prefers-reduced-motion: reduce` nada anima: durante o envio ele nem é
 * desenhado, e no fim aparece só esta pose, parada na ponta da barra.
 */
export function poseParada(temFalha: boolean): { tira: Tira; quadro: number } {
  const sequencia = sequenciaDoFim(temFalha);
  const ultimo = sequencia[sequencia.length - 1];
  return { tira: ultimo.tira, quadro: ultimo.quadro };
}
