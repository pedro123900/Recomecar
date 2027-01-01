// Tela de upload: o que ela conta e diz antes, durante e depois do envio.
// Tudo função pura: a rota e o componente só chamam.
//
// Regra dos textos (DESIGN.md, "Copy e microtexto"): toda frase traz um fato,
// erro diz o que houve e o próximo passo, e nome de momento vai sem artigo.

import { horaDoAparelho } from "./agora-no-cronograma";
import { horaDe, listarNomes } from "./corrente";
import type { MetadadosExif } from "./exif";
import type { Pausa } from "./fila-do-envio";
import type { DiaDoRetiro } from "./galeria";
import { rotuloDoOrdinal, type LugarGravado, type RecusaLugar } from "./lugar";
import { contarMidia, dataHoraBr, milhar } from "./formato";
import {
  ANO_MAXIMO,
  ANO_MINIMO,
  ajusteDaFoto,
  anoDe,
  foraDoLimite,
  horaCorrigida,
  textoDiferenca,
  tituloDaCamera,
  type AjusteDoBanco,
} from "./relogio";

const KIB = 1024;
const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

// PUT único do R2: 5 GiB menos 5 MiB (página de limites do R2). Envio em
// partes fica fora; arquivo maior é recusado antes de enviar.
export const LIMITE_PUT_BYTES = 5 * GIB - 5 * MIB;

const virgula = (n: number, casas: number) => n.toFixed(casas).replace(".", ",");

// Arquivo e limite na mesma unidade (1024³, o "GB" do Explorador do Windows)
// e com as mesmas casas. O limite arredonda para baixo (4,99) e o arquivo
// para o centésimo mais próximo: todo arquivo recusado tem mais de 4,995,
// então nunca aparece menor nem igual ao limite.
export function recusaPorTamanho(nome: string, bytes: number): string | null {
  if (bytes <= LIMITE_PUT_BYTES) return null;
  const limite = Math.floor((LIMITE_PUT_BYTES / GIB) * 100) / 100;
  return `${nome} não entra: tem ${virgula(bytes / GIB, 2)} GB, e o limite por arquivo é ${virgula(limite, 2)} GB.`;
}

export function formatarTamanho(bytes: number): string {
  if (bytes < MIB) return `${Math.round(bytes / KIB)} KB`;
  if (bytes < GIB) return `${Math.round(bytes / MIB)} MB`;
  return `${virgula(bytes / GIB, 2)} GB`;
}

// O mínimo de cada arquivo do lote para contar avisos e resumo. `marcado` =
// tem lugar escolhido à mão; só vale com "Organizar manualmente" ligado.
export interface ArquivoDoLote {
  tipo: "foto" | "video";
  semData: boolean;
  recusado: boolean;
  marcado: boolean;
  // a hora corrigida pelo ajuste da câmera não cabe na data de captura: a foto
  // fica barrada no automático e entra sem data pelo modo manual
  foraDoLimite?: boolean;
  // a foto fora do limite que ainda não tem lugar à mão que valha agora: fica no
  // lote e não vai no envio
  barrado?: boolean;
  // a hora corrigida cai em mais de um momento: quantos são, e o nome do lugar para
  // onde a foto vai sozinha
  dividida?: { momentos: number; destino: string } | null;
}

// O que o botão envia e o resumo conta: uma lista só, para os dois nunca dizerem
// números diferentes.
export const vaiNoEnvio = (arquivo: ArquivoDoLote): boolean =>
  !arquivo.recusado && !arquivo.barrado;

// Avisos antes de enviar. No automático contam o lote inteiro; no manual, só
// o que ficou sem marcar.
export function avisosDoLote(arquivos: ArquivoDoLote[], manual: boolean): string[] {
  const semLugar = arquivos.filter((a) => !a.recusado && !(manual && a.marcado));
  const fotos = semLugar.filter((a) => a.tipo === "foto" && a.semData).length;
  const videos = semLugar.filter((a) => a.tipo === "video").length;
  const avisos: string[] = [];
  if (fotos > 0) {
    const um = fotos === 1;
    avisos.push(
      manual
        ? `${milhar(fotos)} ${um ? "foto" : "fotos"} sem data e sem lugar escolhido ${um ? "vai" : "vão"} para Geral.`
        : `${milhar(fotos)} ${um ? "foto" : "fotos"} sem data ${um ? "vai" : "vão"} para Geral. Use Organizar manualmente para escolher o lugar ${um ? "dela" : "delas"}.`,
    );
  }
  if (videos > 0) {
    const um = videos === 1;
    avisos.push(
      `${milhar(videos)} ${um ? "vídeo" : "vídeos"} sem lugar escolhido ${um ? "vai" : "vão"} para Geral.`,
    );
  }
  // A foto fora do limite só entra com lugar escolhido à mão: sem lugar ela está
  // barrada, e o que explica isso é a frase no cartão dela, não um aviso do lote.
  const limite = arquivos.filter(
    (a) => !a.recusado && a.foraDoLimite === true && manual && a.marcado,
  ).length;
  if (limite > 0) {
    const um = limite === 1;
    avisos.push(
      `${milhar(limite)} ${um ? "foto entra" : "fotos entram"} sem data: com o ajuste da câmera, a hora corrigida fica fora do limite da data de captura. ${um ? "Ela fica" : "Elas ficam"} no lugar escolhido à mão.`,
    );
  }
  const divididas = semLugar.flatMap((a) => a.dividida ?? []);
  if (divididas.length > 0) avisos.push(avisoDasDivididas(divididas));
  return avisos;
}

