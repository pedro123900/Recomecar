import { describe, expect, test } from "vitest";
import {
  camposDaEdicao,
  type EdicaoLida,
  lerCamposDaEdicao,
  marcaDaEdicao,
  oQueMudouNaEdicao,
  perguntaDaEdicao,
  recusaDaEdicao,
  recusaDoEndereco,
} from "./edicoes";

const EDICAO: EdicaoLida = {
  id: 1,
  serie: "Recomeçar",
  numero: 97,
  slug: "97-recomecar",
  titulo: "97 de teste",
  data_pre: "2099-05-02",
  data_dia1: "2099-05-08",
  data_dia2: "2099-05-09",
  data_dia3: "2099-05-10",
  padroeiro_nome: null,
  padroeiro_invocacao: null,
  link_drive: null,
  publicado: 0,
  momentos: 30,
  eventos: 2,
  albuns: 3,
  tem_foto: 0,
};
const CAMPOS = camposDaEdicao(EDICAO);
const formulario = (campos: Record<string, string>) => {
  const form = new FormData();
  for (const [nome, valor] of Object.entries(campos)) form.append(nome, valor);
  return form;
};

describe("lerCamposDaEdicao: o formulário na mesma forma do que está no banco", () => {
  test("dado o que a tela mostrava, sem mudança, então sai igual ao do banco", () => {
    const { publicado, ...resto } = CAMPOS;
    expect(publicado).toBe("0");
    expect(lerCamposDaEdicao(formulario(resto))).toEqual(CAMPOS);
    const eram = Object.fromEntries(Object.entries(CAMPOS).map(([c, v]) => [`era_${c}`, v]));
    expect(lerCamposDaEdicao(formulario(eram), "era_")).toEqual(CAMPOS);
  });

  test("dado o que a pessoa digitou, então o espaço de fora sai e o endereço fica na forma dele", () => {
    const digitou = { ...CAMPOS, titulo: " 97 corrigido ", slug: "97 Recomeçar!", publicado: "on" };
    expect(lerCamposDaEdicao(formulario(digitou))).toMatchObject({
      titulo: "97 corrigido",
      slug: "97-recomecar",
      publicado: "1",
    });
  });
});

describe("recusaDaEdicao: o que o formulário não aceita", () => {
  test.each([
    ["sem título", { titulo: "" }, "Preencha série, número, título e as datas dos três dias."],
    ["fora de ordem", { data_dia1: "2099-05-09" }, "As datas precisam estar em ordem: Dia 1 < Dia 2 < Dia 3."],
    ["sem endereço", { slug: "" }, "Preencha o endereço da edição."],
    ["pré depois do Dia 1", { data_pre: "2099-05-08" }, "O pré-retiro precisa vir antes do Dia 1."],
  ])("%s", (_, mudou, frase) => {
    expect(recusaDaEdicao({ ...CAMPOS, ...mudou }, [EDICAO], 1)).toBe(frase);
  });

  test("dada a edição certa, então não recusa, e ela não conta como repetida de si mesma", () => {
    expect(recusaDaEdicao(CAMPOS, [EDICAO], 1)).toBeNull();
  });

  test("dados a série e o número, ou o endereço, de outra edição, então diz qual é", () => {
    const novo = { ...CAMPOS, titulo: "Outro" };
    expect(recusaDaEdicao(novo, [EDICAO], null)).toBe(
      "A edição 97 Recomeçar já existe e está na lista.",
    );
    expect(recusaDaEdicao({ ...novo, numero: "98" }, [EDICAO], null)).toBe(
      "O endereço 97-recomecar já é de 97 Recomeçar. Escolha outro.",
    );
  });
});

