import { describe, expect, test } from "vitest";
import { abrirBilhete, selarBilhete, type Bilhete } from "./bilhete";

const SEGREDO = "segredo-sintetico-de-teste";
const BILHETE: Bilhete = {
  chave: "_teste/99-recomecar/originais/01JABCDEFGHJKMNPQRSTVWXYZ0.jpg",
  retiroId: 7,
  tipo: "foto",
  lugar: { momentoId: 3, dia: "dia-2" },
};

describe("bilhete do upload: o gravar só aceita o que a assinatura selou", () => {
  test("bilhete selado abre com a mesma chave e o mesmo lugar", async () => {
    const selado = await selarBilhete(SEGREDO, BILHETE);
    expect(await abrirBilhete(SEGREDO, selado, 7)).toEqual(BILHETE);
  });

  test("bilhete sem lugar (arquivo que segue o motor) abre com lugar nulo", async () => {
    const semLugar = { ...BILHETE, lugar: null };
    const selado = await selarBilhete(SEGREDO, semLugar);
    expect(await abrirBilhete(SEGREDO, selado, 7)).toEqual(semLugar);
  });

  test("bilhete com a chave ou o lugar trocados é recusado", async () => {
    const selado = await selarBilhete(SEGREDO, BILHETE);
    const [corpo, selo] = selado.split(".");
    const adulterar = (mudanca: Partial<Bilhete>) => {
      const dados = { ...JSON.parse(atob(corpo)), ...mudanca };
      return `${btoa(JSON.stringify(dados))}.${selo}`;
    };
    expect(
      await abrirBilhete(
        SEGREDO,
        adulterar({ chave: "retiros/9-recomecar/originais/X.jpg" }),
        7,
      ),
    ).toBeNull();
    expect(
      await abrirBilhete(
        SEGREDO,
        adulterar({ lugar: { momentoId: 4, dia: "dia-2" } }),
        7,
      ),
    ).toBeNull();
  });

  test("bilhete de outro retiro é recusado", async () => {
    const selado = await selarBilhete(SEGREDO, BILHETE);
    expect(await abrirBilhete(SEGREDO, selado, 8)).toBeNull();
  });

  test("bilhete selado com outro segredo é recusado", async () => {
    const selado = await selarBilhete("outro-segredo", BILHETE);
    expect(await abrirBilhete(SEGREDO, selado, 7)).toBeNull();
  });

  test("texto que não é bilhete é recusado sem erro", async () => {
    for (const lixo of [null, undefined, 42, "", "abc", "a.b", "a.b.c", {}]) {
      expect(await abrirBilhete(SEGREDO, lixo, 7)).toBeNull();
    }
  });
});
