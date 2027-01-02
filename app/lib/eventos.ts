// Regras puras do CRUD de eventos de Preparação (CLAUDE.md, "Modelo de
// organização do acervo", item 2). Camadas: o schema pega duplicata exata e
// dois sem-horário na mesma data; o caso misto e a mensagem amigável vivem
// aqui, chamadas pela action do admin.

import type { Valores } from "./campos";
import { contarMidia, diaMesAno } from "./formato";
import { mudou, type Pergunta } from "./outra-pessoa";
import type { Evento } from "./tipos";

// <input type="time"> entrega 'HH:MM'; o canônico do banco é 'HH:MM:SS'.
export function normalizarHorario(bruto: string): string | null {
  const limpo = bruto.trim();
  if (limpo === "") return null;
  return /^\d\d:\d\d$/.test(limpo) ? `${limpo}:00` : limpo;
}

// Bloqueio (não aviso): com 2+ eventos na mesma data o desempate encadeado
// exige horários preenchidos e distintos. `existentesNaData` são os OUTROS
// eventos do retiro naquela data (na edição, excluir o próprio).
export function validarHorarioNaData(
  horario: string | null,
  existentesNaData: { horario: string | null }[],
): string | null {
  if (existentesNaData.length === 0) return null;
  if (horario === null || existentesNaData.some((e) => e.horario === null)) {
    return "Com mais de um evento na mesma data, todos precisam de horário.";
  }
  if (existentesNaData.some((e) => e.horario === horario)) {
    return "Já existe evento nesta data com este horário.";
  }
  return null;
}

// Aviso (não bloqueio), padrão do construtor de cronograma: evento em data
// que é dia lógico do retiro — o momento vence, o evento só recebe o que
// sobrar fora das janelas.
export function eventosEmDiasLogicos<T extends { data: string }>(
  eventos: T[],
  dias: string[],
): T[] {
  return eventos.filter((e) => dias.includes(e.data));
}

export type CampoDoEvento = "nome" | "data" | "horario";
type Gravado = Pick<Evento, CampoDoEvento>;

// Como a tela mostra: a hora sem os segundos.
export const camposDoEvento = ({ nome, data, horario }: Gravado): Valores<CampoDoEvento> => ({
  nome,
  data,
  horario: horario?.slice(0, 5) ?? "",
});

export function lerCamposDoEvento(form: FormData, prefixo = ""): Valores<CampoDoEvento> {
  const texto = (campo: CampoDoEvento) => String(form.get(prefixo + campo) ?? "").trim();
  return { nome: texto("nome"), data: texto("data"), horario: texto("horario") };
}

export const oQueMudouNoEvento = (
  campos: CampoDoEvento[],
  agora: Valores<CampoDoEvento>,
): string[] =>
  campos.map((c) =>
    c === "nome"
      ? mudou("o nome", agora.nome)
      : c === "data"
        ? mudou("a data", diaMesAno(agora.data))
        : mudou("o horário", agora.horario),
  );

// Excluir um evento não apaga foto.
export const perguntaDoEvento = ({
  nome,
  data,
  total,
}: Pick<Gravado, "nome" | "data"> & { total: number }): Pergunta => ({
  titulo: `Excluir ${nome}, de ${diaMesAno(data)}?`,
  linha: `${total === 0 ? "O evento está vazio." : `O evento tem ${contarMidia(total, 0)}, que ${total === 1 ? "continua" : "continuam"} no site.`} Não dá para desfazer.`,
  pode: true,
});

// O que a pergunta mostrou: o servidor só exclui se ainda for isso. A conta das fotos fica fora: num
// envio para esta data ela mudaria a cada foto, e a confirmação nunca passaria.
export const marcaDoEvento = ({ nome, data }: Pick<Gravado, "nome" | "data">): string =>
  JSON.stringify([nome, data]);
