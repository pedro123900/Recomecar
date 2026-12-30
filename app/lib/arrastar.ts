// As contas do arraste na lista do cronograma: a mola, os lugares em que o cartão cai, onde
// a lista abre e quanto a página rola na borda. Quem mede a tela e escreve o movimento é
// cronograma-arraste.tsx. Em px e segundos. Sem React.

import type { Turno } from "./turnos";

// Onde uma coisa está e a velocidade dela, num eixo.
export interface Mola {
  x: number;
  v: number;
}

// A mola sem balanço: sai na hora, freia no fim e muda de rumo sem tranco. A conta é a
// exata, então o caminho é o mesmo em qualquer aparelho, com poucos quadros ou com muitos.
export function andarMola({ x, v }: Mola, alvo: number, dt: number, rapidez: number): Mola {
  const falta = x - alvo;
  const impulso = v + rapidez * falta;
  const resta = Math.exp(-rapidez * dt);
  return {
    x: alvo + (falta + impulso * dt) * resta,
    v: (impulso - rapidez * (falta + impulso * dt)) * resta,
  };
}

// Uma linha da lista, medida quando o cartão sai do lugar. O horário vago e a frase dos
// que se cruzam ocupam lugar, e não têm id.
export interface Linha {
  id: number | null;
  y: number;
  altura: number;
}

export interface Coluna {
  turno: Turno;
  x: number;
  y: number;
  largura: number;
  altura: number;
  linhas: Linha[];
}

// Um lugar entre um momento e outro, com a altura em que o meio do cartão ficaria nele.
export interface Lugar {
  coluna: number;
  depoisDe: number | null;
  meio: number;
}

// A lista como estava quando o cartão saiu do lugar. Tudo o que vem depois é conta em cima
// dela: a tela não é medida de novo no meio do arraste.
export interface Mapa {
  colunas: Coluna[];
  // no celular, os turnos ficam um embaixo do outro
  empilhadas: boolean;
  // quem está na mão, e de onde saiu
  id: number;
  coluna: number;
  linha: number;
  altura: number;
  lugares: Lugar[];
}

const temQuem = (l: Linha): l is Linha & { id: number } => l.id !== null;

export function mapear(colunas: Coluna[], id: number): Mapa {
  const coluna = colunas.findIndex((c) => c.linhas.some((l) => l.id === id));
  const linha = colunas[coluna].linhas.findIndex((l) => l.id === id);
  const { altura } = colunas[coluna].linhas[linha];
  const [primeira, segunda] = colunas;
  const empilhadas = segunda !== undefined && segunda.y > primeira.y + primeira.altura / 2;
  const mapa = { colunas, empilhadas, id, coluna, linha, altura };
  return { ...mapa, lugares: lugaresDe(mapa) };
}

// Acima de onde o cartão estava, ele fica no alto de quem vai descer. Abaixo, no pé de quem
// vai subir: o lugar de onde ele saiu já fechou.
function lugaresDe(mapa: Omit<Mapa, "lugares">): Lugar[] {
  const { colunas, empilhadas, coluna: casa, linha, altura } = mapa;
  const lugares: Lugar[] = [];
  let depoisDe: number | null = null;
  colunas.forEach(({ linhas }, coluna) => {
    const fechou = empilhadas && coluna > casa ? altura : 0;
    linhas.forEach((l, i) => {
      if (!temQuem(l)) return;
      const abaixo = coluna === casa && i > linha;
      if (!abaixo) lugares.push({ coluna, depoisDe, meio: l.y + altura / 2 - fechou });
      if (coluna === casa && i === linha) return;
      depoisDe = l.id;
      if (abaixo) lugares.push({ coluna, depoisDe, meio: l.y + l.altura - altura / 2 });
    });
    const ultimo = linhas.filter(temQuem).at(-1);
    if (coluna !== casa && ultimo) {
      const meio = ultimo.y + ultimo.altura + altura / 2 - fechou;
      lugares.push({ coluna, depoisDe, meio });
    }
  });
  return lugares;
}

const oMenor = <T>(lista: T[], medida: (item: T) => number): T =>
  lista.reduce((menor, item) => (medida(item) < medida(menor) ? item : menor));

// Vale o meio do cartão, e não o ponteiro.
export function lugarMaisPerto(
  { colunas, empilhadas, lugares }: Mapa,
  meio: { x: number; y: number },
  atual: Lugar | null,
): Lugar {
  // quanto falta para entrar na coluna
  const fora = ({ x, y, largura, altura }: Coluna) =>
    Math.hypot(
      Math.max(x - meio.x, 0, meio.x - x - largura),
      Math.max(y - meio.y, 0, meio.y - y - altura),
    );
  const coluna = colunas.indexOf(oMenor(colunas, fora));
  // o lugar que já abriu ganha 6px na divisa, para não ficar indo e voltando
  const longe = (l: Lugar) => Math.abs(l.meio - meio.y) - (l === atual ? 6 : 0);
  return oMenor(
    lugares.filter((l) => empilhadas || l.coluna === coluna),
    longe,
  );
}

