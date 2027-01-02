import { describe, expect, test } from "vitest";
import {
  abrirCampos,
  juntarCampos,
  mandarCampos,
  relerCampos,
  responderCampos,
  type Campos,
} from "./campos";

const ERA = { nome: "Pipa azul", ordem: "1", cor: "" };

describe("juntarCampos: o que a pessoa pôs, com o que está no banco agora", () => {
  test("dado que ninguém mais mexeu, então fica o que ela pôs", () => {
    expect(juntarCampos({ ...ERA, ordem: "3" }, ERA, ERA)).toEqual({
      ficam: { ...ERA, ordem: "3" },
      choques: [],
      mexeuNeles: false,
      mudouONome: false,
    });
  });

  test("dado outro campo mudado pela outra pessoa, então ele fica como ela deixou", () => {
    const agora = { ...ERA, cor: "#43A047" };
    expect(juntarCampos({ ...ERA, ordem: "3" }, ERA, agora)).toEqual({
      ficam: { nome: "Pipa azul", ordem: "3", cor: "#43A047" },
      choques: [],
      mexeuNeles: false,
      mudouONome: false,
    });
  });

  test("dado o mesmo campo mudado pelas duas, então ele é choque", () => {
    const juntou = juntarCampos({ ...ERA, ordem: "3" }, ERA, { ...ERA, ordem: "2" });
    expect(juntou).toMatchObject({ choques: ["ordem"], mexeuNeles: true, mudouONome: false });
  });

  test("dado que as duas puseram a mesma coisa, então não há o que perguntar", () => {
    const igual = { ...ERA, ordem: "3" };
    expect(juntarCampos(igual, ERA, igual)).toMatchObject({ ficam: igual, choques: [] });
  });

  // o banco dá a um álbum novo o número do último excluído: o nome que mudou pode ser de outro
  test("dado o nome mudado pela outra, então pergunta mesmo que esta não tenha mexido nele", () => {
    const agora = { ...ERA, nome: "Papagaio" };
    const juntou = juntarCampos({ ...ERA, ordem: "3" }, ERA, agora, ["nome"]);
    expect(juntou).toMatchObject({ choques: ["nome"], mexeuNeles: false, mudouONome: true });
  });

  test("dado o nome que as duas puseram igual, então não pergunta", () => {
    const igual = { ...ERA, nome: "Papagaio" };
    expect(juntarCampos(igual, ERA, igual, ["nome"]).choques).toEqual([]);
  });
});

