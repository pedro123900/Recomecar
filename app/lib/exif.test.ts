import { describe, expect, test } from "vitest";
// @ts-expect-error piexifjs não tem tipos; devDependency só para fabricar fixture
import piexif from "piexifjs";
import { formatarDataExif, lerExif } from "./exif";

// EXIF 100% sintético — nenhum conteúdo real. 1x1 JPEG válido em base64.
const JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a" +
  "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA" +
  "AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";

const jpegPuro = () => Uint8Array.from(atob(JPEG_BASE64), (c) => c.charCodeAt(0));

function jpegComExif(dataOriginal = "2099:01:01 20:15:00"): Uint8Array {
  const exif = piexif.dump({
    "0th": {
      [piexif.ImageIFD.Make]: "MarcaTeste",
      [piexif.ImageIFD.Model]: "ModeloTeste",
    },
    Exif: {
      [piexif.ExifIFD.DateTimeOriginal]: dataOriginal,
      [piexif.ExifIFD.BodySerialNumber]: "SN123",
    },
  });
  const comExif = piexif.insert(exif, atob(JPEG_BASE64));
  return Uint8Array.from(comExif, (c: string) => c.charCodeAt(0));
}

// --- HEIC sintético (ISO BMFF montado à mão; nenhum conteúdo real) ---

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function juntar(...partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const saida = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    saida.set(p, pos);
    pos += p.length;
  }
  return saida;
}

function u16(n: number) {
  return Uint8Array.of(n >> 8, n & 0xff);
}

