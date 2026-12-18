import exifr, { fileParsers } from "exifr";

// --- HEIC: correção do exifr 7.1.3 (sem atualização desde 2022) ---
// O canHandle original recusa caixa ftyp maior que 50 bytes, e o iPhone 16
// Pro e o 17 Pro Max gravam 52 (marcas mif1 MiHB MiHA heix MiHE MiPr miaf
// heic tmap). Trocamos o parser registrado por uma subclasse com limite
// maior, sem mexer no node_modules.
const FTYP_MAXIMO = 1024;
const CABECALHO_CAIXA = 8; // tamanho (4) + tipo (4)
const MAXIMO_CAIXAS = 1000;

interface BufferViewExifr {
  byteLength: number;
  getUint16(offset: number): number;
  getString(offset: number, length: number): string;
}

// O exifr tipa o registro como Map<string, any>.
const HeicOriginal = fileParsers.get("heic") as any;

class HeicFtypGrande extends HeicOriginal {
  static canHandle(file: BufferViewExifr, firstTwoBytes: number): boolean {
    // ftyp começa com o tamanho em 4 bytes; os dois primeiros são 0.
    if (firstTwoBytes !== 0) return false;
    const ftyp = file.getUint16(2);
    if (ftyp > FTYP_MAXIMO) return false;
    const fim = Math.min(ftyp, file.byteLength);
    const marcas: string[] = [];
    for (let offset = 16; offset + 4 <= fim; offset += 4) {
      marcas.push(file.getString(offset, 4));
    }
    // heix (HEVC 10 bits) também é HEIC. mif1 sozinha não: é genérica de
    // HEIF e aparece em AVIF, que o exifr lê com parser próprio.
    return marcas.includes("heic") || marcas.includes("heix");
  }

  // O parse() original anda de caixa em caixa até achar a meta e entra em
  // laço infinito com caixa de tamanho 0 (no padrão ISO, "vai até o fim do
  // arquivo" — câmeras gravam mdat assim) ou com zeros lidos além do fim.
  // Leitura travada para o lote inteiro em silêncio: aqui o caminho até a
  // meta é conferido antes, e sem meta a foto sai sem data (Geral).
  async parse(): Promise<void> {
    const tamanho: number = this.file.size ?? this.file.byteLength;
    let offset: number = this.file.getUint32(0); // fim do ftyp
    for (let n = 0; n < MAXIMO_CAIXAS; n++) {
      if (offset + CABECALHO_CAIXA > tamanho) return;
      await this.file.ensureChunk(offset, 16);
      const caixa = this.parseBoxHead(offset);
      // Mesmo caminho que o parse() original vai refazer até a meta.
      if (caixa.kind === "meta") return super.parse();
      if (caixa.length < CABECALHO_CAIXA) return;
      offset += caixa.length;
    }
  }
}

fileParsers.set("heic", HeicFtypGrande);

export interface MetadadosExif {
  capturadaEm: string | null;
  marca: string | null;
  modelo: string | null;
  serial: string | null;
}

// Câmera com relógio nunca configurado grava 0000:00:00, que o exifr entrega
// como uma Date VÁLIDA de 30/11/1899: lixo de relógio, não data de captura.
// Data errada mas plausível continua gravada — essa a tela de ajuste de
// relógio corrige.
const ANO_MINIMO_EXIF = 1970;

// Date do exifr => 'YYYY-MM-DD HH:MM:SS' (relógio de parede; EXIF não tem
// fuso e o cronograma também não). Qualquer outra coisa => null.
export function formatarDataExif(data: unknown): string | null {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) return null;
  // O corte é pelo ANO DO RELÓGIO DE PAREDE, o mesmo que formatamos abaixo,
  // nunca pelo timestamp: em fuso positivo 01/01/1970 00:00 local tem
  // timestamp negativo e seria descartado por engano.
  if (data.getFullYear() < ANO_MINIMO_EXIF) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())} ` +
    `${p(data.getHours())}:${p(data.getMinutes())}:${p(data.getSeconds())}`
  );
}

const texto = (v: unknown) => {
  const t = v == null ? "" : String(v).trim();
  return t === "" ? null : t;
};

// Sem EXIF utilizável => tudo null => a foto cai em "Geral".
// capturada_em NUNCA vem de mtime/lastModified (regra do schema).
export async function lerExif(
  arquivo: Blob | ArrayBuffer | Uint8Array,
): Promise<MetadadosExif> {
  try {
    // 0xA431 (BodySerialNumber no padrão EXIF) sai do exifr como
    // "SerialNumber"; aceitamos os dois nomes por robustez entre versões.
    const dados = await exifr.parse(arquivo, [
      "DateTimeOriginal",
      "Make",
      "Model",
      "SerialNumber",
      "BodySerialNumber",
    ]);
    return {
      capturadaEm: formatarDataExif(dados?.DateTimeOriginal),
      marca: texto(dados?.Make),
      modelo: texto(dados?.Model),
      serial: texto(dados?.SerialNumber ?? dados?.BodySerialNumber),
    };
  } catch {
    return { capturadaEm: null, marca: null, modelo: null, serial: null };
  }
}