// Dois ao mesmo tempo no cronograma: quantas fotos do lote caem no horário deles, e para
// onde elas vão. Do quarto destino em diante, os três maiores e o resto somado, como na
// tela de relógio.
const CABEM_DESTINOS = 3;

function avisoDasDivididas(fotos: { momentos: number; destino: string }[]): string {
  const uma = fotos.length === 1;
  const quantos = fotos.some((f) => f.momentos > 2) ? "mais de um momento" : "dois momentos";
  const caem = `${milhar(fotos.length)} ${uma ? "foto cai" : "fotos caem"} num horário com ${quantos}`;
  const conta = new Map<string, number>();
  for (const { destino } of fotos) conta.set(destino, (conta.get(destino) ?? 0) + 1);
  const destinos = [...conta].sort((a, b) => b[1] - a[1]);
  if (destinos.length === 1) {
    return `${caem}. ${uma ? "Ela vai" : "Elas vão"} para ${destinos[0][0]}.`;
  }
  const partes = destinos
    .slice(0, CABEM_DESTINOS)
    .map(([nome, n], i) => `${milhar(n)} ${i > 0 ? "" : n === 1 ? "vai " : "vão "}para ${nome}`);
  const resto = destinos.slice(CABEM_DESTINOS);
  if (resto.length > 0) {
    const quantas = milhar(resto.reduce((soma, [, n]) => soma + n, 0));
    const quais = resto.length === 1 ? "outro momento" : `outros ${milhar(resto.length)} momentos`;
    partes.push(`${quantas} para ${quais}`);
  }
  return `${caem}: ${listarNomes(partes)}.`;
}

// O resumo do lote, em duas linhas. Os recusados e as fotos barradas não entram na
// segunda: cada problema tem o próprio título, logo abaixo dele.
export function textoResumo(arquivos: ArquivoDoLote[]): {
  escolhidos: string;
  paraEnviar: string;
} {
  const total = arquivos.length;
  const vao = arquivos.filter(vaiNoEnvio);
  const fotos = vao.filter((a) => a.tipo === "foto").length;
  return {
    escolhidos: `${milhar(total)} ${total === 1 ? "arquivo escolhido" : "arquivos escolhidos"}`,
    paraEnviar:
      vao.length === 0
        ? "Nenhum para enviar."
        : `${contarMidia(fotos, vao.length - fotos)} para enviar.`,
  };
}

// Os títulos dos três problemas do lote. Os arquivos de cada um vão numa lista
// embaixo do título.
export const tituloDosRecusados = (n: number): string =>
  `${milhar(n)} ${n === 1 ? "arquivo recusado" : "arquivos recusados"}.`;

export const tituloDasBarradas = (n: number): string =>
  `${milhar(n)} ${n === 1 ? "foto não entra" : "fotos não entram"}.`;

export const tituloDosRepetidos = (n: number): string =>
  `${milhar(n)} ${n === 1 ? "arquivo já estava" : "arquivos já estavam"} no lote.`;

export const textoDaLeitura = (lidos: number, total: number): string =>
  `Lendo a data dos arquivos: ${milhar(lidos)} de ${milhar(total)}.`;

// A hora corrigida que não cabe na data de captura ('YYYY-MM-DD HH:MM:SS', de
// 1970 a 9999), ou nulo quando cabe. Acontece com EXIF nos extremos e câmera
// ajustada: abaixo de 1970 a conta devolve uma data que o banco aceitaria e que
// mentiria no site inteiro, e acima de 9999 ela sai com ano de cinco casas, que
// o CHECK da coluna recusa com o arquivo já no R2.
export function horaForaDoLimite(
  lidaEm: string | null,
  minutos: number | null,
): string | null {
  const corrigida = horaCorrigida(lidaEm, minutos ?? 0);
  if (corrigida === null) return null;
  return foraDoLimite(corrigida) ? corrigida : null;
}

// A recusa do envio automático, por arquivo. Traz o fato inteiro (ajuste,
// câmera, hora lida, hora que daria e o limite) e a saída: escolher o lugar à
// mão, que é o único caminho dessa foto. O nome do arquivo fica de fora: o cartão
// e a lista da janela do envio já o mostram. A hora que daria sai como a conta a
// devolveu, porque ano de cinco casas não tem forma brasileira.
export function textoRecusaLimite(
  camera: string,
  minutos: number,
  lidaEm: string,
  cairiaEm: string,
): string {
  const ano = anoDe(cairiaEm);
  const limite =
    Number.isInteger(ano) && ano > ANO_MAXIMO
      ? `depois de ${ANO_MAXIMO}`
      : `antes de ${ANO_MINIMO}`;
  return `Não entra: com o ajuste de ${textoDiferenca(minutos)} de ${camera}, a foto de ${dataHoraBr(lidaEm)} cairia em ${dataHoraBr(cairiaEm)}, ${limite}, que é o limite da data de captura. Escolha o lugar dela em Organizar manualmente.`;
}

// O pedido de assinatura de um arquivo, montado pelo navegador. Fonte única do
// formato: o servidor confere este corpo antes de assinar qualquer URL.
export function pedidoDeAssinatura<E>(item: {
  arquivo: { name: string; size: number };
  mime: string;
  exif: {
    capturadaEm: string | null;
    marca: string | null;
    modelo: string | null;
    serial: string | null;
  };
  escolha: E | null;
}) {
  return {
    intent: "assinar" as const,
    nome: item.arquivo.name,
    mime: item.mime,
    tamanho: item.arquivo.size,
    escolha: item.escolha,
    // o que a trava do limite confere no servidor: sem estes campos ela não
    // teria o que conferir, e a foto seria assinada antes de qualquer recusa
    capturadaEm: item.exif.capturadaEm,
    marca: item.exif.marca,
    modelo: item.exif.modelo,
    serial: item.exif.serial,
  };
}

