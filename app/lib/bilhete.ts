// Bilhete do upload: a assinatura sela a chave do original, o retiro, o tipo
// e o lugar já conferido; o gravar só aceita o que abrir com o selo certo.
// Assim a chave gravada no banco é sempre uma que o servidor gerou (o apagar
// confia nela), e o dia de um momento chega ao gravar sem passar pela
// confiança no navegador, mesmo que o momento tenha sumido no meio do envio.
//
// Formato: base64(JSON) + "." + base64(HMAC-SHA256 do JSON). A chave do HMAC
// é derivada do segredo com um rótulo fixo: o segredo do R2 nunca assina o
// bilhete diretamente, e um selo daqui não vale como assinatura de outra coisa.

import { ehOrdinal, type LugarManual } from "./lugar";

export interface Bilhete {
  chave: string;
  retiroId: number;
  tipo: "foto" | "video";
  lugar: LugarManual | null;
}

const ROTULO = "recomecar:bilhete-upload:v1";
const HMAC = { name: "HMAC", hash: "SHA-256" } as const;
const codificador = new TextEncoder();

function paraBase64(bytes: Uint8Array): string {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario);
}

function deBase64(texto: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binario = atob(texto);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function chaveDoSelo(segredo: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    codificador.encode(segredo),
    HMAC,
    false,
    ["sign"],
  );
  const derivada = await crypto.subtle.sign(HMAC, base, codificador.encode(ROTULO));
  return crypto.subtle.importKey("raw", derivada, HMAC, false, ["sign", "verify"]);
}

export async function selarBilhete(
  segredo: string,
  bilhete: Bilhete,
): Promise<string> {
  // ordem fixa das chaves: o selo é sobre este texto exato
  const corpo = codificador.encode(
    JSON.stringify({
      chave: bilhete.chave,
      retiroId: bilhete.retiroId,
      tipo: bilhete.tipo,
      lugar: bilhete.lugar,
    }),
  );
  const selo = await crypto.subtle.sign(HMAC, await chaveDoSelo(segredo), corpo);
  return `${paraBase64(corpo)}.${paraBase64(new Uint8Array(selo))}`;
}

function ehLugar(valor: unknown): valor is LugarManual | null {
  if (valor === null) return true;
  if (typeof valor !== "object") return false;
  const { momentoId, dia } = valor as { momentoId?: unknown; dia?: unknown };
  const idValido =
    momentoId === null ||
    (typeof momentoId === "number" && Number.isInteger(momentoId) && momentoId > 0);
  return idValido && ehOrdinal(dia);
}

// Devolve o bilhete só se o selo confere e o retiro é o da rota. Qualquer
// outra coisa (texto solto, selo de outro segredo, retiro trocado) é null.
export async function abrirBilhete(
  segredo: string,
  texto: unknown,
  retiroId: number,
): Promise<Bilhete | null> {
  if (typeof texto !== "string") return null;
  const partes = texto.split(".");
  if (partes.length !== 2) return null;
  const corpo = deBase64(partes[0]);
  const selo = deBase64(partes[1]);
  if (!corpo || !selo) return null;
  const confere = await crypto.subtle.verify(
    HMAC,
    await chaveDoSelo(segredo),
    selo,
    corpo,
  );
  if (!confere) return null;
  let dados: Partial<Bilhete>;
  try {
    dados = JSON.parse(new TextDecoder().decode(corpo));
  } catch {
    return null;
  }
  if (
    typeof dados.chave !== "string" ||
    dados.retiroId !== retiroId ||
    (dados.tipo !== "foto" && dados.tipo !== "video") ||
    !ehLugar(dados.lugar)
  ) {
    return null;
  }
  return {
    chave: dados.chave,
    retiroId: dados.retiroId,
    tipo: dados.tipo,
    lugar: dados.lugar,
  };
}
