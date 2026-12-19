// Linhas do banco (migration 0001 + 0002). Booleanos são INTEGER 0/1.
export interface Retiro {
  id: number;
  serie: "Recomeçar" | "Renascer";
  numero: number;
  slug: string;
  titulo: string;
  // dias lógicos como datas explícitas (migration 0003): pré opcional +
  // três dias obrigatórios; início/fim para exibição = dia1/dia3
  data_pre: string | null;
  data_dia1: string;
  data_dia2: string;
  data_dia3: string;
  padroeiro_nome: string | null;
  padroeiro_invocacao: string | null;
  link_drive: string | null;
  tema: string | null;
  publicado: number;
}

export interface Foto {
  id: number;
  retiro_id: number;
  arquivo_r2: string;
  tipo: "foto" | "video";
  capturada_em: string | null;
  // sistema temporal único (migration 0005): no máximo UM dos dois é não-nulo
  momento_id: number | null;
  evento_id: number | null;
  // lugar escolhido à mão no upload (migration 0007): manual = 1 trava a foto
  // contra o re-tag, e dia_manual guarda a posição do dia ("pre", "dia-1"...),
  // preenchido em toda foto à mão, com ou sem momento
  manual: 0 | 1;
  dia_manual: "pre" | "dia-1" | "dia-2" | "dia-3" | null;
  largura: number;
  altura: number;
  duracao: number | null;
  aparelho_marca: string | null;
  aparelho_modelo: string | null;
  aparelho_serial: string | null;
}

// Evento de Preparação (migration 0005) — modo dia inteiro do motor.
export interface Evento {
  id: number;
  retiro_id: number;
  nome: string;
  data: string;
  horario: string | null;
}

export interface Momento {
  id: number;
  retiro_id: number;
  nome: string;
  dia: string;
  inicio: string;
  fim: string;
  musica: string | null;
}