// A recusa que o servidor devolve antes de assinar qualquer URL, pelos mesmos
// dados que o cartão usou. Vale só para foto que segue o motor: com lugar
// escolhido à mão ela entra, porque o lugar não depende da data.
export function recusaDoLimiteNoEnvio(
  tipo: "foto" | "video",
  // bruto como veio do navegador: a conferência é a mesma de lerDadosDaFoto, e
  // valor fora do formato conta como ausente
  bruto: {
    capturadaEm?: unknown;
    marca?: unknown;
    modelo?: unknown;
    serial?: unknown;
  },
  ajustes: AjusteDoBanco[],
  temLugarEscolhido: boolean,
): string | null {
  if (tipo !== "foto" || temLugarEscolhido) return null;
  const lidaEm =
    typeof bruto.capturadaEm === "string" && DATA_DO_BANCO.test(bruto.capturadaEm)
      ? bruto.capturadaEm
      : null;
  if (lidaEm === null) return null;
  const marca = textoOuNulo(bruto.marca);
  const modelo = textoOuNulo(bruto.modelo);
  const serial = textoOuNulo(bruto.serial);
  const minutos = ajusteDaFoto(ajustes, marca, modelo, serial);
  if (minutos === null || minutos === 0) return null;
  const cairiaEm = horaForaDoLimite(lidaEm, minutos);
  if (cairiaEm === null) return null;
  return textoRecusaLimite(
    tituloDaCamera({ marca: marca ?? "", modelo: modelo ?? "", serial }),
    minutos,
    lidaEm,
    cairiaEm,
  );
}

// A data no cartão do arquivo. Com a câmera ajustada, o cartão mostra as duas
// horas: a lida do arquivo e a corrigida, que é a que decide o lugar. Sem isso,
// a pessoa veria "Pela data: Vigília" sem entender de onde saiu, porque a hora
// do arquivo não cai nessa janela.
export function textoDataDoCartao(
  lidaEm: string | null,
  minutos: number | null,
): string {
  if (lidaEm === null) return "Sem data";
  const corrigida = horaCorrigida(lidaEm, minutos ?? 0);
  if (corrigida === null || corrigida === lidaEm) return dataHoraBr(lidaEm);
  if (foraDoLimite(corrigida)) {
    return `${dataHoraBr(lidaEm)}, sem data: a hora corrigida fica fora do limite`;
  }
  return `${dataHoraBr(lidaEm)}, corrigida para ${dataHoraBr(corrigida)}`;
}

// As duas horas que vão para o banco: capturada_em_arquivo guarda o que veio do
// arquivo e nunca muda; capturada_em guarda a corrigida pelo ajuste da câmera,
// que é a hora que o site inteiro usa. Foto que sobe depois de um ajuste já
// entra corrigida, e o lugar dela sai da corrigida.
export function horasDoRegistro(
  lidaEm: string | null,
  minutos: number | null,
): { arquivo: string | null; corrigida: string | null } {
  const corrigida = horaCorrigida(lidaEm, minutos ?? 0);
  return {
    arquivo: lidaEm,
    // fora do limite, a foto entra sem data: a hora corrigida ou mentiria
    // (abaixo de 1970 o banco aceita) ou derrubaria o INSERT (acima de 9999 o
    // CHECK recusa), com o arquivo já no R2
    corrigida: corrigida !== null && foraDoLimite(corrigida) ? null : corrigida,
  };
}

interface FotoOuVideo {
  ehVideo: boolean;
  exif: MetadadosExif;
}

// O site ordena pela hora corrigida e, no empate, pela ordem do registro. Sem data também
// empata, e a foto que o ajuste joga para fora do limite entra sem data. O vídeo entra sempre
// sem data e fica de fora: as fotos sem data esperariam um inteiro.
export function empatamNaData(
  a: FotoOuVideo,
  b: FotoOuVideo,
  ajustes: AjusteDoBanco[],
): boolean {
  if (a.ehVideo || b.ehVideo) return false;
  const [umaHora, outraHora] = [a, b].map(({ exif }) => {
    const minutos = ajusteDaFoto(ajustes, exif.marca, exif.modelo, exif.serial);
    return horasDoRegistro(exif.capturadaEm, minutos).corrigida;
  });
  return umaHora === outraHora;
}

// A exigência de lugar à mão conferida de novo, agora no registro: entre assinar
// e gravar, inclusive durante os PUTs, o ajuste da câmera pode ter mudado e
// jogado a hora da foto para fora do limite. Sem esta conferência ela entraria
// em Geral, sem a escolha que a decisão do Pedro exige (achado do CodeRabbit no
// PR #17). Foto sem data no arquivo não entra aqui: essa vai para Geral por
// regra, não por limite.
export function limiteImpedeRegistro(estado: {
  tipo: "foto" | "video";
  temLugarEscolhido: boolean;
  horas: { arquivo: string | null; corrigida: string | null };
}): boolean {
  return (
    estado.tipo === "foto" &&
    !estado.temLugarEscolhido &&
    estado.horas.arquivo !== null &&
    estado.horas.corrigida === null
  );
}

// A frase vai no cartão do arquivo, que já mostra o nome dele: aqui basta a
// câmera, o que aconteceu e o próximo passo.
export function textoRecusaLimiteNoRegistro(camera: string): string {
  return `A foto não entra: o ajuste de ${camera} mudou durante o envio, e a hora dela ficaria fora do limite da data de captura. Escolha o lugar dela em Organizar manualmente.`;
}

