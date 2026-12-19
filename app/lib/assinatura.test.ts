import { describe, expect, test } from "vitest";
import {
  apagarNoR2,
  apagarOriginais,
  assinarPut,
  urlsDoArquivo,
} from "./assinatura.server";

// Credenciais FALSAS de teste — a assinatura é matemática local (SigV4),
// nenhuma chamada de rede acontece aqui.
const envFalso = {
  CF_ACCOUNT_ID: "conta123",
  R2_BUCKET: "recomecar-media",
  R2_ACCESS_KEY_ID: "AKfalso",
  R2_SECRET_ACCESS_KEY: "segredofalso",
} as unknown as Env;

describe("assinarPut", () => {
  test("URL aponta para a chave no endpoint do R2 e carrega assinatura SigV4", async () => {
    const url = new URL(
      await assinarPut(envFalso, "_teste/x/originais/A.jpg"),
    );
    expect(url.hostname).toBe("conta123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/recomecar-media/_teste/x/originais/A.jpg");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
  });

  test("chaves diferentes assinam diferente (a assinatura cobre o caminho)", async () => {
    const a = new URL(await assinarPut(envFalso, "_teste/x/originais/A.jpg"));
    const b = new URL(await assinarPut(envFalso, "_teste/x/originais/B.jpg"));
    expect(a.searchParams.get("X-Amz-Signature")).not.toBe(
      b.searchParams.get("X-Amz-Signature"),
    );
  });
});

describe("urlsDoArquivo: as três URLs de um arquivo, assinadas juntas", () => {
  const ORIGINAL = "_teste/x/originais/A.jpg";

  test("foto: original, thumb e media", async () => {
    const urls = await urlsDoArquivo(envFalso, ORIGINAL, "foto");
    expect(Object.keys(urls).sort()).toEqual(["media", "original", "thumb"]);
    expect(new URL(urls.original).pathname).toBe("/recomecar-media/_teste/x/originais/A.jpg");
    expect(new URL(urls.thumb).pathname).toBe("/recomecar-media/_teste/x/derivadas/A/thumb");
    expect(new URL(urls.media!).pathname).toBe("/recomecar-media/_teste/x/derivadas/A/media");
  });

  test("vídeo: original, thumb e poster", async () => {
    const urls = await urlsDoArquivo(envFalso, "_teste/x/originais/B.mp4", "video");
    expect(Object.keys(urls).sort()).toEqual(["original", "poster", "thumb"]);
    expect(new URL(urls.poster!).pathname).toBe("/recomecar-media/_teste/x/derivadas/B/poster");
  });
});

describe("apagarNoR2: DeleteObjects no endpoint S3, em lotes", () => {
  const chaves = (n: number) => Array.from({ length: n }, (_, i) => `_teste/x/k${i}`);
  const ok = () => new Response("<DeleteResult></DeleteResult>", { status: 200 });

  test("um lote: um POST assinado em /bucket?delete, com as chaves no corpo", async () => {
    const pedidos: { url: URL; metodo: string; assinatura: string | null; corpo: string }[] = [];
    const sobraram = await apagarNoR2(envFalso, chaves(3), async (pedido) => {
      pedidos.push({
        url: new URL(pedido.url),
        metodo: pedido.method,
        assinatura: pedido.headers.get("Authorization"),
        corpo: await pedido.text(),
      });
      return ok();
    });
    expect(sobraram).toEqual([]);
    expect(pedidos).toHaveLength(1);
    const { url, metodo, assinatura, corpo } = pedidos[0];
    expect(metodo).toBe("POST");
    expect(url.hostname).toBe("conta123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/recomecar-media");
    expect(url.searchParams.has("delete")).toBe(true);
    expect(assinatura).toContain("AWS4-HMAC-SHA256");
    expect(corpo).toContain("<Key>_teste/x/k0</Key>");
    expect(corpo).toContain("<Key>_teste/x/k2</Key>");
  });

  test("2.500 chaves: três chamadas", async () => {
    let chamadas = 0;
    const sobraram = await apagarNoR2(envFalso, chaves(2500), async () => {
      chamadas++;
      return ok();
    });
    expect(chamadas).toBe(3);
    expect(sobraram).toEqual([]);
  });

  test("erro numa chave: só ela sobra", async () => {
    const sobraram = await apagarNoR2(envFalso, chaves(3), async () =>
      new Response(
        "<DeleteResult><Error><Key>_teste/x/k1</Key><Code>InternalError</Code></Error></DeleteResult>",
        { status: 200 },
      ),
    );
    expect(sobraram).toEqual(["_teste/x/k1"]);
  });

  test("lote recusado (403) ou rede caída: o lote inteiro sobra, e os outros lotes seguem", async () => {
    let chamadas = 0;
    const sobraram = await apagarNoR2(envFalso, chaves(2001), async () => {
      chamadas++;
      if (chamadas === 1) return new Response("AccessDenied", { status: 403 });
      if (chamadas === 2) throw new Error("rede caiu");
      return ok();
    });
    expect(chamadas).toBe(3);
    expect(sobraram).toEqual(chaves(2000));
  });

  test("nenhuma chave: nenhuma chamada", async () => {
    let chamadas = 0;
    await apagarNoR2(envFalso, [], async () => {
      chamadas++;
      return ok();
    });
    expect(chamadas).toBe(0);
  });
});

describe("apagarOriginais: o apagar não sai do prefixo do ambiente", () => {
  const DE_TESTE = "_teste/99-recomecar/originais/01ARZ3NDEKTSV4RRFFQ69G5FAV.jpg";
  const DE_PRODUCAO = "retiros/77-sintetico/originais/01BX5ZZKBKACTAV9WEVGEMMVRZ.jpg";
  const ok = () => new Response("<DeleteResult></DeleteResult>", { status: 200 });

  test("original deste ambiente: sai com as três derivadas", async () => {
    const corpos: string[] = [];
    const sobraram = await apagarOriginais(envFalso, [DE_TESTE], "_teste", async (pedido) => {
      corpos.push(await pedido.text());
      return ok();
    });
    expect(sobraram).toEqual([]);
    expect(corpos).toHaveLength(1);
    expect(corpos[0]).toContain(`<Key>${DE_TESTE}</Key>`);
    expect(corpos[0]).toContain(
      "<Key>_teste/99-recomecar/derivadas/01ARZ3NDEKTSV4RRFFQ69G5FAV/thumb</Key>",
    );
  });

  test("original de outro ambiente: nenhum pedido ao R2 cita a chave, e ela volta na lista do que não saiu", async () => {
    const corpos: string[] = [];
    const sobraram = await apagarOriginais(
      envFalso,
      [DE_TESTE, DE_PRODUCAO],
      "_teste",
      async (pedido) => {
        corpos.push(await pedido.text());
        return ok();
      },
    );
    expect(corpos).toHaveLength(1);
    expect(corpos[0]).toContain(`<Key>${DE_TESTE}</Key>`);
    expect(corpos[0]).not.toContain("retiros/");
    expect(sobraram).toEqual([DE_PRODUCAO]);
  });

  test("só original de outro ambiente: nenhuma chamada ao R2", async () => {
    let chamadas = 0;
    const sobraram = await apagarOriginais(envFalso, [DE_PRODUCAO], "_teste", async () => {
      chamadas++;
      return ok();
    });
    expect(chamadas).toBe(0);
    expect(sobraram).toEqual([DE_PRODUCAO]);
  });
});
