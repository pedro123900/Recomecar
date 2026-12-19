// Tela de upload: o que ela conta e diz antes, durante e depois do envio.
// Tudo função pura: a rota e o componente só chamam.
//
// Regra dos textos (DESIGN.md, "Copy e microtexto"): toda frase traz um fato,
// erro diz o que houve e o próximo passo, e nome de momento vai sem artigo.

import type { DiaDoRetiro } from "./galeria";
import { rotuloDoOrdinal, type LugarGravado, type RecusaLugar } from "./lugar";

const KIB = 1024;
const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

// PUT único do R2: 5 GiB menos 5 MiB (página de limites do R2). Envio em
// partes fica fora; arquivo maior é recusado antes de enviar.
export const LIMITE_PUT_BYTES = 5 * GIB - 5 * MIB;

const milhar = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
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

// 'YYYY-MM-DD HH:MM:SS' -> '25/09/2099 20:14'
export function dataHoraBr(datetime: string): string {
  const [data, hora] = datetime.split(" ");
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano} ${hora.slice(0, 5)}`;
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
  | { tipo: "foto" };

const DE_NOVO = "Tente de novo pelo botão no fim da lista";
const SE_VOLTAR = "se o erro voltar, avise quem cuida do painel da Cloudflare";

export function textoFalha(falha: FalhaEnvio): string {
  switch (falha.tipo) {
    case "put":
      return falha.status === null
        ? "Não enviado: a conexão caiu durante o envio. Confira a internet e tente de novo pelo botão no fim da lista."
        : `Não enviado: o envio parou com erro ${falha.status}. ${DE_NOVO}; ${SE_VOLTAR}.`;
    case "banco":
      return `Não enviado: o banco recusou o registro. ${DE_NOVO}; ${SE_VOLTAR}.`;
    case "servidor":
      return "Não enviado: o site não respondeu. Confira a internet e tente de novo pelo botão no fim da lista.";
    case "video":
      return "Não enviado: o navegador não conseguiu abrir este vídeo. Converta para MP4 e escolha o arquivo de novo.";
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
export function loteQueSobrou<
  E,
  T extends { id: number; escolha: E | null; falha: string | null },
>(fila: T[], falhas: ReadonlyMap<number, FalhaDoArquivo>): T[] {
  return fila
    .filter((i) => falhas.has(i.id))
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