// Para onde o arquivo vai (cartão, antes do envio) ou foi (status, depois).
export type Destino =
  | { tipo: "momento"; nome: string; dia: string | null; manual: boolean }
  | { tipo: "dia"; dia: string; momentoSumiu: boolean }
  | { tipo: "evento"; nome: string }
  | {
      tipo: "geral";
      motivo: "fora" | "sem-data" | "video";
      capturadaEm: string | null;
    };

// Do que vai para o banco para o que a tela diz: nomes e rótulos de dia. O
// servidor chama depois de gravar; o cartão chama com a prévia do motor.
export function destinoGravado(
  gravado: LugarGravado,
  tipo: "foto" | "video",
  capturadaEm: string | null,
  momentos: { id: number; nome: string; dia: string }[],
  eventos: { id: number; nome: string }[],
  dias: DiaDoRetiro[],
): Destino {
  const momento = momentos.find((m) => m.id === gravado.momentoId);
  if (momento) {
    return {
      tipo: "momento",
      nome: momento.nome,
      dia: dias.find((d) => d.data === momento.dia)?.rotulo ?? null,
      manual: gravado.manual === 1,
    };
  }
  if (gravado.manual === 1 && gravado.diaManual !== null) {
    return {
      tipo: "dia",
      dia: rotuloDoOrdinal(gravado.diaManual),
      momentoSumiu: gravado.momentoSumiu,
    };
  }
  const evento = eventos.find((e) => e.id === gravado.eventoId);
  if (evento) return { tipo: "evento", nome: evento.nome };
  return {
    tipo: "geral",
    motivo: tipo === "video" ? "video" : capturadaEm === null ? "sem-data" : "fora",
    capturadaEm,
  };
}

// `nomeDoMomentoEscolhido` só entra quando o momento saiu do cronograma no
// meio do envio: o servidor já não tem o nome, a tela tem.
export function textoEnviado(
  destino: Destino,
  nomeDoMomentoEscolhido: string | null,
): string {
  switch (destino.tipo) {
    case "momento": {
      const lugar = destino.dia ? `${destino.nome}, ${destino.dia}` : destino.nome;
      return `Enviado: ${lugar}, ${destino.manual ? "à mão" : "pela data e hora"}.`;
    }
    case "dia": {
      const base = `Enviado: ${destino.dia}, sem momento, à mão.`;
      return destino.momentoSumiu && nomeDoMomentoEscolhido
        ? `${base} ${nomeDoMomentoEscolhido} saiu do cronograma durante o envio.`
        : base;
    }
    case "evento":
      return `Enviado: ${destino.nome} (Preparação), pela data.`;
    case "geral":
      if (destino.motivo === "video") {
        return "Enviado: Geral, porque o vídeo ficou sem lugar escolhido.";
      }
      if (destino.motivo === "sem-data" || destino.capturadaEm === null) {
        return "Enviado: Geral, porque a foto não tem data.";
      }
      return `Enviado: Geral. ${dataHoraBr(destino.capturadaEm)} fica fora dos momentos do cronograma.`;
  }
}

export function textoLugarNoCartao(destino: Destino): string {
  switch (destino.tipo) {
    case "momento": {
      const lugar = destino.dia ? `${destino.nome}, ${destino.dia}` : destino.nome;
      return `${destino.manual ? "À mão" : "Pela data"}: ${lugar}`;
    }
    case "dia":
      return `À mão: ${destino.dia}, sem momento`;
    case "evento":
      return `Pela data: ${destino.nome} (Preparação)`;
    case "geral":
      if (destino.motivo === "video") return "Sem lugar: Geral";
      return destino.motivo === "sem-data" ? "Sem data: Geral" : "Pela data: Geral";
  }
}

export function textoRecusaLugar(
  recusa: RecusaLugar,
  nomeDoMomento: string | null,
): string {
  const momento = nomeDoMomento ?? "O momento escolhido";
  switch (recusa) {
    case "momento-sumiu":
      return `Não enviado: ${momento} não está mais no cronograma. Escolha outro lugar e envie de novo.`;
    case "momento-fora":
      return `Não enviado: ${momento} está fora das datas do retiro. Escolha outro lugar e envie de novo.`;
    case "sem-pre":
      return "Não enviado: esta edição não tem mais pré-retiro. Escolha outro lugar e envie de novo.";
    case "escolha-invalida":
      return "Não enviado: o lugar escolhido não foi reconhecido. Escolha o lugar de novo e envie.";
  }
}

export type FalhaEnvio =
  | { tipo: "put"; status: number | null }
  | { tipo: "banco" }
  | { tipo: "servidor" }
  | { tipo: "video" }
  | { tipo: "foto" }
  // o arquivo passou do prazo, no meio do envio ou enquanto o navegador o abria
  | { tipo: "parado" }
  | { tipo: "parado-abrindo" }
  // o que abre as fotos HEIC é baixado do site na primeira vez, e não chegou
  | { tipo: "conversor" }
  // o arquivo escolhido mudou, ou saiu do computador com o cartão de memória
  | { tipo: "arquivo" }
  // o servidor recusou o registro, e o motivo é o que a pessoa precisa para resolver
  | { tipo: "registro"; motivo: string }
  // erro que nenhuma etapa do envio previu: o lote segue nos outros arquivos
  | { tipo: "pagina" };

const DE_NOVO = "O arquivo fica no lote para enviar de novo";
const SE_VOLTAR = "se o erro voltar, avise quem cuida do painel da Cloudflare";

