import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";
import {
  andarMola,
  clareia,
  impulso,
  type Lugar,
  lugarMaisPerto,
  type Mao,
  type Mapa,
  mapear,
  type Mola,
  moverMao,
  ondeAbre,
  quantoAnda,
  rapidezDoPouso,
  rapidezNaBorda,
  type Vao,
} from "~/lib/arrastar";
import type { Ordem } from "~/lib/corrente";
import type { Evento, Tela } from "~/lib/tela-do-cronograma";
import type { Turno } from "~/lib/turnos";
import { IconeDotsSixVertical } from "./icones";

// O arrastar da lista do cronograma: o cartão segue a mão, com quem começa nele do lado, as
// outras linhas abrem o lugar e, ao soltar, cada uma desliza até onde fica. Quem decide a ordem é
// tela-do-cronograma.ts, e as contas são de arrastar.ts. Aqui se mede a tela e se escreve
// no style de cada linha, quadro a quadro. O React nunca escreve nele: um desenho novo no
// meio do caminho não tira ninguém do lugar.

// Na página, e não na janela, porque ela pode rolar no meio do caminho.
interface Caixa {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

function medir(e: HTMLElement): Caixa {
  const { left, top, width, height } = e.getBoundingClientRect();
  return { x: left + scrollX, y: top + scrollY, largura: width, altura: height };
}

const parada = (x: number): Mola => ({ x, v: 0 });

export const pedeCalma = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const idDa = (linha: HTMLElement): number | null => Number(linha.dataset.momento) || null;

function empurrar(e: HTMLElement, x: number, y: number) {
  const longe = Math.abs(x) + Math.abs(y) > 0.05;
  e.style.transform = longe ? `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)` : "";
  // o fio em cima da primeira linha de uma dupla é da dupla, e anda com ela
  if (e.matches(".dupla > :first-child > :first-child")) {
    e.closest<HTMLElement>(".dupla")!.style.setProperty("--vai", `${y.toFixed(2)}px`);
  }
}

// Quem está do lado e começa neste momento: vai junto na mão.
const presosA = (pagina: HTMLElement, id: number) => [
  ...pagina.querySelectorAll<HTMLElement>(`.turno .bloco[data-preso="${id}"]`),
];

// O que se mexe na lista, com um nome que continua o mesmo quando ela é desenhada de novo.
function pecasDe(pagina: HTMLElement): Map<string, HTMLElement> {
  const pecas = new Map<string, HTMLElement>();
  const juntar = (quais: string, nome: (e: HTMLElement, i: number) => string) =>
    pagina
      .querySelectorAll<HTMLElement>(`.turno ${quais}`)
      .forEach((e, i) => pecas.set(nome(e, i), e));
  juntar("h3", (e) => e.textContent!);
  juntar(".linha[data-momento], .bloco", (e) => e.dataset.momento!);
  juntar(".linha-vaga", (_, i) => `vago ${i}`);
  juntar(".linha-do-problema", (_, i) => `problema ${i}`);
  return pecas;
}

const horaNa = (e: HTMLElement) => ({
  hora: e.querySelector("time")?.textContent ?? "",
  azul: e.dataset.anda !== undefined,
});

// Ao lado de um bloco e com a coluna do turno estreita, a linha tem uma coluna só, com o nome
// embaixo da hora.
function nomeEmbaixo(linha: HTMLElement): boolean {
  const botao = linha.querySelector(".linha-botao");
  return botao !== null && !getComputedStyle(botao).gridTemplateColumns.includes(" ");
}

// Onde tudo aparecia antes de a lista mudar.
export interface Foto {
  // quem troca de lugar, e quem estava do lado e vai junto
  quem: number;
  juntos: string[];
  pecas: Map<string, Caixa & ReturnType<typeof horaNa>>;
  // a velocidade com que o cartão saiu da mão
  solto: { x: number; y: number };
}

// A cópia da linha, ou do bloco, que vai por cima das outras. A da lista fica invisível no
// lugar dela.
interface Cartao {
  e: HTMLElement;
  linha: HTMLElement;
  // onde estava quando virou cartão
  origem: Caixa;
  x: Mola;
  y: Mola;
  largura: Mola;
  altura: Mola;
}

interface Aberto {
  vao: Vao;
  peso: Mola;
}

interface Arraste {
  mapa: Mapa;
  turnos: {
    e: HTMLElement;
    titulo: HTMLElement;
    linhas: HTMLElement[];
    // cada bloco sai do caminho com a linha do momento em que começa
    blocos: { e: HTMLElement; linha: number }[];
  }[];
  // onde a mão estava quando apertou, e quanto a página já tinha rolado
  de: { x: number; y: number };
  rolagem: number;
  mao: Mao;
  // o cartão só sai do lugar depois de 4px, e alcança a mão em seguida
  atraso: { x: Mola; y: Mola };
  lugar: Lugar | null;
  vaos: Aberto[];
  alvo: Aberto;
  // a página rola em px inteiros
  sobra: number;
}

interface Voo {
  pecas: { e: HTMLElement; turno: HTMLElement | null; x: Mola; y: Mola }[];
  pousos: { cartao: Cartao; vai: Caixa; rapidez: number }[];
  // a hora em que os cartões perderam o contorno
  baixou: number | null;
}

interface Fora {
  // com menos de 1024px: o cartão só sobe e desce
  estreita: () => boolean;
  // a altura do que cobre o pé da janela
  barra: () => number;
  turnoDe: (ordem: Ordem) => Turno | null;
  aoLevar: (depoisDe: number | null) => void;
}

function criarMovimento(pagina: HTMLElement, camada: HTMLElement, fora: Fora) {
  // o do momento e, depois, os de quem vai junto
  let cartoes: Cartao[] = [];
  let arraste: Arraste | null = null;
  let voo: Voo | null = null;
  let quadro = 0;
  let hora: number | null = null;

  function girar() {
    hora = null;
    quadro = requestAnimationFrame(andar);
  }

  function andar(agora: number) {
    const dt = hora === null ? 1 / 60 : Math.min(0.05, (agora - hora) / 1000);
    hora = agora;
    if (arraste !== null) levar(arraste, dt);
    else if (voo !== null) pousar(voo, dt, agora);
    if (arraste !== null || voo !== null) quadro = requestAnimationFrame(andar);
  }

  // Tudo no lugar em que o CSS põe, e nada mais se mexe.
  function limpar() {
    cancelAnimationFrame(quadro);
    for (const { e } of cartoes) e.remove();
    cartoes = [];
    arraste = voo = null;
    const mexeu = ".turno, .turno > h3, .linha, .bloco";
    for (const e of pagina.querySelectorAll<HTMLElement>(mexeu)) {
      for (const qual of ["transform", "--desce", "--vai"]) e.style.removeProperty(qual);
      delete e.dataset.fora;
    }
  }

  function copiar(linha: HTMLElement, origem: Caixa): Cartao {
    const e = linha.cloneNode(true) as HTMLElement;
    e.classList.add("na-mao");
    // fora do turno, o CSS não sabe qual era a largura da coluna: a cópia leva a forma da linha
    e.toggleAttribute("data-embaixo", nomeEmbaixo(linha));
    camada.appendChild(e);
    linha.dataset.fora = "";
    const { x, y, largura, altura } = origem;
    const [mx, my, ml, ma] = [x, y, largura, altura].map(parada);
    return { e, linha, origem, x: mx, y: my, largura: ml, altura: ma };
  }

  function desenhar({ e, x, y, largura, altura }: Cartao) {
    const borda = medir(camada);
    empurrar(e, x.x - borda.x, y.x - borda.y);
    e.style.width = `${largura.x.toFixed(2)}px`;
    // o bloco tem a altura das linhas ao lado, e não a do que está escrito nele
    if (e.matches(".bloco")) e.style.height = `${altura.x.toFixed(2)}px`;
  }

  // ---- na mão ----

  function erguer(id: number, de: { x: number; y: number }, mao: Mao) {
    limpar();
    const turnos = [...pagina.querySelectorAll<HTMLElement>(".turno")].map((e) => {
      const linhas = [...e.querySelectorAll<HTMLElement>(".linha:not(.dupla)")];
      const blocos = [...e.querySelectorAll<HTMLElement>(".bloco")].map((bloco) => ({
        e: bloco,
        linha: linhas.findIndex((l) => l.dataset.momento === bloco.dataset.preso),
      }));
      return { e, titulo: e.querySelector("h3")!, linhas, blocos };
    });
    const mapa = mapear(
      turnos.map(({ e, linhas }) => ({
        turno: e.dataset.turno as Turno,
        ...medir(e),
        linhas: linhas.map((linha) => ({ id: idDa(linha), ...medir(linha) })),
      })),
      id,
    );
    const casa: Aberto = { vao: null, peso: parada(1) };
    arraste = {
      mapa,
      turnos,
      de,
      rolagem: scrollY,
      mao,
      atraso: { x: parada(de.x - mao.x.x), y: parada(de.y - mao.y.x) },
      lugar: null,
      vaos: [casa],
      alvo: casa,
      sobra: 0,
    };
    const naMao = [turnos[mapa.coluna].linhas[mapa.linha], ...presosA(pagina, id)];
    cartoes = naMao.map((e) => copiar(e, medir(e)));
    cartoes.forEach(desenhar);
    // o contorno cresce a partir da linha: ela precisa ter sido desenhada antes
    void camada.offsetWidth;
    for (const { e } of cartoes) e.dataset.alto = "";
    girar();
  }

  function levar(a: Arraste, dt: number) {
    a.sobra += rapidezNaBorda(a.mao.y.x, innerHeight - fora.barra()) * dt;
    const px = Math.trunc(a.sobra);
    a.sobra -= px;
    if (px !== 0) scrollBy({ top: px, behavior: "instant" });

    a.atraso.x = andarMola(a.atraso.x, 0, dt, 45);
    a.atraso.y = andarMola(a.atraso.y, 0, dt, 45);
    const dx = fora.estreita() ? 0 : a.mao.x.x - a.de.x + a.atraso.x.x;
    const dy = a.mao.y.x - a.de.y + a.atraso.y.x + scrollY - a.rolagem;
    for (const cartao of cartoes) {
      cartao.x.x = cartao.origem.x + dx;
      cartao.y.x = cartao.origem.y + dy;
      desenhar(cartao);
    }

    mirar(a);
    abrir(a, dt);
  }

  function mirar(a: Arraste) {
    const [{ x, y, origem }] = cartoes;
    const meio = { x: x.x + origem.largura / 2, y: y.x + origem.altura / 2 };
    const lugar = lugarMaisPerto(a.mapa, meio, a.lugar);
    if (lugar === a.lugar) return;
    a.lugar = lugar;
    const { depoisDe } = lugar;
    const vao = ondeAbre(a.mapa, depoisDe, fora.turnoDe({ id: a.mapa.id, depoisDe }));
    const mesmo = (v: Vao) => v?.coluna === vao?.coluna && v?.linha === vao?.linha;
    const jaAberto = a.vaos.find((v) => mesmo(v.vao));
    a.alvo = jaAberto ?? { vao, peso: parada(0) };
    if (!jaAberto) a.vaos.push(a.alvo);
    fora.aoLevar(depoisDe);
  }

  function abrir(a: Arraste, dt: number) {
    const calma = pedeCalma();
    for (const v of a.vaos) {
      const peso = v === a.alvo ? 1 : 0;
      v.peso = calma ? parada(peso) : andarMola(v.peso, peso, dt, 24);
    }
    const vaos = a.vaos.map(({ vao, peso }) => ({ vao, peso: peso.x }));
    // quem está na mão não sai do lugar na lista
    const sair = (e: HTMLElement, quanto: number) => {
      if (!cartoes.some((c) => c.linha === e)) empurrar(e, 0, quanto);
    };
    quantoAnda(a.mapa, vaos).forEach(({ turno, linhas: andaram }, i) => {
      const { e, titulo, linhas, blocos } = a.turnos[i];
      if (a.mapa.empilhadas) {
        empurrar(titulo, 0, turno);
        e.style.setProperty("--desce", `${turno.toFixed(2)}px`);
      }
      linhas.forEach((linha, j) => sair(linha, andaram[j]));
      for (const bloco of blocos) sair(bloco.e, andaram[bloco.linha]);
    });
  }

  // ---- até o lugar ----

  function fotografar(quem: number): Foto {
    const pecas: Foto["pecas"] = new Map();
    for (const [nome, e] of pecasDe(pagina)) {
      pecas.set(nome, { ...medir(e), ...horaNa(e) });
      const cartao = cartoes.find((c) => c.linha === e);
      if (cartao === undefined) continue;
      // a que está invisível aparece onde está a cópia
      const { x, y, largura, altura } = cartao;
      const onde = { x: x.x, y: y.x, largura: largura.x, altura: altura.x };
      pecas.set(nome, { ...onde, ...horaNa(e) });
    }
    const juntos = presosA(pagina, quem).map((e) => e.dataset.momento!);
    const solto = arraste ? impulso(arraste.mao, performance.now()) : { x: 0, y: 0 };
    if (fora.estreita()) solto.x = 0;
    // daqui até o desenho novo, nada anda
    cancelAnimationFrame(quadro);
    return { quem, juntos, pecas, solto };
  }

  // A lista já mudou: cada peça aparece onde estava e anda até onde fica. Quem trocou de
  // lugar vai por cima, como cartão, com quem estava do lado ou ficou.
  function deslizar({ quem, juntos, pecas: antes, solto }: Foto) {
    limpar();
    if (pedeCalma()) return;
    const ficaram = presosA(pagina, quem).map((e) => e.dataset.momento!);
    const porCima = [String(quem), ...juntos, ...ficaram];
    const mudancas = [...pecasDe(pagina)].flatMap(([nome, e]) => {
      const era = antes.get(nome);
      return era ? [{ nome, e, era, fica: medir(e) }] : [];
    });
    voo = { pecas: [], pousos: [], baixou: null };
    for (const { nome, e, era, fica } of mudancas) {
      const cor = clareia(era, horaNa(e).hora);
      if (cor !== null) clarear(e, cor);
      const x = parada(era.x - fica.x);
      const y = parada(era.y - fica.y);
      if (porCima.includes(nome)) {
        const cartao = copiar(e, era);
        cartao.e.dataset.alto = "";
        if (cor === "devagar") cartao.e.dataset.anda = "";
        cartao.x.v = solto.x;
        cartao.y.v = solto.y;
        cartoes.push(cartao);
        const rapidez = rapidezDoPouso(Math.hypot(x.x, y.x));
        voo.pousos.push({ cartao, vai: fica, rapidez });
      } else if (Math.abs(x.x) + Math.abs(y.x) > 0.5) {
        // com um turno embaixo do outro, o fundo vai junto do título
        const turno = e.matches("h3") && fora.estreita() ? e.parentElement : null;
        voo.pecas.push({ e, turno, x, y });
      }
    }
    pousar(voo, 0, null);
    girar();
  }

  function pousar(v: Voo, dt: number, agora: number | null) {
    let falta = 0;
    const chegar = (mola: Mola, alvo: number, rapidez: number): Mola => {
      const andou = andarMola(mola, alvo, dt, rapidez);
      falta = Math.max(falta, Math.abs(andou.x - alvo));
      return andou;
    };
    for (const peca of v.pecas) {
      peca.x = chegar(peca.x, 0, 22);
      peca.y = chegar(peca.y, 0, 22);
      empurrar(peca.e, peca.x.x, peca.y.x);
      peca.turno?.style.setProperty("--desce", `${peca.y.x.toFixed(2)}px`);
    }
    for (const { cartao, vai, rapidez } of v.pousos) {
      for (const lado of ["x", "y", "largura", "altura"] as const) {
        cartao[lado] = chegar(cartao[lado], vai[lado], rapidez);
      }
      desenhar(cartao);
    }
    if (agora === null) return;
    if (falta < 5 && v.baixou === null) {
      v.baixou = agora;
      for (const { e } of cartoes) delete e.dataset.alto;
    }
    if (falta < 0.3 && v.baixou !== null && agora - v.baixou > 180) limpar();
  }

  return {
    erguer,
    fotografar,
    deslizar,
    limpar,
    mover(mao: Mao) {
      if (arraste !== null) arraste.mao = mao;
    },
    // o cartão alcança a mão antes de sair dela
    alcancar() {
      if (arraste === null) return;
      arraste.atraso = { x: parada(0), y: parada(0) };
      levar(arraste, 0);
    },
    // O React desenhou de novo. A cópia mostra as horas que a linha passou a mostrar.
    conferir() {
      if (cartoes.some(({ linha }) => !linha.isConnected)) return limpar();
      if (arraste === null) return;
      for (const { e, linha } of cartoes) {
        const agora = linha.querySelectorAll("time, .bloco-pe");
        e.querySelectorAll("time, .bloco-pe").forEach((era, i) => {
          era.textContent = agora[i].textContent;
        });
        e.toggleAttribute("data-anda", horaNa(linha).azul);
      }
    },
  };
}

// A hora sai do azul devagar. O atributo sai no fim, senão ela não ficaria azul de uma vez
// só na próxima. Quem avisa do fim é a hora, e não a linha: com o site demorando, a alça
// também se anima, e o aviso dela sobe até a linha antes de o azul começar a sair.
function clarear(linha: HTMLElement, como: "devagar" | "logo") {
  delete linha.dataset.clareia;
  void linha.offsetWidth;
  linha.dataset.clareia = como;
  linha
    .querySelector("time")!
    .addEventListener("animationend", () => delete linha.dataset.clareia, { once: true });
}

interface Gesto {
  id: number;
  ponteiro: number;
  de: { x: number; y: number };
  mao: Mao;
  comecou: boolean;
}

export function useArraste({
  pagina,
  naMao,
  lerTela,
  passar,
  ...fora
}: {
  pagina: RefObject<HTMLElement | null>;
  // se a lista já foi desenhada com o cartão na mão
  naMao: boolean;
  // a tela depois do último gesto, que pode ainda não ter sido desenhada
  lerTela: () => Tela;
  passar: (evento: Evento) => void;
} & Omit<Fora, "aoLevar">) {
  const camada = useRef<HTMLDivElement>(null);
  const movimento = useRef<ReturnType<typeof criarMovimento>>(null);
  const gesto = useRef<Gesto>(null);
  const foiArraste = useRef(false);

  const estreita = useEffectEvent(fora.estreita);
  const barra = useEffectEvent(fora.barra);
  const turnoDe = useEffectEvent(fora.turnoDe);
  const aoLevar = useEffectEvent((depoisDe: number | null) => {
    if (lerTela().levando?.depoisDe !== depoisDe) passar({ tipo: "levou", depoisDe });
  });

  const aoMover = useEffectEvent((e: PointerEvent) => {
    const g = gesto.current;
    if (g === null || e.pointerId !== g.ponteiro) return;
    // soltou fora da janela, e o navegador não avisou: nada fica preso à mão
    if (e.buttons === 0) return aoLargar(e, { tipo: "saiu" });
    g.mao = moverMao(g.mao, e.clientX, e.clientY, performance.now());
    if (g.comecou) return movimento.current!.mover(g.mao);
    if (Math.hypot(e.clientX - g.de.x, e.clientY - g.de.y) < 4) return;
    g.comecou = foiArraste.current = true;
    // com mudança sem salvar, ou à espera do site, a alça não pega
    passar({ tipo: "pegou", id: g.id });
  });

  const aoLargar = useEffectEvent((e: PointerEvent, evento: Evento) => {
    if (e.pointerId !== gesto.current?.ponteiro) return;
    gesto.current = null;
    // pode ter saído da mão antes, com Esc
    if (lerTela().levando === null) return;
    movimento.current!.alcancar();
    passar(evento);
  });

  useEffect(() => {
    const m = criarMovimento(pagina.current!, camada.current!, {
      estreita: () => estreita(),
      barra: () => barra(),
      turnoDe: (ordem) => turnoDe(ordem),
      aoLevar: (depoisDe) => aoLevar(depoisDe),
    });
    movimento.current = m;
    const mover = (e: PointerEvent) => aoMover(e);
    const soltar = (e: PointerEvent) => aoLargar(e, { tipo: "soltou" });
    const perder = (e: PointerEvent) => aoLargar(e, { tipo: "saiu" });
    addEventListener("pointermove", mover);
    addEventListener("pointerup", soltar);
    addEventListener("pointercancel", perder);
    return () => {
      removeEventListener("pointermove", mover);
      removeEventListener("pointerup", soltar);
      removeEventListener("pointercancel", perder);
      m.limpar();
    };
  }, []);

  // O cartão só sobe depois do desenho, porque a lista vai ser medida: o momento novo que
  // estava aberto já saiu dela.
  useLayoutEffect(() => {
    const g = gesto.current;
    if (naMao && g !== null) movimento.current!.erguer(g.id, g.de, g.mao);
  }, [naMao]);

  return {
    camada,
    movimento,
    gestos: {
      aoPegar(e: React.PointerEvent<HTMLElement>, id: number) {
        // um dedo por vez, e só o botão da esquerda
        const outro = gesto.current !== null && gesto.current.ponteiro !== e.pointerId;
        if (e.button !== 0 || outro) return;
        foiArraste.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
        const de = { x: e.clientX, y: e.clientY };
        const mao = { x: parada(de.x), y: parada(de.y), quando: performance.now() };
        gesto.current = { id, ponteiro: e.pointerId, de, mao, comecou: false };
      },
      // Sem arrastar, a alça abre o momento, como a linha. O clique que vem no fim de um
      // arraste não conta, e o do teclado conta sempre.
      aoClicar(e: React.MouseEvent, id: number) {
        if (foiArraste.current && e.detail !== 0) return;
        passar({ tipo: "clicou", destino: { tipo: "momento", id } });
      },
      aoTeclar(e: React.KeyboardEvent, id: number) {
        const para = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : null;
        if (para === null || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        passar({ tipo: "moveu", id, para });
      },
    },
  };
}

export type GestosDaAlca = ReturnType<typeof useArraste>["gestos"];

export function Alca({
  id,
  nome,
  gestos,
}: {
  id: number;
  nome: string;
  gestos: GestosDaAlca;
}) {
  return (
    <button
      type="button"
      aria-label={`Mover ${nome}`}
      onPointerDown={(e) => gestos.aoPegar(e, id)}
      // o mouse não deixa o foco aqui: a seta, que rola a página, mudaria a ordem
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => gestos.aoClicar(e, id)}
      onKeyDown={(e) => gestos.aoTeclar(e, id)}
      className="alca"
    >
      <IconeDotsSixVertical tamanho={18} />
    </button>
  );
}
