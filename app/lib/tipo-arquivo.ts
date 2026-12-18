// Tipo do arquivo no upload. O navegador às vezes manda o tipo vazio (o
// Chrome no Windows faz isso com .HEIC): aí o tipo vem da extensão, só para
// os formatos que sabemos processar. Tipo preenchido nunca é reescrito.
// Não lemos os bytes para detectar HEIC: isso carregaria o conversor à toa.

const TIPO_POR_EXTENSAO: Record<string, string> = {
  heic: "image/heic",
  heif: "image/heic",
};

// Só chaves próprias do mapa: nome e tipo vêm de fora (o tipo, do corpo do
// POST), e "constructor" ou "__proto__" achariam o protótipo do objeto.
function consultar(
  mapa: Record<string, string>,
  chave: string,
): string | undefined {
  return Object.hasOwn(mapa, chave) ? mapa[chave] : undefined;
}

// Extensão como veio no nome (sem o ponto), ou null.
function extensao(nome: string): string | null {
  const m = /\.([^./\\]+)$/.exec(nome);
  return m ? m[1] : null;
}

export function tipoDoArquivo(nome: string, tipo: string): string {
  if (tipo !== "") return tipo;
  const ext = extensao(nome);
  return (ext && consultar(TIPO_POR_EXTENSAO, ext.toLowerCase())) || "";
}

export function mensagemTipoNaoSuportado(nome: string, tipo: string): string {
  const ext = extensao(nome);
  const descricao = tipo !== "" ? tipo : ext ? `.${ext}` : "sem extensão";
  return `Tipo não suportado: ${descricao} (${nome})`;
}

// Extensão da chave do original no R2 (o banco guarda só a chave). Tipo fora
// do mapa => null => recusado com aviso por arquivo.
const EXT_POR_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export function extensaoDoTipo(tipo: string): string | null {
  return consultar(EXT_POR_MIME, tipo) ?? null;
}

// HEIC/HEIF: o Chrome não decodifica; as derivadas saem do conversor.
export function ehHeic(tipo: string): boolean {
  return tipo === "image/heic" || tipo === "image/heif";
}