export function textoFalha(falha: FalhaEnvio): string {
  switch (falha.tipo) {
    case "put":
      return falha.status === null
        ? "Não enviado: a conexão caiu durante o envio. Confira a internet: o arquivo fica no lote para enviar de novo."
        : `Não enviado: o envio parou com erro ${falha.status}. ${DE_NOVO}; ${SE_VOLTAR}.`;
    case "banco":
      return `Não enviado: o banco recusou o registro. ${DE_NOVO}; ${SE_VOLTAR}.`;
    case "registro":
      return falha.motivo;
    case "servidor":
      return "Não enviado: o site não respondeu. Confira a internet: o arquivo fica no lote para enviar de novo.";
    case "video":
      return "Não enviado: o navegador não conseguiu abrir este vídeo. Converta para MP4 e escolha o arquivo de novo.";
    case "parado":
      return `Não enviado: o envio ficou 1 minuto parado, duas vezes. ${DE_NOVO}.`;
    case "parado-abrindo":
      return "Não enviado: o navegador passou 1 minuto tentando abrir o arquivo. Se ele está no Google Drive ou no OneDrive, baixe o arquivo e envie de novo.";
    case "arquivo":
      return "Não enviado: o navegador não conseguiu mais ler o arquivo. Se ele está num cartão ou pen drive, conecte de novo e envie outra vez. Se não resolver, tire do lote e escolha de novo.";
    case "conversor":
      return "Não enviado: a parte do site que abre foto HEIC não carregou. Anote as fotos não enviadas, recarregue a página e escolha só elas.";
    case "pagina":
      return `Não enviado: o envio deste arquivo parou por um erro na página. ${DE_NOVO}; se o erro voltar, anote os arquivos não enviados, recarregue a página e escolha só eles.`;
    case "foto":
      return "Não enviado: o navegador não conseguiu abrir esta foto. Confira se o arquivo abre no computador e escolha de novo.";
  }
}

function ehDestino(valor: unknown): valor is Destino {
  if (typeof valor !== "object" || valor === null) return false;
  const d = valor as Record<string, unknown>;
  switch (d.tipo) {
    case "momento":
    case "evento":
      return typeof d.nome === "string";
    case "dia":
      return typeof d.dia === "string";
    case "geral":
      return d.motivo === "fora" || d.motivo === "sem-data" || d.motivo === "video";
    default:
      return false;
  }
}

// O arquivo não foi, e a tela pediu o descartar, que confere no banco antes de
// apagar. Se o registro existe, a resposta do gravar é que se perdeu no
// caminho: o arquivo ENTROU, e o descartar devolve o destino dele. Dizer
// "não enviado" aqui faria a pessoa enviar de novo, e a mesma foto ficaria
// duas vezes no acervo.
export function desfechoSemDestino(
  gravado: Record<string, unknown> | null,
  descartado: Record<string, unknown> | null,
  nomeDoMomentoEscolhido: string | null,
): { ok: true; texto: string } | { ok: false; texto: string } {
  const destino = descartado?.destino;
  if (ehDestino(destino)) {
    return { ok: true, texto: textoEnviado(destino, nomeDoMomentoEscolhido) };
  }
  // O servidor pode ter recusado o registro com um motivo (o limite da data de
  // captura, conferido de novo antes do INSERT): esse motivo diz mais do que a
  // frase de falha genérica, e é o que a pessoa precisa para resolver.
  if (typeof gravado?.erro === "string") return { ok: false, texto: gravado.erro };
  return {
    ok: false,
    texto: textoFalha(gravado ? { tipo: "banco" } : { tipo: "servidor" }),
  };
}

export function textoFimDoLote(enviados: number, falhas: number): string {
  const total = enviados + falhas;
  const arquivos = `${milhar(total)} ${total === 1 ? "arquivo" : "arquivos"}`;
  if (falhas === 0) return `${arquivos} ${total === 1 ? "enviado" : "enviados"}.`;
  const foram =
    enviados === 0
      ? "nenhum enviado"
      : `${milhar(enviados)} ${enviados === 1 ? "enviado" : "enviados"}`;
  return `${arquivos}: ${foram}, ${milhar(falhas)} ${falhas === 1 ? "não enviado" : "não enviados"}.`;
}

// O que o navegador manda ao gravar, além do bilhete: o que ele leu do
// arquivo. O lugar e a chave vêm do bilhete, nunca daqui.
export interface DadosDaFoto {
  capturadaEm: string | null;
  largura: number;
  altura: number;
  duracao: number | null;
  marca: string | null;
  modelo: string | null;
  serial: string | null;
}

const DATA_DO_BANCO = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const inteiroPositivo = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0;
const textoOuNulo = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, 200);
  return t === "" ? null : t;
};

// Confere o que veio do navegador antes do INSERT. Vídeo entra sempre sem
// data (CLAUDE.md, "Motor de tags"), mesmo que o navegador mande uma. Sem
// largura e altura válidas não há registro: a grade reserva o espaço por elas.
export function lerDadosDaFoto(
  bruto: unknown,
  tipo: "foto" | "video",
): DadosDaFoto | null {
  if (typeof bruto !== "object" || bruto === null) return null;
  const d = bruto as Record<string, unknown>;
  if (!inteiroPositivo(d.largura) || !inteiroPositivo(d.altura)) return null;
  const data =
    tipo === "foto" && typeof d.capturadaEm === "string" && DATA_DO_BANCO.test(d.capturadaEm)
      ? d.capturadaEm
      : null;
  const duracao =
    tipo === "video" &&
    typeof d.duracao === "number" &&
    Number.isFinite(d.duracao) &&
    d.duracao > 0
      ? d.duracao
      : null;
  return {
    capturadaEm: data,
    largura: d.largura,
    altura: d.altura,
    duracao,
    marca: textoOuNulo(d.marca),
    modelo: textoOuNulo(d.modelo),
    serial: textoOuNulo(d.serial),
  };
}

