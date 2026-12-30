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
  // a hora como veio do arquivo (migration 0008): NUNCA muda. Todo ajuste de
  // relógio é recalculado a partir dela, nunca somado em cima do anterior;
  // capturada_em é a hora que o site inteiro usa, já corrigida pelo ajuste.
  capturada_em_arquivo: string | null;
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

// Ajuste de relógio de uma câmera numa edição (migration 0008). O ajuste vale
// por edição: o relógio pode ter sido acertado entre um retiro e outro.
export interface AjusteRelogio {
  id: number;
  retiro_id: number;
  aparelho_marca: string;
  aparelho_modelo: string;
  aparelho_serial: string | null;
  // o que se SOMA à hora do arquivo para chegar na corrigida: câmera 12 h
  // adiantada guarda -720
  minutos: number;
  // 'foto': a pessoa disse a hora certa de uma foto; 'camera': a pessoa disse
  // a hora que a câmera mostrava no momento do ajuste
  origem: "foto" | "camera";
  referencia_lida: string;
  referencia_certa: string;
  criado_em: string;
}

export interface Momento {
  id: number;
  retiro_id: number;
  nome: string;
  dia: string;
  inicio: string;
  fim: string;
  musica: string | null;
  // migration 0009: 1 = acontece ao lado da fila do dia, fora das contas da corrente
  ao_mesmo_tempo: 0 | 1;
  // quem está do lado leva as fotos do horário (1) ou só recebe foto à mão (0); quem é
  // da fila é sempre 1
  recebe_fotos: 0 | 1;
}
