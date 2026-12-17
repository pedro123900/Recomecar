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
