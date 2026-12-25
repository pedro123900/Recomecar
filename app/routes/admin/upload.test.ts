import { expect, test } from "vitest";
import { shouldRevalidate } from "./upload";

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