describe("recusaDoEndereco: o endereço trava com foto ou com a edição no ar (Pedro, 01/01/2027)", () => {
  test("dada a edição sem foto e fora do ar, então ele ainda muda", () => {
    expect(recusaDoEndereco(EDICAO)).toBeNull();
  });
  test("dada uma foto, ou a edição no ar, então não muda, e a frase diz por quê", () => {
    expect(recusaDoEndereco({ ...EDICAO, tem_foto: 1 })).toBe(
      "O endereço não muda enquanto a edição tem foto ou vídeo.",
    );
    expect(recusaDoEndereco({ ...EDICAO, publicado: 1 })).toBe(
      "O endereço não muda enquanto a edição está no ar.",
    );
    // com os dois motivos, vale o da foto
    expect(recusaDoEndereco({ tem_foto: 1, publicado: 1 })).toMatch(/foto ou vídeo/);
  });
});

describe("oQueMudouNaEdicao: o que a outra pessoa fez, em palavras", () => {
  test("cada campo diz o que ficou", () => {
    const agora = camposDaEdicao({
      ...EDICAO,
      titulo: "97 novo",
      data_pre: null,
      data_dia3: "2099-05-11",
      link_drive: "https://drive.teste/x",
      publicado: 1,
    });
    expect(
      oQueMudouNaEdicao(["titulo", "data_pre", "data_dia3", "link_drive", "publicado"], agora),
    ).toEqual([
      "mudou o título para 97 novo",
      "tirou o pré-retiro",
      "mudou o Dia 3 para 11/05/2099",
      "mudou o link do Drive",
      "pôs a edição no ar",
    ]);
    expect(oQueMudouNaEdicao(["link_drive", "publicado"], CAMPOS)).toEqual([
      "tirou o link do Drive",
      "tirou a edição do ar",
    ]);
  });
});

describe("a pergunta de excluir diz o que vai junto (Pedro, 01/01/2027)", () => {
  test("dada a edição com cronograma, então conta tudo", () => {
    expect(perguntaDaEdicao(EDICAO)).toEqual({
      titulo: "Excluir 97 Recomeçar?",
      linha: "Vão junto 30 momentos, 2 eventos e 3 álbuns. Não dá para desfazer.",
      pode: true,
    });
  });

  test("dado um de cada, ou nenhum, então a frase acompanha", () => {
    const linha = (e: Partial<EdicaoLida>) => perguntaDaEdicao({ ...EDICAO, ...e }).linha;
    expect(linha({ momentos: 1, eventos: 0, albuns: 0 })).toBe(
      "Vai junto 1 momento. Não dá para desfazer.",
    );
    expect(linha({ momentos: 0, eventos: 1, albuns: 1 })).toBe(
      "Vão junto 1 evento e 1 álbum. Não dá para desfazer.",
    );
    expect(linha({ momentos: 0, eventos: 0, albuns: 0 })).toBe(
      "A edição está vazia. Não dá para desfazer.",
    );
  });

  test("dada uma foto, então ela não pode ser excluída", () => {
    const comFoto = { ...EDICAO, tem_foto: 1 as const };
    expect(perguntaDaEdicao(comFoto, { fotos: 182, videos: 7 })).toEqual({
      titulo: "97 Recomeçar tem 182 fotos e 7 vídeos",
      linha:
        "Edição com foto ou vídeo não pode ser excluída. Para apagar tudo, vá em Fotos e vídeos da edição, na tela de upload.",
      pode: false,
    });
    // a conta ainda não chegou
    expect(perguntaDaEdicao(comFoto).titulo).toBe("97 Recomeçar tem foto ou vídeo");
  });

  // o banco dá à edição nova o número da última excluída
  test("dada outra edição com o mesmo número no banco, ou outra conta, então a marca é outra", () => {
    const marca = marcaDaEdicao(EDICAO);
    const oQueElaNaoMostra = { titulo: "x", slug: "outro", data_dia3: "2099-05-11" };
    expect(marcaDaEdicao({ ...EDICAO, ...oQueElaNaoMostra })).toBe(marca);
    for (const mudou of [{ numero: 98 }, { serie: "Renascer" as const }, { tem_foto: 1 as const }, { momentos: 31 }, { eventos: 1 }, { albuns: 4 }]) {
      expect(marcaDaEdicao({ ...EDICAO, ...mudou })).not.toBe(marca);
    }
  });
});
