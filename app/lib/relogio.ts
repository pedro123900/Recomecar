// Ajuste de relógio por aparelho (tela /admin/retiros/:edicao/relogio).
// Câmera com a hora errada coloca a foto no momento errado: no teste com fotos
// reais de dezembro de 2026, 9 das 38 fotos caíram fora do momento certo por
// isso. Quem conhece uma foto diz a hora certa dela, e a câmera inteira se
// corrige.
//
// Tudo aqui é função pura: a rota só lê, chama e grava. A hora de referência é
// SEMPRE capturada_em_arquivo, a que veio do arquivo e nunca muda (migration
// 0008), para refazer e tirar o ajuste sem somar em cima do anterior.
//
// Hora de parede, sem fuso, como o resto do site: o fuso gravado no EXIF é
// ignorado de propósito, e o cronograma é cadastrado em hora de Brasília
// (CLAUDE.md, "Motor de tags").

import { minutosEntre, somarMinutos } from "./cronograma";
import { atribuirTemporal, type EventoDia, type JanelaMomento } from "./motor";
import { dataHoraBr, milhar } from "./formato";

// Data de captura com ano anterior a 1970 vira "sem data" na leitura do EXIF
// (PR #9), e o ano tem quatro casas no formato do schema: ajuste que levaria
// alguma foto para fora dessa faixa é recusado antes de gravar. O CHECK de
// formato do schema não cobre isso: medido em 19/12/2026, strftime aceita
// 1969-12-31 sem reclamar.
export const ANO_MINIMO = 1970;
export const ANO_MAXIMO = 9999;

// Brasília não tem horário de verão desde 2019, então o corte é constante. Fica
// fixo no código, como os cortes dos turnos do dia: não varia entre edições.
const FUSO_BRASILIA_MINUTOS = -180;

// A pessoa só conhece o minuto: a tela mostra 'HH:MM' e o campo de hora não tem
// segundos. Então a diferença é em minutos cheios, contra o minuto da foto, e
// os segundos que a câmera gravou ficam como estão (decisão do Pedro em
// 19/12/2026). Uma câmera 12 h adiantada anda exatamente 12 h, e a ordem das
// fotos dentro do minuto continua sendo a que a câmera registrou.
// Os dois lados perdem os segundos, não só o lido: no ajuste pela hora que a
// câmera mostra agora, a hora certa é a de agora, do relógio do servidor, e os
// segundos dela arredondariam o minuto para cima (achado do Codex, 19/12/2026).
export function diferencaEmMinutos(lidaEm: string, certaEm: string): number {
  return minutosEntre(`${lidaEm.slice(0, 16)}:00`, `${certaEm.slice(0, 16)}:00`);
}