// Onde a lista abre: antes de qual linha da coluna. null é o lugar de onde o cartão saiu,
// que já está aberto.
export type Vao = { coluna: number; linha: number } | null;

// O turno é o da hora nova, que nem sempre é o da coluna em que o cartão está. Turno que a
// tela ainda não mostra (null também) deixa a lista abrir junto de quem está naquele lugar.
export function ondeAbre(mapa: Mapa, depoisDe: number | null, turno: Turno | null): Vao {
  const { colunas, id } = mapa;
  const ordem = colunas.flatMap((c) => c.linhas).flatMap((l) => l.id ?? []);
  const outros = ordem.filter((x) => x !== id);
  const de = ordem.indexOf(id);
  const para = depoisDe === null ? 0 : outros.indexOf(depoisDe) + 1;

  const doTurno = colunas.findIndex((c) => c.turno === turno);
  const deQuemEsta = colunas.findIndex((c) => c.linhas.some((l) => l.id === ordem[para]));
  const coluna = doTurno < 0 ? deQuemEsta : doTurno;
  const { linhas } = colunas[coluna];
  // subindo, antes do primeiro que vai descer; descendo, depois do último que vai subir
  const desce = linhas.findIndex((l) => temQuem(l) && ordem.indexOf(l.id) >= para);
  const sobe = linhas.filter((l) => temQuem(l) && ordem.indexOf(l.id) <= para).at(-1);
  const linha =
    para > de
      ? sobe === undefined
        ? 0
        : linhas.indexOf(sobe) + 1
      : desce < 0
        ? linhas.length
        : desce;
  const emCasa = coluna === mapa.coluna && (linha === mapa.linha || linha === mapa.linha + 1);
  return emCasa ? null : { coluna, linha };
}

// Quanto cada coisa está fora do lugar, para baixo. O título e o fundo do turno só saem do
// lugar quando um turno fica embaixo do outro.
export interface Andou {
  turno: number;
  linhas: number[];
}

// Cada vão tem um peso, de 0, fechado, a 1, aberto: quando o cartão muda de ideia no meio
// do caminho, um fecha enquanto o outro abre.
export function quantoAnda(mapa: Mapa, vaos: { vao: Vao; peso: number }[]): Andou[] {
  const { colunas, empilhadas, altura } = mapa;
  let turno = 0;
  return colunas.map(({ linhas }, coluna) => {
    // quanto os vãos desta coluna empurram a linha i
    const empurram = (i: number) =>
      vaos.reduce((soma, { vao, peso }) => {
        const onde = vao ?? { coluna: mapa.coluna, linha: mapa.linha + 1 };
        if (coluna !== onde.coluna || i < onde.linha) return soma;
        // o de casa já estava aberto quando a lista foi medida
        return soma + altura * (vao === null ? peso - 1 : peso);
      }, 0);
    const andou = { turno, linhas: linhas.map((_, i) => turno + empurram(i)) };
    if (empilhadas) turno += empurram(linhas.length);
    return andou;
  });
}

// Com o cartão a menos de 64px do alto ou do pé, a página rola sozinha, mais depressa quanto
// mais perto. Em px por segundo, e para cima é negativo.
export function rapidezNaBorda(y: number, visivel: number): number {
  const BORDA = 64;
  const parte = (entrou: number) => Math.min(1, Math.max(0, entrou / BORDA));
  const sobe = parte(BORDA - y);
  const desce = parte(y - (visivel - BORDA));
  return 900 * (desce ** 2 - sobe ** 2);
}

// Quem vai longe pousa mais devagar.
export function rapidezDoPouso(distancia: number): number {
  return 22 - Math.min(8, distancia / 60);
}

// A mão que leva o cartão, nos dois eixos.
export interface Mao {
  x: Mola;
  y: Mola;
  // a hora do último movimento, em milissegundos
  quando: number;
}

export function moverMao(mao: Mao, x: number, y: number, quando: number): Mao {
  // o aparelho pode avisar dois movimentos no mesmo instante
  const dt = Math.max(4, quando - mao.quando) / 1000;
  const andou = (era: Mola, x: number): Mola => ({
    x,
    v: era.v * 0.6 + ((x - era.x) / dt) * 0.4,
  });
  return { x: andou(mao.x, x), y: andou(mao.y, y), quando };
}

// A velocidade com que o cartão sai da mão. Quem parou antes de soltar não joga o cartão.
export function impulso(mao: Mao, quando: number): { x: number; y: number } {
  if (quando - mao.quando >= 60) return { x: 0, y: 0 };
  const ate500 = ({ v }: Mola) => Math.max(-500, Math.min(500, v));
  return { x: ate500(mao.x), y: ate500(mao.y) };
}

// Como a hora de uma linha sai do azul quando a lista desliza. A que mudou clareia devagar,
// e a que só ficou azul enquanto o cartão passava, logo. null é a que não muda de cor.
export function clareia(
  antes: { hora: string; azul: boolean },
  hora: string,
): "devagar" | "logo" | null {
  const igual = antes.hora === hora;
  // com o cartão na mão, a hora em azul já era a nova
  if (antes.azul === igual) return "devagar";
  return antes.azul ? "logo" : null;
}