// Depois de uma rodada com falhas, o lote que sobra são os arquivos que não
// foram: o botão passa a dizer isso, a não ser que não haja nada para enviar.
export function rotuloDoEnviar(n: number, deNovo: boolean): string {
  if (deNovo && n > 0) {
    return n === 1 ? "Enviar de novo" : `Enviar os ${milhar(n)} de novo`;
  }
  return `Enviar ${milhar(n)} ${n === 1 ? "arquivo" : "arquivos"}`;
}

// Ids dos arquivos na tela de upload. Nunca se repetem entre um lote e o
// seguinte: a miniatura de um lote antigo que termine atrasada não pode cair
// num arquivo do lote novo.
export function criarNumerador(): (n: number) => number[] {
  let proximo = 0;
  return (n) => Array.from({ length: n }, () => proximo++);
}

// Coloca o lugar (ou tira, com null) nos arquivos selecionados. Só nos que
// estão à vista: o que o filtro "Mostrar" esconde não muda sem a pessoa ver.
export function aplicarEscolha<T extends { id: number; escolha: unknown }>(
  itens: T[],
  selecao: ReadonlySet<number>,
  visiveis: ReadonlySet<number>,
  escolha: T["escolha"],
): T[] {
  return itens.map((i) =>
    selecao.has(i.id) && visiveis.has(i.id) ? { ...i, escolha } : i,
  );
}

export interface FalhaDoArquivo {
  texto: string;
  // o servidor recusou o lugar escolhido (momento que saiu do cronograma...)
  lugarRecusado: boolean;
}

// Depois de uma rodada de envio, o lote que fica na tela são os arquivos que
// falharam, cada um com o motivo e com a marca que tinha. Lugar que o servidor
// recusou sai do arquivo: ele volta a "sem lugar escolhido", e a tela mostra
// para onde ele vai se a pessoa enviar de novo sem escolher outro.
// O arquivo que o envio nem tentou fica no lote como estava: é a foto barrada
// pelo limite da data de captura, que espera o lugar à mão (achado do CodeRabbit
// no PR #17).
export function loteQueSobrou<
  E,
  T extends { id: number; escolha: E | null; falha: string | null },
>(
  lote: T[],
  falhas: ReadonlyMap<number, FalhaDoArquivo>,
  tentados: ReadonlySet<number>,
): T[] {
  return lote
    .filter((i) => falhas.has(i.id) || !tentados.has(i.id))
    .map((i) => {
      const falha = falhas.get(i.id);
      return {
        ...i,
        escolha: falha?.lugarRecusado ? null : i.escolha,
        falha: falha?.texto ?? null,
      };
    });
}

// O que identifica um arquivo escolhido no computador: nome, tamanho e data
// de modificação. É o que o navegador entrega sem ler o conteúdo.
export interface ArquivoEscolhido {
  name: string;
  size: number;
  lastModified: number;
}

// Escolher arquivos de novo soma ao lote. O arquivo que já está nele (mesmo
// nome, tamanho e data de modificação) não entra repetido, e a tela diz qual.
// `repetidos` traz o nome de cada um que ficou de fora.
export function separarRepetidos<T extends ArquivoEscolhido>(
  noLote: ArquivoEscolhido[],
  escolhidos: T[],
): { novos: T[]; repetidos: string[] } {
  const chave = (a: ArquivoEscolhido) => JSON.stringify([a.name, a.size, a.lastModified]);
  const vistos = new Set(noLote.map(chave));
  const novos: T[] = [];
  const repetidos: string[] = [];
  for (const escolhido of escolhidos) {
    const c = chave(escolhido);
    if (vistos.has(c)) {
      repetidos.push(escolhido.name);
    } else {
      vistos.add(c);
      novos.push(escolhido);
    }
  }
  return { novos, repetidos };
}

// Os que já estavam ficam como estavam, com as marcas de lugar, e os novos
// entram no fim.
export function somarAoLote<T>(lote: T[], novos: T[]): T[] {
  return [...lote, ...novos];
}

export function tirarDoLote<T extends { id: number }>(itens: T[], id: number): T[] {
  return itens.filter((i) => i.id !== id);
}

// --- Andamento do envio (modal do lote) ---------------------------------
//
// A barra anda pelo TAMANHO dos arquivos, nunca pela quantidade: um vídeo de
// 300 MB não pode deixar a barra parada enquanto a contagem anda. O que conta
// é o original de cada arquivo da fila; "Preparando" e as derivadas não movem
// a barra, e o arquivo que falha anda o tamanho dele do mesmo jeito.

export function bytesDoLote(arquivos: { size: number }[]): number {
  return arquivos.reduce((soma, a) => soma + a.size, 0);
}

// `emCurso` são os arquivos em envio: o tamanho de cada um e a fração já enviada
// do original (0 enquanto prepara). O máximo nunca é 0, porque <progress max="0">
// é inválido e o navegador desenha a barra como indeterminada.
export function progressoDoEnvio(
  totalBytes: number,
  feitosBytes: number,
  emCurso: { bytes: number; fracao: number }[],
): { valor: number; maximo: number } {
  const bruto = emCurso.reduce(
    (soma, a) => soma + a.bytes * Math.min(Math.max(a.fracao, 0), 1),
    feitosBytes,
  );
  return {
    valor: Math.min(Math.max(bruto, 0), totalBytes),
    maximo: Math.max(totalBytes, 1),
  };
}