// O campo da tela é `type="date"` e manda 'YYYY-MM-DD', mas o endereço é
// editável à mão e o loader lê dele. Conferir só a forma não basta: '2099-99-99'
// vira NaN na conta e derruba a tela com RangeError, e '2099-02-30' rolaria em
// silêncio para 2 de março, gravando data que ninguém digitou (achado do
// Gemini, 19/12/2026).
export function dataDoCalendario(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const d = new Date(`${data}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === data;
}

// Hora de parede inteira que existe mesmo: forma, data no calendário e hora
// válida. A referência que a confirmação devolve passa por aqui pela mesma razão
// da data digitada, e não por um regex de forma: '2099-99-99 99:99:99' casaria
// com a forma e viraria NaN na conta, e '2099-02-30 12:00:00' rolaria em
// silêncio para 2 de março (achado do Gemini, 19/12/2026).
export function dataHoraDoCalendario(valor: string): boolean {
  if (valor.length !== 19 || valor[10] !== " ") return false;
  return (
    dataDoCalendario(valor.slice(0, 10)) &&
    /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(valor.slice(11))
  );
}

// A hora que vai para capturada_em. `minutos` é o que se soma à hora do
// arquivo: câmera 12 h adiantada tem minutos = -720.
export function horaCorrigida(
  lidaEm: string | null,
  minutos: number,
): string | null {
  if (lidaEm === null) return null;
  if (minutos === 0) return lidaEm;
  return somarMinutos(lidaEm, minutos);
}

// O ano sai até o primeiro hífen, e não de slice(0, 4): um ano de cinco casas
// já saiu do formato do schema, e cortar em quatro leria 10000 como 1000.
export function anoDe(datetime: string): number {
  return Number(datetime.split("-")[0]);
}

// Pelo ano em texto, e não por timestamp: o formato do schema é
// 'YYYY-MM-DD HH:MM:SS'.
export function foraDoLimite(datetime: string): boolean {
  const ano = anoDe(datetime);
  return (
    !Number.isInteger(ano) ||
    ano < ANO_MINIMO ||
    ano > ANO_MAXIMO ||
    datetime.length !== 19
  );
}

// A hora de parede de Brasília no instante dado, no formato do banco. É o lado
// "agora" do segundo jeito de ajustar, em que a pessoa digita o que a câmera
// mostra e o site compara com a hora de agora.
export function agoraEmBrasilia(agora: Date): string {
  return new Date(agora.getTime() + FUSO_BRASILIA_MINUTOS * 60000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

// Uma câmera é marca + modelo + número de série, quando existir. Limite
// conhecido e aceito: nenhuma câmera Sony da amostra de dezembro de 2026 grava
// número de série que o exifr leia, então duas ZV-E10 de pessoas diferentes
// contam como uma câmera só. Separá-las fica fora desta tarefa.

// Uma linha do GROUP BY da lista de câmeras (CONSULTA_CAMERAS). MIN e MAX saem
// de capturada_em, que é a hora já corrigida: é o intervalo que o acervo mostra.
export interface GrupoDeCamera {
  aparelho_marca: string;
  aparelho_modelo: string;
  aparelho_serial: string | null;
  n: number;
  primeira: string | null;
  ultima: string | null;
}

// Uma linha de ajustes_relogio, já filtrada pela edição.
export interface AjusteDoBanco {
  aparelho_marca: string;
  aparelho_modelo: string;
  aparelho_serial: string | null;
  minutos: number;
  origem: "foto" | "camera";
  referencia_lida: string;
  referencia_certa: string;
  criado_em: string;
}

export interface Camera {
  marca: string;
  modelo: string;
  serial: string | null;
  chave: string;
  fotos: number;
  primeira: string | null;
  ultima: string | null;
  ajuste: AjusteDoBanco | null;
}

// A mesma normalização do índice único da migration 0008
// (IFNULL(aparelho_serial, '')): número de série ausente e vazio são a mesma
// câmera. O upload já transforma texto vazio em nulo antes de gravar, então
// vazio não chega ao banco; a normalização existe para a chave da tela e o
// índice dizerem a mesma coisa.
export function chaveDaCamera(
  marca: string,
  modelo: string,
  serial: string | null,
): string {
  return JSON.stringify([marca, modelo, serial ?? ""]);
}

// Fotos da edição agrupadas por câmera. Foto sem hora no arquivo e vídeo ficam
// de fora: o ajuste anda com a hora lida, e esses arquivos não têm nenhuma
// (o lugar deles se escolhe no upload).
export const CONSULTA_CAMERAS = `SELECT aparelho_marca, aparelho_modelo, aparelho_serial,
         COUNT(*) AS n, MIN(capturada_em) AS primeira, MAX(capturada_em) AS ultima
    FROM fotos
   WHERE retiro_id = ?
     AND tipo = 'foto'
     AND capturada_em_arquivo IS NOT NULL
     AND aparelho_marca IS NOT NULL
     AND aparelho_modelo IS NOT NULL
   GROUP BY aparelho_marca, aparelho_modelo, aparelho_serial`;

// Até onde o ajuste alcança: fotos desta edição, desta câmera e com hora no
// arquivo. O fragmento sai daqui, e não da rota, para ser conferido em teste
// (como condicoesGrade faz em galeria.ts).
//
// O número de série é comparado com IS, e não com =: no SQLite, `coluna = NULL`
// não casa com linha nenhuma, então a câmera sem número de série nunca seria
// achada. É a mesma razão do IFNULL no índice único da migration 0008.
//
// tipo = 'foto' é a regra escrita, não uma coincidência: vídeo entra sempre sem
// data, e se um dia entrar com data, ele continua fora de toda câmera.
// `apelido` prefixa as colunas quando a consulta tem JOIN: retiro_id existe
// também em momentos e eventos, e sem prefixo o SQL fica ambíguo.
export function alcanceDoAjuste(
  retiroId: number,
  camera: { marca: string; modelo: string; serial: string | null },
  apelido = "",
): { sql: string; binds: (string | number | null)[] } {
  const c = apelido === "" ? "" : `${apelido}.`;
  return {
    sql: `${c}retiro_id = ?
     AND ${c}tipo = 'foto'
     AND ${c}capturada_em_arquivo IS NOT NULL
     AND ${c}aparelho_marca IS ?
     AND ${c}aparelho_modelo IS ?
     AND ${c}aparelho_serial IS ?`,
    binds: [retiroId, camera.marca, camera.modelo, camera.serial],
  };
}

// As três gravações do ajuste, como fragmentos, pelo mesmo motivo do alcance:
// a rota só monta e roda, e o SQL fica num lugar onde o teste alcança.

// O piso da data de captura, para o CASE do UPDATE. O strftime só devolve nulo
// acima de 9999: abaixo de 1970 ele entrega uma data que o CHECK da coluna
// aceita e que mentiria no site inteiro, então o piso é comparado à mão. A
// comparação é de texto, e funciona porque toda data de quatro casas ordena
// junto (medido em 19/12/2026).
const PISO_CAPTURA = `${ANO_MINIMO}-01-01 00:00:00`;

// A hora nova de todas as fotos da câmera, calculada em SQL a partir da hora do
// arquivo. Um UPDATE por câmera, nunca um por foto: o plano gratuito do D1
// conta consulta.
export function atualizarHoras(
  retiroId: number,
  camera: { marca: string; modelo: string; serial: string | null },
  minutos: number,
): { sql: string; binds: (string | number | null)[] } {
  const alcance = alcanceDoAjuste(retiroId, camera);
  return {
    sql: `UPDATE fotos
             SET capturada_em = CASE
                   WHEN strftime('%Y-%m-%d %H:%M:%S', capturada_em_arquivo, ?)
                          >= '${PISO_CAPTURA}'
                   THEN strftime('%Y-%m-%d %H:%M:%S', capturada_em_arquivo, ?)
                   ELSE NULL END
           WHERE ${alcance.sql}`,
    binds: [`${minutos} minutes`, `${minutos} minutes`, ...alcance.binds],
  };
}

// Um ajuste por câmera por edição: o conflito é resolvido pelo índice único da
// 0008, que usa IFNULL no número de série porque no SQLite NULL não conflita
// com NULL.
export function gravarAjuste(
  retiroId: number,
  camera: { marca: string; modelo: string; serial: string | null },
  dados: {
    minutos: number;
    origem: "foto" | "camera";
    referenciaLida: string;
    referenciaCerta: string;
    criadoEm: string;
  },
): { sql: string; binds: (string | number | null)[] } {
  return {
    sql: `INSERT INTO ajustes_relogio (retiro_id, aparelho_marca,
            aparelho_modelo, aparelho_serial, minutos, origem,
            referencia_lida, referencia_certa, criado_em)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (retiro_id, aparelho_marca, aparelho_modelo,
            IFNULL(aparelho_serial, ''))
          DO UPDATE SET minutos = excluded.minutos, origem = excluded.origem,
            referencia_lida = excluded.referencia_lida,
            referencia_certa = excluded.referencia_certa,
            criado_em = excluded.criado_em`,
    binds: [
      retiroId,
      camera.marca,
      camera.modelo,
      camera.serial,
      dados.minutos,
      dados.origem,
      dados.referenciaLida,
      dados.referenciaCerta,
      dados.criadoEm,
    ],
  };
}

// Tirar o ajuste. IS de novo, pelo mesmo motivo do alcance.
export function apagarAjusteSql(
  retiroId: number,
  camera: { marca: string; modelo: string; serial: string | null },
): { sql: string; binds: (string | number | null)[] } {
  return {
    sql: `DELETE FROM ajustes_relogio
           WHERE retiro_id = ? AND aparelho_marca IS ? AND aparelho_modelo IS ?
             AND aparelho_serial IS ?`,
    binds: [retiroId, camera.marca, camera.modelo, camera.serial],
  };
}

// A lista da tela: as câmeras que têm foto e também as que só têm ajuste
// guardado. A câmera fica na tela enquanto houver ajuste ou foto, porque o
// ajuste continua valendo para a próxima foto dela que subir.
export function montarCameras(
  grupos: GrupoDeCamera[],
  ajustes: AjusteDoBanco[],
): Camera[] {
  const porChave = new Map<string, Camera>();
  for (const g of grupos) {
    const chave = chaveDaCamera(
      g.aparelho_marca,
      g.aparelho_modelo,
      g.aparelho_serial,
    );
    porChave.set(chave, {
      marca: g.aparelho_marca,
      modelo: g.aparelho_modelo,
      serial: g.aparelho_serial,
      chave,
      fotos: g.n,
      primeira: g.primeira,
      ultima: g.ultima,
      ajuste: null,
    });
  }
  for (const a of ajustes) {
    const chave = chaveDaCamera(
      a.aparelho_marca,
      a.aparelho_modelo,
      a.aparelho_serial,
    );
    const camera = porChave.get(chave);
    if (camera) {
      camera.ajuste = a;
    } else {
      porChave.set(chave, {
        marca: a.aparelho_marca,
        modelo: a.aparelho_modelo,
        serial: a.aparelho_serial,
        chave,
        fotos: 0,
        primeira: null,
        ultima: null,
        ajuste: a,
      });
    }
  }
  // ordem estável, não a que o banco devolveu: a lista não pode trocar de
  // ordem entre um carregamento e outro
  return [...porChave.values()].sort((a, b) =>
    a.marca !== b.marca
      ? a.marca.localeCompare(b.marca, "pt-BR")
      : a.modelo !== b.modelo
        ? a.modelo.localeCompare(b.modelo, "pt-BR")
        : (a.serial ?? "").localeCompare(b.serial ?? "", "pt-BR"),
  );
}

// O ajuste que vale para uma foto que está subindo. Sem marca ou sem modelo não
// há câmera, então não há ajuste.
export function ajusteDaFoto(
  ajustes: AjusteDoBanco[],
  marca: string | null,
  modelo: string | null,
  serial: string | null,
): number | null {
  if (marca === null || modelo === null) return null;
  const chave = chaveDaCamera(marca, modelo, serial);
  const achado = ajustes.find(
    (a) =>
      chaveDaCamera(a.aparelho_marca, a.aparelho_modelo, a.aparelho_serial) ===
      chave,
  );
  return achado ? achado.minutos : null;
}

// A prévia do ajuste: o que a pessoa vê antes de confirmar, e o que o servidor
// recalcula na hora de gravar. As duas pontas chamam esta função, e o motor
// continua único: quem decide o lugar é atribuirTemporal, nunca uma conta daqui.

export interface FotoDoAjuste {
  id: number;
  // a hora que o site usa hoje. Nula com hora no arquivo preenchida é a foto que
  // entrou pelo modo manual com a hora corrigida fora do limite da data de
  // captura: ela anda com o ajuste, mas não decide a recusa dele.
  capturada_em: string | null;
  capturada_em_arquivo: string | null;
  momento_id: number | null;
  evento_id: number | null;
  manual: number;
}

// Para onde as fotos vão: cada destino com quantas fotos caem nele. A prévia
// devolve todos, ordenados; o teto de nomes por frase é do texto, não daqui.
export interface DestinoMomento {
  momentoId: number;
  fotos: number;
}

export interface DestinoEvento {
  eventoId: number;
  fotos: number;
}

export type PreviaAjuste =
  | { ok: false; motivo: "sem-foto" }
  | { ok: false; motivo: "diferenca-zero"; temAjuste: boolean }
  | {
      ok: false;
      motivo: "fora-do-limite";
      minutos: number;
      lidaEm: string;
      cairiaEm: string;
    }
  | {
      ok: true;
      // o que vai para o banco: a diferença da câmera contra a hora do arquivo
      novoAjuste: number;
      // o que a pessoa vê: quanto cada foto anda a partir de onde está AGORA,
      // que é o ajuste novo menos o que a câmera já tinha. Com a câmera ainda
      // sem ajuste, os dois números são o mesmo.
      minutos: number;
      // quantas fotos andam: as que têm hora no arquivo, as à mão inclusive
      fotos: number;
      de: string;
      ate: string;
      // cada foto que muda de lugar cai em exatamente uma destas quatro. As
      // três que têm destino vêm agrupadas por ele, da maior contagem para a
      // menor, com empate desfeito pelo início do momento (pela data e pelo
      // horário, no evento) e depois pelo id: a ordem é a mesma na prévia e na
      // gravação, então a frase não muda entre uma e outra.
      trocaDeMomento: DestinoMomento[];
      entraEmMomento: DestinoMomento[];
      vaiParaGeral: number;
      entraNaPreparacao: DestinoEvento[];
      // foto à mão não muda de lugar: o re-tag não toca nela
      aMao: number;
      // as que estavam sem data no site pelo limite: quantas ganham data de
      // volta com este ajuste e quantas seguem sem ela
      voltamATerData: number;
      seguemSemData: number;
    };

// Onde a foto está, e onde ela fica: momento, evento da Preparação ou Geral.
function sistema(momentoId: number | null, eventoId: number | null) {
  if (momentoId !== null) return "momento";
  if (eventoId !== null) return "evento";
  return "geral";
}

// `novoAjuste` é a diferença da câmera contra a hora do arquivo, que é o que
// fica guardado; `ajusteAtual` é o que a câmera já tem (zero quando não tem
// nenhum). Tirar o ajuste é novoAjuste = 0.
export function previaDoAjuste(
  fotos: FotoDoAjuste[],
  novoAjuste: number,
  ajusteAtual: number,
  momentos: JanelaMomento[],
  eventos: EventoDia[],
): PreviaAjuste {
  // Nada se move quando o ajuste novo é o que a câmera já tinha: é a pessoa
  // digitando a hora que a foto já mostra.
  const movimento = novoAjuste - ajusteAtual;
  if (movimento === 0) {
    return { ok: false, motivo: "diferenca-zero", temAjuste: ajusteAtual !== 0 };
  }

  // Foto sem hora no arquivo não anda: o ajuste é uma diferença sobre a hora
  // lida, e ela não tem nenhuma. O lugar dessas se escolhe no upload.
  const comHora = fotos.filter(
    (f): f is FotoDoAjuste & { capturada_em_arquivo: string } =>
      f.capturada_em_arquivo !== null,
  );
  if (comHora.length === 0) return { ok: false, motivo: "sem-foto" };

  // A hora nova sai SEMPRE da hora do arquivo, nunca da corrigida de agora: é
  // isso que deixa refazer o ajuste sem somar em cima do anterior.
  const corrigidas = comHora.map((f) => ({
    foto: f,
    em: somarMinutos(f.capturada_em_arquivo, novoAjuste),
  }));

  // A trava do limite vem antes de contar qualquer categoria: ou o ajuste
  // inteiro vale para as fotos que têm data, ou nada é gravado. O deslocamento é
  // o mesmo para todas, então só os extremos podem cair fora, e olhar os dois
  // deixa a recusa igual independente da ordem em que o banco devolveu as
  // linhas. A foto que já está sem data no site fica de fora da trava: ela não
  // pode trancar o ajuste da câmera inteira (decisão do Pedro, 20/12/2026).
  const recusar = (item: { foto: { capturada_em_arquivo: string }; em: string }) =>
    ({
      ok: false,
      motivo: "fora-do-limite",
      minutos: movimento,
      lidaEm: item.foto.capturada_em_arquivo,
      cairiaEm: item.em,
    }) as const;

  const comData = corrigidas.filter((c) => c.foto.capturada_em !== null);
  if (comData.length > 0) {
    const extremos = [
      comData.reduce((a, b) => (b.em < a.em ? b : a)),
      comData.reduce((a, b) => (b.em > a.em ? b : a)),
    ];
    for (const extremo of extremos) {
      if (foraDoLimite(extremo.em)) return recusar(extremo);
    }
  }

  // O intervalo mostrado é o das fotos que vão ter data depois do ajuste. Se
  // nenhuma tiver, não há intervalo nem ajuste útil: recusa, e nada é gravado.
  const comHoraNova = corrigidas.filter((c) => !foraDoLimite(c.em));
  if (comHoraNova.length === 0) return recusar(corrigidas[0]);

  const trocaDeMomento = new Map<number, number>();
  const entraEmMomento = new Map<number, number>();
  const entraNaPreparacao = new Map<number, number>();
  let vaiParaGeral = 0;
  let aMao = 0;
  let voltamATerData = 0;
  let seguemSemData = 0;
  for (const { foto, em } of corrigidas) {
    const semDataAgora = foto.capturada_em === null;
    const semDataDepois = foraDoLimite(em);
    if (semDataAgora) {
      if (semDataDepois) seguemSemData += 1;
      else voltamATerData += 1;
    }
    if (foto.manual === 1) {
      aMao += 1;
      continue;
    }
    // Sem data depois, a foto do motor cai em Geral: não há hora para o motor
    // ler, e a coluna fica nula.
    if (semDataDepois) {
      if (sistema(foto.momento_id, foto.evento_id) !== "geral") vaiParaGeral += 1;
      continue;
    }
    const { momentoId, eventoId } = atribuirTemporal(em, momentos, eventos);
    if (momentoId === foto.momento_id && eventoId === foto.evento_id) continue;
    if (eventoId !== null) somar(entraNaPreparacao, eventoId);
    else if (momentoId === null) vaiParaGeral += 1;
    else if (sistema(foto.momento_id, foto.evento_id) === "momento")
      somar(trocaDeMomento, momentoId);
    else somar(entraEmMomento, momentoId);
  }

  return {
    ok: true,
    novoAjuste,
    minutos: movimento,
    fotos: corrigidas.length,
    de: comHoraNova.reduce((a, b) => (b.em < a.em ? b : a)).em,
    ate: comHoraNova.reduce((a, b) => (b.em > a.em ? b : a)).em,
    trocaDeMomento: destinosDeMomento(trocaDeMomento, momentos),
    entraEmMomento: destinosDeMomento(entraEmMomento, momentos),
    vaiParaGeral,
    entraNaPreparacao: destinosDeEvento(entraNaPreparacao, eventos),
    aMao,
    voltamATerData,
    seguemSemData,
  };
}

function somar(contagem: Map<number, number>, id: number) {
  contagem.set(id, (contagem.get(id) ?? 0) + 1);
}

// Ordem dos destinos: mais fotos primeiro; empate pelo que vem antes no
// cronograma; e, se o cronograma não desempatar, pelo id. A chave de desempate
// sai da lista que o motor recebeu, então a prévia e a gravação ordenam igual.
function ordenar<T>(
  contagem: Map<number, number>,
  chave: (id: number) => string,
  monta: (id: number, fotos: number) => T,
): T[] {
  return [...contagem.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      const ca = chave(a[0]);
      const cb = chave(b[0]);
      if (ca !== cb) return ca < cb ? -1 : 1;
      return a[0] - b[0];
    })
    .map(([id, fotos]) => monta(id, fotos));
}

function destinosDeMomento(
  contagem: Map<number, number>,
  momentos: JanelaMomento[],
): DestinoMomento[] {
  return ordenar(
    contagem,
    (id) => momentos.find((m) => m.id === id)?.inicio ?? "",
    (momentoId, fotos) => ({ momentoId, fotos }),
  );
}

function destinosDeEvento(
  contagem: Map<number, number>,
  eventos: EventoDia[],
): DestinoEvento[] {
  return ordenar(
    contagem,
    (id) => {
      const evento = eventos.find((e) => e.id === id);
      return evento ? `${evento.data} ${evento.horario ?? ""}` : "";
    },
    (eventoId, fotos) => ({ eventoId, fotos }),
  );
}

// A confirmação só grava o plano que mostrou, como no construtor: a tela manda
// de volta a assinatura da prévia que viu, e o servidor compara com a prévia de
// agora. Se alguém apagou foto ou mexeu no cronograma em outra aba, os números
// mudam, a assinatura muda e nada é gravado. A foto que chegou depois da prévia não
// conta (Pedro, 01/01/2027): num envio da mesma câmera, os números mudariam a cada
// foto, e a confirmação nunca passaria.
//
// Limite conhecido, o mesmo da confirmação do construtor: a assinatura prende os
// números, não a identidade de cada linha. Um acervo que mude de forma a dar
// exatamente os mesmos números passa, e o que seria gravado é o que a prévia
// mostrou.
// A prévia de tirar o ajuste de uma câmera que ficou sem foto não tem números a
// comparar, mas precisa prender o ajuste que mostrou: sem isso, uma aba velha
// apagaria um ajuste trocado no meio (achado do Gemini, 19/12/2026).
export function assinaturaSemFoto(ajuste: AjusteDoBanco): string {
  return JSON.stringify(["sem-foto", ajuste.minutos, ajuste.criado_em]);
}

export function assinaturaDoAjuste(
  previa: Extract<PreviaAjuste, { ok: true }>,
): string {
  return JSON.stringify([
    previa.novoAjuste,
    previa.minutos,
    previa.fotos,
    previa.de,
    previa.ate,
    previa.trocaDeMomento.map((d) => [d.momentoId, d.fotos]),
    previa.entraEmMomento.map((d) => [d.momentoId, d.fotos]),
    previa.vaiParaGeral,
    previa.entraNaPreparacao.map((d) => [d.eventoId, d.fotos]),
    previa.aMao,
    previa.voltamATerData,
    previa.seguemSemData,
  ]);
}

// Os textos da tela. Regra do DESIGN.md, "Copy e microtexto": toda frase traz
// um fato, com nome e hora quando houver, e nenhuma frase repete o rótulo do
// botão ou da opção. Aprovados pelo Pedro em 19/12/2026.

const plural = (n: number, um: string, muitos: string) =>
  `${milhar(n)} ${n === 1 ? um : muitos}`;

const fotos = (n: number) => plural(n, "foto", "fotos");

const totalDeFotos = (destinos: { fotos: number }[]) =>
  destinos.reduce((soma, d) => soma + d.fotos, 0);

// Os nomes vêm do cronograma, pelo loader: a prévia guarda só os ids, então
// renomear um momento não invalida a confirmação, porque não muda para onde as
// fotos vão.
export interface NomesDosDestinos {
  momentos: Record<number, string>;
  eventos: Record<number, string>;
}

// Teto de três nomes por frase (Pedro, 20/12/2026): do quarto destino em diante,
// os três maiores aparecem e o resto vai somado numa parte final. A prévia
// existe para decidir confirmar ou não, no celular; o detalhe destino a destino
// se vê na galeria depois.
const TETO_DE_NOMES = 3;

const juntarPartes = (partes: string[]) =>
  partes.length <= 1
    ? (partes[0] ?? "")
    : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;

function listaDeDestinos(
  destinos: { id: number; fotos: number }[],
  nome: (id: number) => string,
  preposicao: string,
  restoUm: string,
  restoMuitos: string,
): string {
  const partes = destinos
    .slice(0, TETO_DE_NOMES)
    .map((d) => `${milhar(d.fotos)} ${preposicao} ${nome(d.id)}`);
  const resto = destinos.slice(TETO_DE_NOMES);
  if (resto.length > 0) {
    const quantas = milhar(totalDeFotos(resto));
    partes.push(
      resto.length === 1
        ? `${quantas} ${preposicao} ${restoUm}`
        : `${quantas} ${preposicao} outros ${milhar(resto.length)} ${restoMuitos}`,
    );
  }
  return juntarPartes(partes);
}

export function textoDiferenca(minutos: number): string {
  const sentido = minutos < 0 ? "para trás" : "para a frente";
  const total = Math.abs(minutos);
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  const partes: string[] = [];
  if (horas > 0) partes.push(`${milhar(horas)} h`);
  if (resto > 0 || horas === 0) partes.push(`${resto} min`);
  return `${partes.join(" e ")} ${sentido}`;
}

export function tituloDaCamera(camera: {
  marca: string;
  modelo: string;
  serial: string | null;
}): string {
  const titulo = `${camera.marca} ${camera.modelo}`;
  return camera.serial ? `${titulo}, série ${camera.serial}` : titulo;
}

// O bloco de resultado da ação anterior sai da tela assim que outra prévia abre,
// e sobrevive ao caminho entre gravar e a tela limpar o próprio endereço, que é
// quando o endereço ainda tem a prévia que acabou de ser aplicada (item 2 da
// conferência do Pedro, 20/12/2026).
//
// Esse caminho tem dois trechos, e o resultado tem que aparecer nos dois:
// `mesmaNavegacaoDoEnvio` é o trecho em que a tela ainda está na prévia de onde
// saiu a confirmação, e `mesmaNavegacaoDaGravacao`, o que vem depois, enquanto
// ela estiver na entrada de histórico em que gravou. Comparar endereço não
// serve: reabrir a MESMA prévia depois de gravar dá o mesmo endereço, e o
// resultado velho reapareceria ao lado da prévia nova (achados do Codex e do
// Gemini, 20/12/2026). Pela chave do envio, a prévia que a pessoa abriu antes
// de a resposta chegar também não recebe o resultado (CodeRabbit, PR #17).
// `dispensado` guarda o resultado que já saiu da tela por causa de uma prévia,
// para ele não voltar quando a prévia é cancelada.
export function mostrarResultado(estado: {
  temResultado: boolean;
  dispensado: boolean;
  previaAberta: boolean;
  mesmaNavegacaoDoEnvio: boolean;
  mesmaNavegacaoDaGravacao: boolean;
}): boolean {
  if (!estado.temResultado || estado.dispensado) return false;
  if (!estado.previaAberta) return true;
  return estado.mesmaNavegacaoDoEnvio || estado.mesmaNavegacaoDaGravacao;
}

// O que a tela faz quando a resposta da gravação chega: marcar a resposta como
// vista, para a prévia seguinte não herdar o resultado dela, e limpar da URL a
// prévia que acabou de ser aplicada.
//
// A marca vem primeiro, e vale mesmo sem nada a limpar: os links de sair ficam
// clicáveis durante o envio, e a resposta que chega depois de a pessoa ter saído
// da prévia precisa ser marcada assim mesmo. Sem a marca, a prévia seguinte
// nasceria com o resultado velho na tela e seria fechada na hora pela limpeza
// do endereço (achado do Gemini, 20/12/2026).
export function passosDaResposta(estado: {
  gravado: boolean;
  respostaJaVista: boolean;
  previaAberta: boolean;
  temEnderecoLimpo: boolean;
  mesmaNavegacaoDoEnvio: boolean;
  navegacaoPendente: boolean;
}): { marcarVista: boolean; limparEndereco: boolean } {
  // Com navegação em curso, nada ainda: a chave de `useLocation` só troca quando
  // ela termina, e agir agora limparia o endereço pela chave antiga, cancelando
  // a prévia que está carregando (CodeRabbit, PR #17). Terminada a navegação, o
  // efeito roda de novo e decide com a chave de agora.
  if (estado.navegacaoPendente) return { marcarVista: false, limparEndereco: false };
  if (!estado.gravado || estado.respostaJaVista)
    return { marcarVista: false, limparEndereco: false };
  return {
    marcarVista: true,
    // só a prévia de onde saiu a confirmação é limpa: a que a pessoa abriu
    // depois, com valores digitados, fica como está (CodeRabbit, PR #17)
    limparEndereco:
      estado.previaAberta && estado.temEnderecoLimpo && estado.mesmaNavegacaoDoEnvio,
  };
}

// Quando o resultado passa a dispensado, isto é, quando ele saiu da tela por
// causa de uma prévia e não deve voltar no "Cancelar". Só vale com a gravação
// terminada: entre a resposta e o fim da revalidação o fetcher passa por um
// estado de carregamento com a resposta já preenchida, e dispensar ali apagaria
// o resultado antes de ele chegar à tela (medido no navegador em 20/12/2026).
export function resultadoDispensado(estado: {
  gravado: boolean;
  previaAberta: boolean;
  visivel: boolean;
}): boolean {
  return estado.gravado && estado.previaAberta && !estado.visivel;
}

// Para onde a tela volta depois de gravar. A câmera só tem página enquanto tiver
// foto na edição ou ajuste guardado: tirado o ajuste de uma câmera sem foto, ela
// some da lista, e ficar nela deixaria os formulários de ajuste de uma câmera
// que não existe mais (item 4 da conferência do Pedro, 20/12/2026).
// `ajusteSaiuSemFoto` é a marca que o servidor manda nesse caso.
export function destinoDepoisDeGravar(estado: {
  temFoto: boolean;
  ajusteSaiuSemFoto: boolean;
  pagina: string;
  lista: string;
}): string {
  return estado.temFoto || !estado.ajusteSaiuSemFoto ? estado.pagina : estado.lista;
}

// Duas câmeras do mesmo modelo sem número de série contam como uma só: o EXIF
// não traz com que aparelho cada foto foi tirada, e o ajuste de uma alcança as
// fotos das duas. O aviso fica na tela, junto da câmera (Pedro, 20/12/2026).
export function avisoSemSerie(camera: { serial: string | null }): string | null {
  return camera.serial
    ? null
    : "Sem número de série no arquivo: se mais de uma câmera deste modelo foi usada, as fotos de todas aparecem juntas aqui.";
}

export function linhaDaCamera(camera: {
  fotos: number;
  primeira: string | null;
  ultima: string | null;
}): string {
  if (camera.fotos === 0) return "Nenhuma foto nesta edição.";
  // Contagem sem extremos: as fotos estão na câmera, mas nenhuma tem hora no
  // site, porque a hora corrigida não coube no limite (achado do CodeRabbit no
  // PR #17: dizer "nenhuma foto" seria falso).
  if (camera.primeira === null || camera.ultima === null) {
    return `${fotos(camera.fotos)}, nenhuma com data no site: a hora corrigida não coube no limite da data de captura.`;
  }
  const intervalo =
    camera.primeira === camera.ultima
      ? `de ${dataHoraBr(camera.primeira)}`
      : `de ${dataHoraBr(camera.primeira)} a ${dataHoraBr(camera.ultima)}`;
  return `${fotos(camera.fotos)}, ${intervalo}.`;
}

export function textoDoAjusteGuardado(ajuste: AjusteDoBanco): string {
  const abertura = `Ajuste de ${textoDiferenca(ajuste.minutos)}, feito em ${dataHoraBr(ajuste.criado_em)}`;
  if (ajuste.origem === "camera") {
    return `${abertura}, pela câmera, que mostrava ${dataHoraBr(ajuste.referencia_lida)}.`;
  }
  return `${abertura}, por uma foto que marcava ${dataHoraBr(ajuste.referencia_lida)} e foi tirada ${dataHoraBr(ajuste.referencia_certa)}.`;
}

// `quando` separa a prévia (antes de confirmar) do aviso (depois de gravar): as
// mesmas frases, no outro tempo verbal. `tirando` é a volta à hora do arquivo.
export function textoPrevia(
  previa: Extract<PreviaAjuste, { ok: true }>,
  nomeDaCamera: string,
  quando: "antes" | "depois",
  tirando: boolean,
  nomes: NomesDosDestinos,
): string[] {
  const antes = quando === "antes";
  const um = previa.fotos === 1;
  const quantas = `${fotos(previa.fotos)} de ${nomeDaCamera}`;
  const diferenca = textoDiferenca(previa.minutos);

  let primeira: string;
  if (tirando) {
    const verbo = antes
      ? um
        ? "volta"
        : "voltam"
      : um
        ? "voltou"
        : "voltaram";
    // Item 3 da conferência do Pedro (20/12/2026): o resultado repete a prévia
    // no passado, com a diferença, em vez de perder quanto as fotos andaram.
    const frase = `${quantas} ${verbo} à hora do arquivo, ${diferenca}.`;
    primeira = antes ? frase : `Pronto: ${frase}`;
  } else {
    const verbo = antes ? (um ? "anda" : "andam") : um ? "andou" : "andaram";
    primeira = `${quantas} ${verbo} ${diferenca}.`;
    if (!antes) primeira = `Pronto: ${primeira}`;
  }

  const passa = antes ? "passa a ser" : "passou a ser";
  const segunda =
    previa.de === previa.ate
      ? `A hora ${passa} ${dataHoraBr(previa.de)}.`
      : `A hora mais antiga ${passa} ${dataHoraBr(previa.de)}, e a mais nova, ${dataHoraBr(previa.ate)}.`;

  const linhas = [primeira, segunda];
  const { vaiParaGeral, aMao } = previa;
  const trocaDeMomento = totalDeFotos(previa.trocaDeMomento);
  const entraEmMomento = totalDeFotos(previa.entraEmMomento);
  const entraNaPreparacao = totalDeFotos(previa.entraNaPreparacao);

  const nomeDoMomento = (id: number) => nomes.momentos[id] ?? "momento sem nome";
  const nomeDoEvento = (id: number) => nomes.eventos[id] ?? "evento sem nome";
  const comoDestino = (d: DestinoMomento) => ({ id: d.momentoId, fotos: d.fotos });

  if (trocaDeMomento > 0) {
    const uma = trocaDeMomento === 1;
    const v = antes ? (uma ? "troca" : "trocam") : uma ? "trocou" : "trocaram";
    const destinos = previa.trocaDeMomento;
    if (destinos.length === 1) {
      const vai = antes ? (uma ? "vai" : "vão") : uma ? "foi" : "foram";
      linhas.push(
        `${fotos(trocaDeMomento)} ${v} de momento e ${vai} para ${nomeDoMomento(destinos[0].momentoId)}.`,
      );
    } else {
      const lista = listaDeDestinos(
        destinos.map(comoDestino),
        nomeDoMomento,
        "para",
        "outro momento",
        "momentos",
      );
      linhas.push(`${fotos(trocaDeMomento)} ${v} de momento: ${lista}.`);
    }
  }
  if (entraEmMomento > 0) {
    const uma = entraEmMomento === 1;
    const v = antes ? (uma ? "entra" : "entram") : uma ? "entrou" : "entraram";
    const destinos = previa.entraEmMomento;
    if (destinos.length === 1) {
      linhas.push(
        `${fotos(entraEmMomento)} ${v} em ${nomeDoMomento(destinos[0].momentoId)}.`,
      );
    } else {
      const lista = listaDeDestinos(
        destinos.map(comoDestino),
        nomeDoMomento,
        "em",
        "outro momento",
        "momentos",
      );
      linhas.push(`${fotos(entraEmMomento)} ${v} em momentos: ${lista}.`);
    }
  }
  if (vaiParaGeral > 0) {
    const v = antes
      ? vaiParaGeral === 1
        ? "sai"
        : "saem"
      : vaiParaGeral === 1
        ? "saiu"
        : "saíram";
    linhas.push(
      `${fotos(vaiParaGeral)} ${v} para Geral, fora de todos os momentos do cronograma.`,
    );
  }
  if (entraNaPreparacao > 0) {
    const uma = entraNaPreparacao === 1;
    const v = antes ? (uma ? "entra" : "entram") : uma ? "entrou" : "entraram";
    const destinos = previa.entraNaPreparacao;
    if (destinos.length === 1) {
      linhas.push(
        `${fotos(entraNaPreparacao)} ${v} em ${nomeDoEvento(destinos[0].eventoId)}, evento da Preparação.`,
      );
    } else {
      const lista = listaDeDestinos(
        destinos.map((d) => ({ id: d.eventoId, fotos: d.fotos })),
        nomeDoEvento,
        "em",
        "outro evento",
        "eventos",
      );
      linhas.push(`${fotos(entraNaPreparacao)} ${v} em eventos da Preparação: ${lista}.`);
    }
  }
  if (aMao > 0) {
    const umaAMao = aMao === 1;
    const ficam = antes
      ? `${umaAMao ? "fica" : "ficam"} onde ${umaAMao ? "está" : "estão"}`
      : `${umaAMao ? "ficou" : "ficaram"} onde ${umaAMao ? "estava" : "estavam"}`;
    const colocadas = umaAMao ? "foi colocada" : "foram colocadas";
    linhas.push(`${fotos(aMao)} ${ficam}, porque ${colocadas} à mão no upload.`);
  }
  if (previa.voltamATerData > 0) {
    const uma = previa.voltamATerData === 1;
    const volta = antes
      ? uma
        ? "volta"
        : "voltam"
      : uma
        ? "voltou"
        : "voltaram";
    linhas.push(`${fotos(previa.voltamATerData)} sem data pelo limite ${volta} a ter data.`);
  }
  if (previa.seguemSemData > 0) {
    const uma = previa.seguemSemData === 1;
    const segue = antes
      ? uma
        ? "continua"
        : "continuam"
      : uma
        ? "continuou"
        : "continuaram";
    const fica = antes ? "fica" : "ficou";
    linhas.push(
      `${fotos(previa.seguemSemData)} ${segue} sem data, porque a hora corrigida ${fica} fora do limite.`,
    );
  }
  if (
    trocaDeMomento + entraEmMomento + vaiParaGeral + entraNaPreparacao + aMao ===
    0
  ) {
    linhas.push(antes ? "Nenhuma foto muda de lugar." : "Nenhuma foto mudou de lugar.");
  }
  return linhas;
}

// Tirar o ajuste de uma câmera que ficou sem foto: não há prévia a mostrar, e
// sem este caminho o ajuste ficaria preso para sempre. A câmera continua na
// tela enquanto tiver ajuste ou foto.
export function textoTirarSemFoto(
  nomeDaCamera: string,
  quando: "antes" | "depois",
): string {
  return quando === "antes"
    ? `Ajuste de ${nomeDaCamera} sai. Nenhuma foto muda, porque a câmera não tem foto nesta edição.`
    : `Pronto: ajuste de ${nomeDaCamera} tirado. A câmera não tem foto nesta edição.`;
}

// O que fica de fora de toda câmera, com o motivo de cada grupo.
export function textoForaDeCamera(
  semData: number,
  videos: number,
  semAparelho: number,
): string[] {
  const linhas: string[] = [];
  const noUpload = (deles: string) => `O lugar ${deles} se escolhe no upload.`;
  if (semData > 0 && videos > 0) {
    linhas.push(
      `${fotos(semData)} sem data e ${plural(videos, "vídeo", "vídeos")} ficam de fora: o ajuste anda com a hora lida do arquivo, e esses arquivos não têm nenhuma. ${noUpload("deles")}`,
    );
  } else if (semData > 0) {
    const uma = semData === 1;
    linhas.push(
      `${fotos(semData)} sem data ${uma ? "fica" : "ficam"} de fora: o ajuste anda com a hora lida do arquivo, e ${uma ? "ela não tem" : "elas não têm"} nenhuma. ${noUpload(uma ? "dela" : "delas")}`,
    );
  } else if (videos > 0) {
    const um = videos === 1;
    linhas.push(
      `${plural(videos, "vídeo", "vídeos")} ${um ? "fica" : "ficam"} de fora: o ajuste anda com a hora lida do arquivo, e vídeo entra sempre sem data. ${noUpload(um ? "dele" : "deles")}`,
    );
  }
  if (semAparelho > 0) {
    const uma = semAparelho === 1;
    linhas.push(
      `${fotos(semAparelho)} ${uma ? "fica" : "ficam"} de fora por não ter marca e modelo no arquivo: sem isso não dá para saber qual câmera ${uma ? "a tirou" : "tirou cada uma"}.`,
    );
  }
  return linhas;
}

// Toda recusa começa com "Nada foi ajustado." e diz o fato e o próximo passo.
export type RecusaAjuste =
  | { motivo: "formulario" }
  | { motivo: "diferenca-zero"; temAjuste: boolean }
  | { motivo: "foto-de-outra-edicao" }
  | { motivo: "foto-de-outra-camera"; camera: string }
  | { motivo: "sem-foto"; camera: string }
  | { motivo: "sem-ajuste"; camera: string }
  | { motivo: "fora-do-limite"; minutos: number; lidaEm: string; cairiaEm: string }
  | { motivo: "previa-velha" }
  | { motivo: "banco" };

// As horas e os lugares não cabem no mesmo commit do banco: o re-tag precisa ler
// as horas novas para recalcular, e é a única fonte do cálculo. Se ele falhar
// depois da gravação, a hora está nova e o lugar continua o antigo: a tela diz
// isso, em vez de um "Pronto" que mentiria sobre os destinos, e aponta a saída,
// que é tirar o ajuste e fazer de novo, porque tirar roda o re-tag outra vez
// (achado do CodeRabbit no PR #17).
export function textoLugaresPendentes(camera: string, tirou: boolean): string {
  // Tirado o ajuste, não há ajuste a tirar: o link some da tela e `?acao=tirar`
  // recusa. O caminho que sobra é fazer o ajuste de novo, que recalcula ao
  // gravar, e tirar outra vez (achado do Gemini, 20/12/2026).
  const oQueAconteceu = tirou
    ? `As horas de ${camera} voltaram à hora do arquivo`
    : `As horas de ${camera} foram ajustadas`;
  const saida = tirou
    ? "Faça o ajuste de novo e tire outra vez."
    : "Tire o ajuste e faça de novo.";
  return `${oQueAconteceu}, mas os lugares das fotos não mudaram: o site não conseguiu recalcular agora. ${saida}`;
}

// Quando a tela pode tratar a ação como terminada e limpar a prévia do endereço.
// Vale também com o re-tag falhado: as horas entraram, e deixar a prévia no
// endereço faria o loader recalculá-la sobre o banco já mudado e mostrar um
// "Nada foi ajustado" logo abaixo do aviso de lugares pendentes (achado do
// Gemini, 20/12/2026).
export function gravacaoTerminada(resposta: {
  ocioso: boolean;
  ok?: boolean;
  horasGravadas?: boolean;
}): boolean {
  return resposta.ocioso && (resposta.ok === true || resposta.horasGravadas === true);
}

const NADA = "Nada foi ajustado.";

export function textoRecusaAjuste(recusa: RecusaAjuste): string {
  switch (recusa.motivo) {
    case "formulario":
      return `${NADA} Preencha a data e a hora certas (HH:MM).`;
    case "diferenca-zero":
      return recusa.temAjuste
        ? `${NADA} A diferença deu zero: a foto já está na hora digitada. Para voltar todas as fotos à hora do arquivo, use Tirar ajuste.`
        : `${NADA} A diferença deu zero: a foto já está na hora digitada.`;
    case "foto-de-outra-edicao":
      return `${NADA} A foto escolhida não está mais nesta edição. Escolha outra.`;
    case "foto-de-outra-camera":
      return `${NADA} A foto escolhida não é de ${recusa.camera}.`;
    case "sem-foto":
      return `${NADA} ${recusa.camera} não tem mais foto nesta edição.`;
    case "sem-ajuste":
      return `${NADA} ${recusa.camera} não tem ajuste guardado.`;
    case "fora-do-limite": {
      const ano = anoDe(recusa.cairiaEm);
      const limite =
        Number.isInteger(ano) && ano > ANO_MAXIMO
          ? `depois de ${ANO_MAXIMO}`
          : `antes de ${ANO_MINIMO}`;
      return `${NADA} Com ${textoDiferenca(recusa.minutos)}, a foto de ${dataHoraBr(recusa.lidaEm)} cairia em ${dataHoraBr(recusa.cairiaEm)}, ${limite}, que é o limite da data de captura.`;
    }
    case "previa-velha":
      return `${NADA} O acervo não está mais como a prévia mostrou. A prévia acima é a de agora.`;
    case "banco":
      return `${NADA} O banco recusou o pedido. Tente de novo; se o erro voltar, avise quem cuida do painel da Cloudflare.`;
  }
}
