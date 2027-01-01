import { expect, onTestFinished, test, vi } from "vitest";
import { clientLoader, shouldRevalidate } from "./upload";

// A rota só repassa os endereços à conta de app/lib/abas-do-upload.ts: aqui se prova a
// ligação, que a conta sozinha não vê.
const ler = (de: string, para: string, defaultShouldRevalidate = true) =>
  shouldRevalidate({
    currentUrl: new URL(`https://site.teste/admin/retiros/99-teste/upload${de}`),
    nextUrl: new URL(`https://site.teste/admin/retiros/99-teste/upload${para}`),
    defaultShouldRevalidate,
  } as Parameters<typeof shouldRevalidate>[0]);

test("trocar de aba não lê o acervo, e filtrar lê", () => {
  expect(ler("?aba=edicao", "?aba=enviar")).toBe(false);
  expect(ler("?aba=edicao", "?aba=edicao&dia=dia-2")).toBe(true);
  expect(ler("?aba=edicao", "?aba=edicao&dia=dia-2", false)).toBe(false);
});

const lerNaTela = (serverLoader: () => Promise<unknown>, signal?: AbortSignal) =>
  clientLoader({
    request: new Request("https://site.teste/admin/retiros/99-teste/upload?aba=edicao", {
      signal,
    }),
    params: { edicao: "99-teste" },
    serverLoader,
  } as unknown as Parameters<typeof clientLoader>[0]);

test("sem resposta do site, a tela fica com a última lista, também com a que veio com a página", async () => {
  // é o hydrate que faz a leitura da página passar por aqui
  expect(clientLoader.hydrate).toBe(true);
  const LIDA = { acervo: ["foto 1"] };
  const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
  await expect(lerNaTela(async () => LIDA)).resolves.toEqual({ ...LIDA, atraso: null });
  await expect(lerNaTela(semRede)).resolves.toMatchObject({ ...LIDA, atraso: { falta: null } });
  // a que a pessoa largou no meio, para pedir outra, não é o site que ficou sem responder
  await expect(lerNaTela(semRede, AbortSignal.abort())).rejects.toThrow("Failed to fetch");
});

test("sem resposta do site, a tela pergunta se foi o login, no endereço das ações desta edição", async () => {
  const buscar = vi.fn(async () => new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", buscar);
  onTestFinished(() => void vi.unstubAllGlobals());
  await lerNaTela(async () => ({ acervo: [] }));
  const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
  await expect(lerNaTela(semRede)).resolves.toMatchObject({ atraso: { login: true } });
  expect(buscar).toHaveBeenCalledExactlyOnceWith(
    "/admin/retiros/99-teste/upload/acao",
    expect.anything(),
  );
});
