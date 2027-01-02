// Formatação de número e de data para texto de tela. Fica fora de upload.ts e
// de relogio.ts porque os dois precisam dela: sem este módulo, um importaria o
// outro nos dois sentidos.

// separador de milhar do pt-BR, para as contagens de tela ("1.200 fotos")
export const milhar = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// "12 fotos e 2 vídeos": o upload, o apagar e a grade pública contam igual
export function contarMidia(fotos: number, videos: number): string {
  const partes: string[] = [];
  if (fotos > 0) partes.push(`${milhar(fotos)} ${fotos === 1 ? "foto" : "fotos"}`);
  if (videos > 0) partes.push(`${milhar(videos)} ${videos === 1 ? "vídeo" : "vídeos"}`);
  return partes.join(" e ");
}

// m:ss abaixo de uma hora e h:mm:ss daí em diante, no cartão do upload e na
// grade pública. Vídeo sem duração conhecida (WebM gravado pelo navegador, por
// exemplo) não mostra duração.
export function formatarDuracaoDeVideo(segundos: number): string | null {
  if (!Number.isFinite(segundos) || segundos <= 0) return null;
  const total = Math.floor(segundos);
  const dois = (n: number) => String(n).padStart(2, "0");
  const horas = Math.floor(total / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  return horas > 0
    ? `${horas}:${dois(minutos)}:${dois(total % 60)}`
    : `${minutos}:${dois(total % 60)}`;
}

// 'YYYY-MM-DD HH:MM:SS' -> '25/09/2099 20:14'
// Fora dessa forma a data sai como veio: passado o ano 9999 ou antes do ano
// zero, a conta de data do JS devolve '+010009-03-31 05:50' e '-000182-02-24
// 00:30', e a troca cega de pedaços embaralharia o dia com o mês. Acontece só
// na recusa de um ajuste absurdo, e lá a data crua é honesta (achado do Gemini,
// 19/12/2026).
const DATA_HORA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/;

export function dataHoraBr(datetime: string): string {
  if (!DATA_HORA.test(datetime)) return datetime;
  const [data, hora] = datetime.split(" ");
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano} ${hora.slice(0, 5)}`;
}

// 'YYYY-MM-DD' -> '25/09/2099'
export const diaMesAno = (data: string) => data.split("-").reverse().join("/");
