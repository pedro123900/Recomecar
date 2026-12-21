// Tela de upload: o que ela conta e diz antes, durante e depois do envio.
// Tudo função pura: a rota e o componente só chamam.
//
// Regra dos textos (DESIGN.md, "Copy e microtexto"): toda frase traz um fato,
// erro diz o que houve e o próximo passo, e nome de momento vai sem artigo.

import type { DiaDoRetiro } from "./galeria";
import { rotuloDoOrdinal, type LugarGravado, type RecusaLugar } from "./lugar";
import { dataHoraBr, milhar } from "./formato";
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

export function contarMidia(fotos: number, videos: number): string {
  const partes: string[] = [];
  if (fotos > 0) partes.push(`${milhar(fotos)} ${fotos === 1 ? "foto" : "fotos"}`);
  if (videos > 0) partes.push(`${milhar(videos)} ${videos === 1 ? "vídeo" : "vídeos"}`);
  return partes.join(" e ");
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
}

// Avisos antes de enviar. No automático contam o lote inteiro; no manual, só
// o que ficou sem marcar. O aviso de momentos simultâneos é da parte 2 do
// cronograma.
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
  return avisos;
}

export function textoResumo(arquivos: ArquivoDoLote[]): string {
  const total = arquivos.length;
  const validos = arquivos.filter((a) => !a.recusado);
  const fotos = validos.filter((a) => a.tipo === "foto").length;
  const recusados = total - validos.length;
  const paraEnviar =
    validos.length === 0
      ? "nenhum para enviar"
      : `${contarMidia(fotos, validos.length - fotos)} para enviar`;
  const fim =
    recusados === 0
      ? ""
      : `, ${milhar(recusados)} ${recusados === 1 ? "recusado" : "recusados"}`;
  return `${milhar(total)} ${total === 1 ? "arquivo escolhido" : "arquivos escolhidos"}: ${paraEnviar}${fim}.`;
}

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
// mão, que é o único caminho dessa foto. A hora que daria sai como a conta a
// devolveu, porque ano de cinco casas não tem forma brasileira.
export function textoRecusaLimite(
  nome: string,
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
  return `${nome} não entra: com o ajuste de ${textoDiferenca(minutos)} de ${camera}, a foto de ${dataHoraBr(lidaEm)} cairia em ${dataHoraBr(cairiaEm)}, ${limite}, que é o limite da data de captura. Escolha o lugar dela em Organizar manualmente.`;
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
  nome: string,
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
    nome,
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
      if (destino.motivo === "video") return "Vídeo sem lugar: Geral";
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
    case "servidor":
      return "Não enviado: o site não respondeu. Confira a internet: o arquivo fica no lote para enviar de novo.";
    case "video":
      return "Não enviado: o navegador não conseguiu abrir este vídeo. Converta para MP4 e escolha o arquivo de novo.";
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

// O gravar não devolveu destino (sem resposta, ou erro do banco), e a tela
// pediu o descartar, que confere no banco antes de apagar. Se o registro
// existe, a resposta do gravar é que se perdeu no caminho: o arquivo ENTROU,
// e o descartar devolve o destino dele. Dizer "não enviado" aqui faria a
// pessoa enviar de novo, e a mesma foto ficaria duas vezes no acervo.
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
// foram: o botão passa a dizer isso.
export function rotuloDoEnviar(n: number, deNovo: boolean): string {
  if (deNovo) {
    return n === 1
      ? "Enviar de novo o que falhou"
      : `Enviar de novo os ${milhar(n)} que falharam`;
  }
  return `Enviar ${milhar(n)} ${n === 1 ? "arquivo" : "arquivos"}`;
}

// m:ss para o cartão do vídeo. Vídeo sem duração conhecida (WebM gravado
// pelo navegador, por exemplo) não mostra duração.
export function formatarDuracaoDeVideo(segundos: number): string | null {
  if (!Number.isFinite(segundos) || segundos <= 0) return null;
  const total = Math.floor(segundos);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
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

export function textoRepetido(nome: string): string {
  return `${nome} já está no lote.`;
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

// `atual` é o arquivo em envio: o tamanho dele e a fração já enviada do
// original (0 enquanto prepara). O máximo nunca é 0, porque <progress max="0">
// é inválido e o navegador desenha a barra como indeterminada.
export function progressoDoEnvio(
  totalBytes: number,
  feitosBytes: number,
  atual: { bytes: number; fracao: number } | null,
): { valor: number; maximo: number } {
  const fracao = atual ? Math.min(Math.max(atual.fracao, 0), 1) : 0;
  const bruto = feitosBytes + (atual ? atual.bytes * fracao : 0);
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

// A linha do arquivo da vez. Sem porcentagem: a barra já mostra o andamento do
// lote, e esta linha existe para dizer QUAL arquivo segura a fila enquanto o
// navegador prepara as derivadas, quando a barra não anda.
export function textoDoArquivoDaVez(
  nome: string,
  fase: "preparando" | "enviando",
): string {
  return `${fase === "preparando" ? "Preparando" : "Enviando"}: ${nome}`;
}

// O motivo da falha sob o título "Não enviados": o começo da frase repetiria o
// título (DESIGN.md, "Copy e microtexto"), então sai. No cartão do modo manual
// não há título nenhum, e lá a frase continua inteira.
const PREFIXO_NAO_ENVIADO = "Não enviado: ";

export function motivoNaLista(texto: string): string {
  if (!texto.startsWith(PREFIXO_NAO_ENVIADO)) return texto;
  const resto = texto.slice(PREFIXO_NAO_ENVIADO.length);
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

// Fechar a aba no meio do envio perde o resto do lote: o navegador já pergunta
// (beforeunload), e o modal diz o fato antes de a pessoa tentar.
export const AVISO_FECHAR_ABA = "Fechar esta aba interrompe o envio.";

// O estado do lote enquanto o modal está aberto. Mora aqui, e não no
// componente, porque as transições são conta pura: a tela só guarda e mostra.
export interface ArquivoDaVez {
  nome: string;
  bytes: number;
  fase: "preparando" | "enviando";
  fracao: number;
}

export interface FalhaNoModal {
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
  atual: ArquivoDaVez | null;
  falhas: FalhaNoModal[];
  // a frase de fim do lote; enquanto é nula, o envio anda e o modal não fecha
  fim: string | null;
}

// Arquivo que terminou, enviado ou não: a contagem e os bytes andam, e o
// arquivo sai da vez. Tirar de `atual` é o que impede o tamanho dele de contar
// duas vezes na barra, uma em `feitosBytes` e outra na fração do arquivo da
// vez (achado do Gemini na revisão desta tarefa).
export function terminarArquivo(
  estado: EstadoDoEnvio,
  arquivo: { id: number; nome: string; bytes: number },
  resultado: { ok: boolean; texto: string },
): EstadoDoEnvio {
  return {
    ...estado,
    terminados: estado.terminados + 1,
    feitosBytes: estado.feitosBytes + arquivo.bytes,
    atual: null,
    falhas: resultado.ok
      ? estado.falhas
      : [...estado.falhas, { id: arquivo.id, nome: arquivo.nome, texto: resultado.texto }],
  };
}

// A lista "Não enviados" na tela é o par da frase do fim: as duas aparecem
// quando o modal fecha e saem juntas quando um lote novo é montado, porque aí
// o que falhou volta a ser arquivo à espera de envio, não resultado. No modo
// manual a lista não entra: o motivo fica no cartão de cada arquivo.
export function mostrarFalhasNaTela(tela: {
  modalAberto: boolean;
  fim: string | null;
  manual: boolean;
  falhas: unknown[];
}): boolean {
  return (
    !tela.modalAberto && tela.fim !== null && !tela.manual && tela.falhas.length > 0
  );
}

/**
 * O envio de um arquivo nunca derruba o lote: erro que nenhuma etapa do envio
 * previu vira falha deste arquivo, e o laço segue nos outros. Sem isto o lote
 * não publica fim, o modal fica travado sem botão nem Esc, e os arquivos que
 * faltavam somem do lote sem terem sido tentados, porque o fim do envio conta
 * a fila inteira como tentada.
 */
export async function semDerrubarOLote<R>(
  enviar: () => Promise<R>,
  seExplodir: R,
): Promise<R> {
  try {
    return await enviar();
  } catch {
    return seExplodir;
  }
}