export function tituloDoEnvio(total: number): string {
  return `Enviando ${milhar(total)} ${total === 1 ? "arquivo" : "arquivos"}`;
}

export function contagemDoEnvio(terminados: number, total: number): string {
  return `${milhar(terminados)} de ${milhar(total)} ${total === 1 ? "arquivo" : "arquivos"}`;
}

// A linha dos arquivos em curso, em pedaços, porque só o nome encolhe. Sem porcentagem: a
// barra já mostra o andamento do lote, e esta linha existe para dizer QUAL arquivo segura a
// fila. É uma só, com o que está há mais tempo: três nomes trocando a cada segundo não
// dariam para ler.
export function linhaDosArquivosEmCurso(
  emCurso: Pick<ArquivoEmCurso, "nome" | "fase" | "deNovo">[],
): { verbo: string; nome: string; mais: string } | null {
  const nosLugares = emCurso.filter((a) => a.fase !== "na fila");
  // quem só espera a vez de gravar não segura ninguém
  const andando = nosLugares.filter((a) => a.fase !== "subiu");
  const daLinha =
    andando.find((a) => a.fase === "enviando") ?? andando[0] ?? nosLugares[0];
  if (daLinha === undefined) return null;
  const enviando = daLinha.deNovo ? "Enviando de novo" : "Enviando";
  return {
    verbo: daLinha.fase === "preparando" ? "Preparando" : enviando,
    nome: daLinha.nome,
    // conta também quem ainda se prepara: senão o número piscaria a cada foto
    mais: andando.length > 1 ? ` e mais ${andando.length - 1}` : "",
  };
}

// "Arquivo por arquivo" durante a pausa. Sem a porcentagem: ela prometeria continuar dali,
// e o arquivo pode recomeçar do zero.
export function linhasDaJanela<L extends { id: number; texto: string }>(
  linhas: L[],
  { pausa, emCurso }: Pick<EstadoDoEnvio, "pausa" | "emCurso">,
): L[] {
  if (pausa === null) return linhas;
  const parados = new Set(emCurso.filter((a) => a.fase !== "na fila").map((a) => a.id));
  return linhas.map((l) => (parados.has(l.id) ? { ...l, texto: "Pausado" } : l));
}

// A pausa: a causa e, embaixo, o que acontece depois. É o que a pessoa mais quer saber, e
// numa frase corrida ficaria no meio do texto.
export const TITULO_DA_PAUSA = "Envio pausado";

export function textoDaPausa({ causa, desde }: Pausa): { causa: string; depois: string } {
  if (causa === "login") {
    return {
      causa: "Seu login venceu.",
      depois: "Entre de novo em outra aba, e o envio continua sozinho.",
    };
  }
  const hora = horaDe(horaDoAparelho(new Date(desde)));
  const quando = `desde ${hora.startsWith("01") ? "a" : "as"} ${hora}`;
  return causa === "internet"
    ? {
        causa: `Sem internet ${quando}.`,
        depois: "O envio continua sozinho quando ela voltar.",
      }
    : {
        causa: `O site não responde ${quando}.`,
        depois: "O envio continua sozinho quando ele voltar.",
      };
}

// No lugar da contagem, quando a pessoa parou o envio. Sair da página, pelo Voltar, pelo link
// "Retiros" ou fechando a aba, e recarregar, que é a reação comum à internet que cai,
// esvaziam o lote sem o navegador perguntar nada.
export function textoDosQueFicaram(n: number): string {
  const quem = n === 1 ? "Ele continua" : `Os ${milhar(n)} continuam`;
  return `${quem} no lote até você sair desta página ou recarregar.`;
}

// Num envio parado, "Não enviados" valeria também para os que nem tentaram.
export const tituloDasFalhas = (falhas: number, ficaram: number): string =>
  ficaram > 0 ? `${milhar(falhas)} com erro` : "Não enviados";

// Com a janela do envio aberta, a aba do navegador diz o mesmo que o título dela: quem foi
// para outra aba vê ali que parou, ou que acabou.
export const nomeDaAba = (titulo: string): string =>
  `${titulo.replace(/\.$/, "")} | Grupo Recomeçar`;

// O motivo da falha sob o título "Não enviados": o começo da frase repetiria o
// título (DESIGN.md, "Copy e microtexto"), então sai. No cartão não há título
// nenhum, e lá a frase continua inteira.
const PREFIXO_NAO_ENVIADO = "Não enviado: ";