function u32(n: number) {
  return Uint8Array.of(n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
}

// Caixa ISO: tamanho (4) + tipo (4) + conteúdo.
const caixa = (tipo: string, ...conteudo: Uint8Array[]) => {
  const corpo = juntar(...conteudo);
  return juntar(u32(8 + corpo.length), ascii(tipo), corpo);
};

// ftyp = 8 de cabeçalho + marca principal (4) + versão (4) + 4 por marca
// compatível. 9 marcas => 52 bytes (iPhone 16 Pro / 17 Pro Max); 4 => 32.
const MARCAS_52 = ["mif1", "MiHB", "MiHA", "heix", "MiHE", "MiPr", "miaf", "heic", "tmap"];
const MARCAS_32 = ["mif1", "MiHE", "miaf", "heic"];

// Marca principal "heic" quando a lista a tem; senão, a primeira da lista
// (assim o arquivo sem heic não a traz em lugar nenhum).
const ftyp = (marcas: string[]) =>
  caixa(
    "ftyp",
    ascii(marcas.includes("heic") ? "heic" : marcas[0]),
    u32(0),
    ...marcas.map(ascii),
  );

function heicSintetico(
  marcas: string[],
  dataOriginal = "2099:01:01 20:15:00",
  antesDaMeta: Uint8Array = new Uint8Array(0),
): Uint8Array {
  const exif = piexif.dump({
    "0th": {
      [piexif.ImageIFD.Make]: "MarcaTeste",
      [piexif.ImageIFD.Model]: "ModeloTeste",
    },
    Exif: {
      [piexif.ExifIFD.DateTimeOriginal]: dataOriginal,
      [piexif.ExifIFD.BodySerialNumber]: "SN123",
    },
  });
  // Item Exif do HEIF: uint32 com o tamanho do prefixo ("Exif\0\0" = 6) e a
  // saída do piexif, que já começa com esse prefixo.
  const itemExif = juntar(u32(6), ascii(exif));
  const cabecalho = ftyp(marcas);
  const montarMeta = (offsetExif: number) =>
    caixa(
      "meta",
      u32(0), // versão + flags (caixa "full")
      caixa(
        "iinf",
        u32(0),
        u16(1), // 1 item
        // infe versão 2: item_ID, protection_index, item_type, item_name
        caixa("infe", u32(0x02000000), u16(1), u16(0), ascii("Exif"), Uint8Array.of(0)),
      ),
      caixa(
        "iloc",
        u32(0), // versão 0
        Uint8Array.of(0x44, 0x00), // offset e tamanho de 4 bytes; sem base
        u16(1), // 1 item
        u16(1), // item_ID
        u16(0), // data_reference_index
        u16(1), // 1 extent
        u32(offsetExif),
        u32(itemExif.length),
      ),
    );
  // O offset do item depende do tamanho da meta, que não depende do offset.
  const tamanhoMeta = montarMeta(0).length;
  const offsetExif =
    cabecalho.length + antesDaMeta.length + tamanhoMeta + 8; // + cabeçalho do mdat
  return juntar(
    cabecalho,
    antesDaMeta,
    montarMeta(offsetExif),
    caixa("mdat", itemExif),
  );
}

describe("formatarDataExif", () => {
  test("Date vira o formato canônico, relógio de parede", () => {
    expect(formatarDataExif(new Date(2099, 0, 1, 20, 15, 0))).toBe(
      "2099-01-01 20:15:00",
    );
  });

  // Câmera com relógio nunca configurado grava 0000:00:00, que o exifr
  // entrega como uma Date VÁLIDA de 30/11/1899 — não é data de captura.
  test("EXIF zerado (30/11/1899, relógio nunca configurado) vira null", () => {
    expect(formatarDataExif(new Date(1899, 10, 30, 0, 0, 0))).toBeNull();
  });

  test("31/12/1969 23:59:59 vira null (antes de 1970)", () => {
    expect(formatarDataExif(new Date(1969, 11, 31, 23, 59, 59))).toBeNull();
  });

  test("01/01/1970 00:00:00 continua gravada (a fronteira do corte)", () => {
    expect(formatarDataExif(new Date(1970, 0, 1, 0, 0, 0))).toBe(
      "1970-01-01 00:00:00",
    );
  });

  // Relógio errado mas plausível (um ano antes do retiro) continua gravado: a
  // tela de ajuste de relógio corrige essa; 1899 ela não teria como corrigir.
  test("data errada mas plausível continua gravada", () => {
    expect(formatarDataExif(new Date(2098, 8, 26, 20, 15, 0))).toBe(
      "2098-09-26 20:15:00",
    );
  });

  test("não-Date e Date inválida viram null", () => {
    expect(formatarDataExif(undefined)).toBeNull();
    expect(formatarDataExif("2099:01:01")).toBeNull();
    expect(formatarDataExif(new Date("lixo"))).toBeNull();
  });
});

describe("lerExif", () => {
  test("JPEG com EXIF sintético: data canônica + aparelho", async () => {
    const m = await lerExif(jpegComExif());
    expect(m.capturadaEm).toBe("2099-01-01 20:15:00");
    expect(m.marca).toBe("MarcaTeste");
    expect(m.modelo).toBe("ModeloTeste");
    expect(m.serial).toBe("SN123");
  });

  test("DateTimeOriginal zerado: sem data, mas com aparelho", async () => {
    const m = await lerExif(jpegComExif("0000:00:00 00:00:00"));
    expect(m.capturadaEm).toBeNull();
    expect(m.marca).toBe("MarcaTeste");
    expect(m.modelo).toBe("ModeloTeste");
    expect(m.serial).toBe("SN123");
  });

  // O exifr 7.1.3 recusa ftyp maior que 50 bytes; o iPhone 16 Pro e o 17 Pro
  // Max gravam 52.
  test("HEIC com ftyp de 52 bytes: data canônica + aparelho", async () => {
    const m = await lerExif(heicSintetico(MARCAS_52));
    expect(m.capturadaEm).toBe("2099-01-01 20:15:00");
    expect(m.marca).toBe("MarcaTeste");
    expect(m.modelo).toBe("ModeloTeste");
    expect(m.serial).toBe("SN123");
  });

  // heix é marca HEIF válida (HEVC 10 bits); arquivo pode trazê-la sem heic.
  test("HEIC com marcas mif1 e heix, sem heic, é lido", async () => {
    const m = await lerExif(heicSintetico(["mif1", "heix"]));
    expect(m.capturadaEm).toBe("2099-01-01 20:15:00");
    expect(m.marca).toBe("MarcaTeste");
    expect(m.modelo).toBe("ModeloTeste");
  });

  // mif1 é genérica de HEIF e também aparece em AVIF (parser próprio).
  test("HEIF só com a marca mif1 não é tratado como HEIC", async () => {
    expect(await lerExif(heicSintetico(["mif1", "miaf"]))).toEqual({
      capturadaEm: null,
      marca: null,
      modelo: null,
      serial: null,
    });
  });

  // Não-regressão: o exifr original já lia esse; a subclasse não pode perder.
  test("HEIC com ftyp de até 50 bytes continua sendo lido", async () => {
    const m = await lerExif(heicSintetico(MARCAS_32));
    expect(m.capturadaEm).toBe("2099-01-01 20:15:00");
    expect(m.marca).toBe("MarcaTeste");
    expect(m.modelo).toBe("ModeloTeste");
  });

  // Caixa válida entre o ftyp e a meta: o caminho até a meta avança por ela.
  const FREE = caixa("free", new Uint8Array(8));

  test("HEIC com caixa entre o ftyp e a meta continua sendo lido", async () => {
    const m = await lerExif(
      heicSintetico(MARCAS_52, "2099:01:01 20:15:00", FREE),
    );
    expect(m.capturadaEm).toBe("2099-01-01 20:15:00");
    expect(m.modelo).toBe("ModeloTeste");
  });

  // O parse() do exifr 7.1.3 anda de caixa em caixa até achar a meta; caixa
  // de tamanho 0 ("vai até o fim do arquivo") não avança e o laço não termina.
  // Vermelho medido fora do repositório (exifr 7.1.3 em Node, HEIC sintético
  // sem meta: preso até ser morto) — não rodado aqui de propósito. O
  // tempo-limite só derruba a regressão se ela devolver o controle ao event
  // loop; o laço medido não devolve.
  const SEM_META = {
    "só o ftyp (52)": ftyp(MARCAS_52),
    "ftyp (52) + caixa de tamanho 0": juntar(
      ftyp(MARCAS_52),
      u32(0),
      ascii("mdat"),
      new Uint8Array(16),
    ),
    "ftyp (52) + caixa válida, fim sem meta": juntar(ftyp(MARCAS_52), FREE),
    "ftyp (32) + caixa de tamanho 0": juntar(
      ftyp(MARCAS_32),
      u32(0),
      ascii("mdat"),
      new Uint8Array(16),
    ),
  };
  test.for(Object.entries(SEM_META))(
    "HEIC sem a caixa meta (%s): tudo null, sem travar",
    { timeout: 5000 },
    async ([, bytes]) => {
      expect(await lerExif(bytes)).toEqual({
        capturadaEm: null,
        marca: null,
        modelo: null,
        serial: null,
      });
    },
  );

  test("bytes sem EXIF: tudo null (Geral) — nunca mtime", async () => {
    const m = await lerExif(jpegPuro());
    expect(m).toEqual({
      capturadaEm: null,
      marca: null,
      modelo: null,
      serial: null,
    });
  });
});