describe("relerCampos: a tela aberta quando chega o que está no banco", () => {
  const digitou = (campos: Campos<keyof typeof ERA>, mudou: Partial<typeof ERA>) => ({
    ...campos,
    valem: { ...campos.valem, ...mudou },
  });
  const aberta = abrirCampos(ERA);

  test("dado o campo em que ela não mexeu, então ele mostra o de agora", () => {
    const agora = { ...ERA, cor: "#43A047" };
    expect(relerCampos(aberta, agora)).toEqual(abrirCampos(agora));
  });

  test("dado o campo em que ela mexeu, então o digitado fica, e a tela ainda sabe o que mostrava", () => {
    const relida = relerCampos(digitou(aberta, { ordem: "3" }), { ...ERA, ordem: "2" });
    expect(relida).toEqual({
      valem: { ...ERA, ordem: "3" },
      // é por isto que o salvar seguinte pergunta
      eram: { ...ERA, ordem: "1" },
    });
  });

  test("dado que o digitado já é o que está no banco, então não há mais mudança", () => {
    const igual = { ...ERA, ordem: "3" };
    expect(relerCampos(digitou(aberta, { ordem: "3" }), igual)).toEqual(abrirCampos(igual));
  });

  test("dado que a tela já avisou, então o digitado fica, e salvar de novo confirma", () => {
    const agora = { ...ERA, ordem: "2" };
    const avisada = relerCampos(digitou(aberta, { ordem: "3" }), agora, "recusa");
    expect(avisada).toEqual({ valem: { ...ERA, ordem: "3" }, eram: agora });
    expect(juntarCampos(avisada.valem, avisada.eram, agora).choques).toEqual([]);
  });

  // é o que faz a tela contar, depois de salvar, o que a outra mudou nos outros campos
  test("dada a recusa que só trouxe um campo, então os outros continuam como estavam", () => {
    const digitados = digitou(aberta, { ordem: "3", cor: "#43A047" });
    expect(relerCampos(digitados, { ordem: "2" }, "recusa")).toEqual({
      valem: { nome: "Pipa azul", ordem: "3", cor: "#43A047" },
      eram: { nome: "Pipa azul", ordem: "2", cor: "" },
    });
  });

  describe("depois de salvar", () => {
    const clicouEmSalvar = (mudou: Partial<typeof ERA>) => mandarCampos(digitou(aberta, mudou));

    // o site apara o espaço e põe zero na ordem vazia
    test("dado o que o site guardou de outro jeito, então o campo mostra o que ficou", () => {
      const ficou = { ...ERA, nome: "Pipa anil", ordem: "0" };
      const salva = relerCampos(clicouEmSalvar({ nome: "Pipa anil ", ordem: "" }), ficou, "salvo");
      expect(salva).toEqual(abrirCampos(ficou));
      // a outra mudou o nome depois, e salvar outro campo não o traz de volta
      const daOutra = { ...ficou, nome: "Pipa da Bia" };
      expect(relerCampos(salva, daOutra)).toEqual(abrirCampos(daOutra));
    });

    test("dado o que a pessoa digitou enquanto o site não respondia, então fica", () => {
      const ficou = { ...ERA, nome: "Pipa anil" };
      const digitando = digitou(clicouEmSalvar({ nome: "Pipa anil " }), {
        nome: "Pipa anil grande",
        cor: "#43A047",
      });
      expect(relerCampos(digitando, ficou, "salvo")).toEqual({
        valem: { nome: "Pipa anil grande", ordem: "1", cor: "#43A047" },
        eram: ficou,
      });
    });

    test("dada a recusa, então nada do que ela digitou sai do campo", () => {
      const digitado = clicouEmSalvar({ nome: "Pipa anil ", ordem: "" });
      expect(relerCampos(digitado, {}, "recusa").valem).toEqual({ ...ERA, nome: "Pipa anil ", ordem: "" });
    });

    // ela desistiu do nome, e a outra pôs o mesmo: a linha pode já ser de outro álbum
    test("dada a recusa que não trouxe campo, então o que ela tinha mandado não conta como dela", () => {
      const recusada = responderCampos(clicouEmSalvar({ nome: "Pipa anil", ordem: "x" }), {
        erro: "A ordem é um número.",
        ficou: null,
      });
      expect(recusada.valem).toEqual({ ...ERA, nome: "Pipa anil", ordem: "x" });
      const agora = { ...ERA, nome: "Pipa anil" };
      const desistiu = digitou(recusada, { nome: ERA.nome, ordem: "9" });
      const { valem, eram } = relerCampos(desistiu, agora, "leitura", ["nome"]);
      expect(juntarCampos(valem, eram, agora, ["nome"]).choques).toEqual(["nome"]);
    });
  });

  // o banco dá a um álbum novo o número do último excluído, e a linha passa a ser dele
  describe("quando o nome muda com algo digitado na linha", () => {
    const papagaio = { nome: "Papagaio", ordem: "5", cor: "" };
    const choques = ({ valem, eram }: typeof aberta, agora: typeof ERA) =>
      juntarCampos(valem, eram, agora, ["nome"]).choques;

    test("então salvar pergunta, e depois confirma", () => {
      const relida = relerCampos(digitou(aberta, { ordem: "9" }), papagaio, "leitura", ["nome"]);
      expect(choques(relida, papagaio)).toContain("nome");
      const avisada = relerCampos(relida, papagaio, "recusa", ["nome"]);
      expect(avisada.valem).toEqual({ ...papagaio, ordem: "9" });
      expect(choques(avisada, papagaio)).toEqual([]);
    });

    test("dada a linha sem nada digitado, então ela só mostra o de agora", () => {
      expect(relerCampos(aberta, papagaio, "leitura", ["nome"])).toEqual(abrirCampos(papagaio));
    });

    const novoNome = { ...ERA, nome: "Pipa anil" };
    test("dado o nome que a própria pessoa salvou, então ele não vira pergunta", () => {
      const salvando = digitou(mandarCampos(digitou(aberta, { nome: "Pipa anil " })), { ordem: "9" });
      const relida = relerCampos(
        relerCampos(salvando, novoNome, "salvo", ["nome"]), novoNome, "leitura", ["nome"],
      );
      expect(relida).toEqual({ valem: { ...novoNome, ordem: "9" }, eram: novoNome });
      expect(choques(relida, novoNome)).toEqual([]);
    });

    // ela salvou outra linha em seguida: desta, a resposta se perdeu, e veio só a leitura
    test("dada a resposta que se perdeu, então também não", () => {
      const salvando = digitou(mandarCampos(digitou(aberta, { nome: "Pipa anil " })), { nome: "Pipa anil 2" });
      const relida = relerCampos(salvando, novoNome, "leitura", ["nome"]);
      expect(relida.valem.nome).toBe("Pipa anil 2");
      expect(choques(relida, novoNome)).toEqual([]);
    });
  });
});
