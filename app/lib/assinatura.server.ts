import { AwsClient } from "aws4fetch";
import {
  MAX_CHAVES_POR_LOTE,
  chavesParaApagar,
  chavesQueSobraram,
  corpoDeleteObjects,
  dividirEmLotes,
  separarPorPrefixo,
} from "./apagar";
import { chavesDerivadas } from "./chaves-r2";

// Em dev, TODO objeto vai para o prefixo _teste do bucket real — nunca
// retiros/ (regra do Pedro: resíduo de teste fica isolado e visível).
// Produção (deploy) usa retiros/.
export function prefixoR2(): string {
  return import.meta.env.DEV ? "_teste" : "retiros";
}

function clienteS3(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
}

function enderecoDoBucket(env: Env): string {
  return `https://${env.CF_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}`;
}

// URL assinada de PUT (SigV4, assinatura na query) para o endpoint S3 do R2.
// A assinatura é matemática local com as credenciais do token — o navegador
// faz o PUT direto no R2, sem passar o arquivo pelo Worker.
export async function assinarPut(
  env: Env,
  chave: string,
  expiraEmSegundos = 900,
): Promise<string> {
  const url = new URL(`${enderecoDoBucket(env)}/${chave}`);
  url.searchParams.set("X-Amz-Expires", String(expiraEmSegundos));
  const assinada = await clienteS3(env).sign(new Request(url, { method: "PUT" }), {
    aws: { signQuery: true },
  });
  return assinada.url;
}


// As três URLs de um arquivo, assinadas juntas logo antes do envio dele: o
// original, a thumb e a media (foto) ou o poster (vídeo). Assinar o lote
// inteiro de uma vez fazia os últimos arquivos de um lote longo perderem a
// validade (15 minutos) antes de chegarem ao PUT.
export async function urlsDoArquivo(
  env: Env,
  chaveDoOriginal: string,
  tipo: "foto" | "video",
): Promise<{ original: string; thumb: string; media?: string; poster?: string }> {
  const derivadas = chavesDerivadas(chaveDoOriginal);
  return {
    original: await assinarPut(env, chaveDoOriginal),
    thumb: await assinarPut(env, derivadas.thumb),
    ...(tipo === "video"
      ? { poster: await assinarPut(env, derivadas.poster) }
      : { media: await assinarPut(env, derivadas.media) }),
  };
}

// Apaga objetos pelo endpoint S3 (DeleteObjects), o mesmo das URLs assinadas.
// Em dev o binding MEDIA é local e não alcança o bucket de verdade; por aqui
// o apagar é o mesmo em dev e em produção. Um fetch por lote de até 1000
// chaves (o plano Free dos Workers dá 50 subrequisições por invocação).
// Devolve as chaves que NÃO saíram; chave que não existe não é erro no R2.
export async function apagarNoR2(
  env: Env,
  chaves: string[],
  buscar: (pedido: Request) => Promise<Response> = (pedido) => fetch(pedido),
): Promise<string[]> {
  const cliente = clienteS3(env);
  const sobraram: string[] = [];
  for (const lote of dividirEmLotes(chaves, MAX_CHAVES_POR_LOTE)) {
    try {
      const pedido = await cliente.sign(`${enderecoDoBucket(env)}?delete`, {
        method: "POST",
        headers: { "Content-Type": "application/xml" },
        body: corpoDeleteObjects(lote),
      });
      const resposta = await buscar(pedido);
      sobraram.push(
        ...chavesQueSobraram(resposta.status, await resposta.text(), lote),
      );
    } catch {
      sobraram.push(...lote);
    }
  }
  return sobraram;
}

// Apaga do R2 o original e as derivadas de cada foto, só sob o prefixo deste
// ambiente (separarPorPrefixo, em apagar.ts). Devolve o que NÃO saiu: as
// chaves que o R2 não apagou e os originais de fora do prefixo, em que o
// apagar não toca.
export async function apagarOriginais(
  env: Env,
  originais: string[],
  prefixo: string,
  buscar?: (pedido: Request) => Promise<Response>,
): Promise<string[]> {
  const { dentro, fora } = separarPorPrefixo(originais, prefixo);
  return [...fora, ...(await apagarNoR2(env, chavesParaApagar(dentro), buscar))];
}
