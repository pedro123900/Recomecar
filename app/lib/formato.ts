// Formatação de número e de data para texto de tela. Fica fora de upload.ts e
// de relogio.ts porque os dois precisam dela: sem este módulo, um importaria o
// outro nos dois sentidos.

// separador de milhar do pt-BR, para as contagens de tela ("1.200 fotos")
export const milhar = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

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
