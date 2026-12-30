// O retiro inventado dos testes da tela do cronograma: 2099, e nenhum nome é de um
// cronograma real (conferido no banco local em 26/12/2026). Só os testes importam.

import type { NaFila } from "./ao-mesmo-tempo";
import type { MomentoGravado } from "./corrente";
import { diasDoRetiro } from "./galeria";

type DaFila = NaFila<MomentoGravado>;

export const PRE = "2099-05-02";
export const SEXTA = "2099-05-08";
export const SABADO = "2099-05-09";
export const DOMINGO = "2099-05-10";

export const DIAS = diasDoRetiro({
  data_pre: PRE,
  data_dia1: SEXTA,
  data_dia2: SABADO,
  data_dia3: DOMINGO,
});
export const [DIA_PRE, DIA_SEXTA, DIA_SABADO, DIA_DOMINGO] = DIAS;

// "+00:45" é a hora no dia seguinte do calendário
const naData = (dia: string, hora: string) =>
  hora.startsWith("+")
    ? `${dia.slice(0, 8)}${String(Number(dia.slice(8)) + 1).padStart(2, "0")} ${hora.slice(1)}:00`
    : `${dia} ${hora}:00`;

export const momento = (
  id: number,
  nome: string,
  dia: string,
  inicio: string,
  fim: string,
  musica: string | null = null,
): DaFila => ({
  id,
  nome,
  dia,
  inicio: naData(dia, inicio),
  fim: naData(dia, fim),
  musica,
  ao_mesmo_tempo: 0,
  recebe_fotos: 1,
});

// Quem acontece ao mesmo tempo que alguém da fila do dia.
export const doLado = (
  id: number,
  nome: string,
  dia: string,
  inicio: string,
  fim: string,
  recebe: 0 | 1 = 0,
): MomentoGravado => ({
  ...momento(id, nome, dia, inicio, fim),
  ao_mesmo_tempo: 1,
  recebe_fotos: recebe,
});

export const pebolim = (recebe: 0 | 1 = 0) =>
  doLado(60, "Pebolim", SABADO, "18:50", "19:30", recebe);

// Um horário vago, das 16:05 às 16:30, e a virada da meia-noite no fim.
export const sabado = (): DaFila[] => [
  momento(21, "Alongamento", SABADO, "08:00", "08:30"),
  momento(22, "Gincana", SABADO, "08:30", "09:15"),
  momento(23, "Corrida de sacos", SABADO, "09:15", "09:40"),
  momento(24, "Violão na varanda", SABADO, "09:40", "10:30", "Canção da varanda"),
  momento(25, "Oficina de pipas", SABADO, "10:30", "11:05"),
  momento(26, "Origami", SABADO, "11:05", "11:25"),
  momento(27, "Caça ao tesouro", SABADO, "11:25", "12:25"),
  momento(28, "Piquenique", SABADO, "12:25", "13:40"),
  momento(29, "Horta", SABADO, "13:40", "14:10"),
  momento(30, "Oficina de cartas", SABADO, "14:10", "15:05"),
  momento(31, "Futebol", SABADO, "15:05", "15:45"),
  momento(32, "Cabo de guerra", SABADO, "15:45", "16:05"),
  momento(33, "Pintura em tecido", SABADO, "16:30", "17:20"),
  momento(34, "Bingo", SABADO, "17:20", "17:50"),
  momento(35, "Trilha curta", SABADO, "17:50", "18:35"),
  momento(36, "Karaokê", SABADO, "18:35", "19:15", "Canção do pôr do sol"),
  momento(37, "Fantoches", SABADO, "19:15", "19:50"),
  momento(38, "Peteca", SABADO, "19:50", "20:15"),
  momento(39, "Fogueira", SABADO, "20:15", "21:25"),
  momento(40, "Contação de histórias", SABADO, "21:25", "22:10"),
  momento(41, "Observação de estrelas", SABADO, "22:10", "23:00"),
  momento(42, "Luau", SABADO, "23:00", "+00:00"),
  momento(43, "Chá da madrugada", SABADO, "+00:00", "+00:45"),
];

export const sexta = (): DaFila[] => [
  momento(11, "Jogo dos nomes", SEXTA, "19:00", "19:40"),
  momento(12, "Sopa no pátio", SEXTA, "19:40", "20:30"),
  momento(13, "Boa noite", SEXTA, "20:30", "23:10"),
];

export const domingo = (): DaFila[] => [
  momento(51, "Bom dia", DOMINGO, "08:00", "08:20"),
  momento(52, "Caminhada", DOMINGO, "08:20", "09:10"),
];

export const retiro = (): DaFila[] => [
  momento(1, "Arrumação do salão", PRE, "14:00", "15:30"),
  momento(2, "Ensaio do teatro", PRE, "15:30", "17:00"),
  ...sexta(),
  ...sabado(),
  ...domingo(),
];