export function motivoNaLista(texto: string): string {
  if (!texto.startsWith(PREFIXO_NAO_ENVIADO)) return texto;
  const resto = texto.slice(PREFIXO_NAO_ENVIADO.length);
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

// Fechar a aba no meio do envio perde o resto do lote: o navegador já pergunta
// (beforeunload), e o modal diz o fato antes de a pessoa tentar.
export const AVISO_FECHAR_ABA = "Fechar esta aba interrompe o envio.";

// A resposta a quem usa o Voltar ou o Esc no meio do envio. Sem ela, o gesto pareceria
// quebrado, e a pessoa fecharia a aba, que é o que interrompe o envio.
export const SO_NO_FIM = "Só dá para sair quando o envio terminar.";

// O estado do lote enquanto o modal está aberto. Mora aqui, e não no
// componente, porque as transições são conta pura: a tela só guarda e mostra.
interface ArquivoDoEnvio {
  id: number;
  nome: string;
  bytes: number;
}

export interface ArquivoEmCurso extends ArquivoDoEnvio {
  // "na fila": voltou para ela no meio, e o que já tinha subido continua na barra
  fase: "preparando" | "enviando" | "subiu" | "na fila";
  fracao: number;
  // recomeçou do zero depois de já ter subido um pedaço
  deNovo: boolean;
}

interface FalhaNoModal {
  id: number;
  nome: string;
  texto: string;
}

export interface EstadoDoEnvio {
  // arquivos e bytes do lote inteiro, fixos desde o clique no botão
  total: number;
  totalBytes: number;
  // dos arquivos que já terminaram, enviados ou não
  terminados: number;
  feitosBytes: number;
  // os que estão em curso, do que entrou primeiro ao último
  emCurso: ArquivoEmCurso[];
  falhas: FalhaNoModal[];
  // a conexão caiu, e o lote espera por ela
  pausa: Pausa | null;
  // o que a barra e a contagem mostravam quando a pausa apareceu
  parada: { valor: number; terminados: number } | null;
  // A pessoa parou o envio: quantos não foram, com os que já tinham falhado.
  ficaram: number;
  // quantas vezes a pessoa tentou sair da página com o envio no meio
  tentativasDeSair: number;
  // a frase de fim do lote; enquanto é nula, o envio anda e o modal não fecha
  fim: string | null;
}

export function comecarEnvio(arquivos: { size: number }[]): EstadoDoEnvio {
  return {
    total: arquivos.length,
    totalBytes: bytesDoLote(arquivos),
    terminados: 0,
    feitosBytes: 0,
    emCurso: [],
    falhas: [],
    pausa: null,
    parada: null,
    ficaram: 0,
    tentativasDeSair: 0,
    fim: null,
  };
}

// Com o envio terminado, ou parado, sair é livre, e não há o que responder.
export function tentarSair(estado: EstadoDoEnvio): EstadoDoEnvio {
  if (estado.fim !== null) return estado;
  return { ...estado, tentativasDeSair: estado.tentativasDeSair + 1 };
}

export function andarArquivo(
  estado: EstadoDoEnvio,
  arquivo: ArquivoDoEnvio,
  andamento: Pick<ArquivoEmCurso, "fase" | "fracao" | "deNovo">,
): EstadoDoEnvio {
  const agora = { ...arquivo, ...andamento };
  const noLugar = estado.emCurso.some((a) => a.id === arquivo.id && a.fase !== "na fila");
  return {
    ...estado,
    emCurso: noLugar
      ? estado.emCurso.map((a) => (a.id === arquivo.id ? agora : a))
      : [...estado.emCurso.filter((a) => a.id !== arquivo.id), agora],
  };
}

// O arquivo foi para o fim da fila. O que ele já tinha andado só sai da barra quando ele
// recomeça: antes disso, nada na tela explicaria por que ela voltou.
export function largarArquivo(estado: EstadoDoEnvio, id: number): EstadoDoEnvio {
  return {
    ...estado,
    emCurso: estado.emCurso.map((a) => (a.id === id ? { ...a, fase: "na fila" } : a)),
  };
}

// Quando só o site cai, ou o login vence, o que já estava subindo para o bucket continua. A
// barra e a contagem ficam onde estavam, porque andariam embaixo de "Envio pausado", e vão de
// uma vez para o lugar certo quando a pausa acaba. A causa que muda no meio não as mexe.
export function pausarEnvio(estado: EstadoDoEnvio, pausa: Pausa): EstadoDoEnvio {
  const { valor, terminados } = andamentoNaJanela(estado);
  return { ...estado, pausa, parada: { valor, terminados } };
}

export function continuarEnvio(estado: EstadoDoEnvio): EstadoDoEnvio {
  return { ...estado, pausa: null, parada: null };
}

// O que a barra, o mascote e a contagem mostram agora.
export function andamentoNaJanela(estado: EstadoDoEnvio): {
  valor: number;
  maximo: number;
  terminados: number;
} {
  const { totalBytes, feitosBytes, emCurso, terminados, parada } = estado;
  return { ...progressoDoEnvio(totalBytes, feitosBytes, emCurso), terminados, ...parada };
}

// Arquivo que terminou, enviado ou não: a contagem e os bytes andam, e o
// arquivo sai de `emCurso`. É o que impede o tamanho dele de contar duas vezes
// na barra, uma em `feitosBytes` e outra na fração (achado do Gemini na revisão
// da tarefa do modal).
export function terminarArquivo(
  estado: EstadoDoEnvio,
  arquivo: ArquivoDoEnvio,
  resultado: { ok: boolean; texto: string },
): EstadoDoEnvio {
  return {
    ...estado,
    emCurso: estado.emCurso.filter((a) => a.id !== arquivo.id),
    terminados: estado.terminados + 1,
    feitosBytes: estado.feitosBytes + arquivo.bytes,
    falhas: resultado.ok
      ? estado.falhas
      : [...estado.falhas, { id: arquivo.id, nome: arquivo.nome, texto: resultado.texto }],
  };
}

// O lote acabou, ou a pessoa parou no meio: `parados` são os que não chegaram a terminar. Se ela
// parou, a barra fica onde a janela mostrava.
export function acabarEnvio(
  estado: EstadoDoEnvio,
  fim: string,
  parados: number,
): EstadoDoEnvio {
  const parou = parados > 0;
  return {
    ...continuarEnvio(estado),
    feitosBytes: parou ? andamentoNaJanela(estado).valor : estado.feitosBytes,
    emCurso: [],
    ficaram: parou ? parados + estado.falhas.length : 0,
    fim,
  };
}
