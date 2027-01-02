import { describe, expect, test } from "vitest";
import {
  camposDoAlbum,
  ehInstagramaveis,
  lerCamposDoAlbum,
  marcaDoAlbum,
  normalizarNome,
  oQueMudouNoAlbum,
  perguntaDoAlbum,
  validarCor,
  validarNome,
} from "./albuns";

// Regras puras do CRUD de álbuns (Bloco C, "Modelo de organização do acervo",
// item 3). As camadas: o UNIQUE NOCASE do schema pega duplicata exata ASCII;
// acento, emoji e o álbum das fotos da página do retiro são daqui.

describe("normalizarNome", () => {
  test("remove acento e caixa", () => {
    expect(normalizarNome("Instagramáveis")).toBe("instagramaveis");
  });

  test("apara espaços das pontas", () => {
    expect(normalizarNome("  Ágape ")).toBe("agape");
  });
});

describe("validarNome", () => {
  test("aceita nome novo sem conflito", () => {
    expect(validarNome("Partilhas", ["Equipes", "Instagramáveis"])).toBeNull();
  });

  test("emoji no nome aponta o campo cor como o caminho certo", () => {
    const erro = validarNome("Partilhas ❤️", []);
    expect(erro).toContain("campo cor");
  });

  test("duplicata ignorando acento é rejeitada (camada que o NOCASE não cobre)", () => {
    const erro = validarNome("agápe", ["Ágape"]);
    expect(erro).toContain("já existe");
  });

  // triangulação: a igualdade ignora caixa além do acento
  test("duplicata ignorando caixa e acento juntas é rejeitada", () => {
    const erro = validarNome("EQUIPES", ["Equipes"]);
    expect(erro).toContain("já existe");
  });
});

describe("ehInstagramaveis", () => {
  test("reconhece o nome com acento e caixa livres", () => {
    expect(ehInstagramaveis("INSTAGRAMÁVEIS")).toBe(true);
  });

  test("reconhece o nome já normalizado", () => {
    expect(ehInstagramaveis("instagramaveis")).toBe(true);
  });

  test("qualquer outro álbum não é a fonte das fotos da página do retiro", () => {
    expect(ehInstagramaveis("Partilhas")).toBe(false);
  });
});

describe("validarCor", () => {
  test("sem cor é válido (coração na cor padrão)", () => {
    expect(validarCor(null)).toBeNull();
  });

  test("aceita #rrggbb em qualquer caixa", () => {
    expect(validarCor("#A1b2C3")).toBeNull();
  });

  test("rejeita valor sem cerquilha", () => {
    expect(validarCor("a1b2c3")).not.toBeNull();
  });

  test("rejeita dígito fora do hexa", () => {
    expect(validarCor("#a1b2gg")).not.toBeNull();
  });

  // triangulação: comprimento errado também cai, mesmo sendo hexa válido
  test("rejeita forma curta #rgb", () => {
    expect(validarCor("#abc")).not.toBeNull();
  });
});

describe("o formulário do álbum, com duas pessoas na página", () => {
  const ALBUM = { nome: "Pipa azul", grupo: null, cor: "#3D8BEA", ordem: 2, exclusivo: 0 };
  const form = (campos: Record<string, string>) => {
    const f = new FormData();
    for (const [campo, valor] of Object.entries(campos)) f.append(campo, valor);
    return f;
  };

  test("dado o que a tela mostra, então ele volta do formulário igual", () => {
    const campos = camposDoAlbum(ALBUM);
    expect(campos).toEqual({ nome: "Pipa azul", grupo: "", cor: "#3d8bea", ordem: "2", exclusivo: "0" });
    const era = Object.fromEntries(Object.entries(campos).map(([c, v]) => [`era_${c}`, v]));
    expect(lerCamposDoAlbum(form(era), "era_")).toEqual(campos);
    expect(lerCamposDoAlbum(form({ nome: " Pipa ", ordem: "", exclusivo: "on" }))).toEqual({
      nome: "Pipa",
      grupo: "",
      cor: "",
      ordem: "0",
      exclusivo: "1",
    });
  });

  test("dado o que a outra pessoa mudou, então diz o que ficou, com o nome da cor", () => {
    const agora = { nome: "Pipa", grupo: "Pipas", cor: "#43a047", ordem: "3", exclusivo: "1" };
    expect(oQueMudouNoAlbum(["nome", "grupo", "cor", "ordem", "exclusivo"], agora)).toEqual([
      "mudou o nome para Pipa",
      "mudou o grupo para Pipas",
      "mudou a cor para Verde",
      "mudou a ordem para 3",
      "marcou o álbum como exclusivo",
    ]);
    const vazio = { ...agora, grupo: "", cor: "", exclusivo: "0" };
    expect(oQueMudouNoAlbum(["grupo", "cor", "exclusivo"], vazio)).toEqual([
      "tirou o grupo",
      "tirou a cor",
      "desmarcou o exclusivo",
    ]);
    // cor antiga, fora da paleta, não tem nome
    expect(oQueMudouNoAlbum(["cor"], { ...agora, cor: "#123456" })).toEqual(["mudou a cor"]);
  });

  test("a pergunta de excluir diz o que acontece com as fotos", () => {
    const pergunta = (mudou: object) =>
      perguntaDoAlbum({ ...ALBUM, total: 12, videos: 0, ...mudou });
    expect(pergunta({})).toEqual({
      titulo: "Excluir o álbum Pipa azul?",
      linha: "O álbum tem 12 fotos, que continuam no site. Não dá para desfazer.",
      pode: true,
    });
    expect(pergunta({ total: 1 }).linha).toMatch(/^O álbum tem 1 foto, que continua no site\./);
    expect(pergunta({ videos: 2 }).linha).toMatch(/^O álbum tem 10 fotos e 2 vídeos, que continuam/);
    expect(pergunta({ total: 0 }).linha).toBe("O álbum está vazio. Não dá para desfazer.");
    // as de álbum exclusivo só aparecem nele
    expect(pergunta({ exclusivo: 1 }).linha).toBe(
      "O álbum tem 12 fotos, que voltam a aparecer junto das outras do retiro. Não dá para desfazer.",
    );
    expect(pergunta({ exclusivo: 1, total: 1 }).linha).toMatch(/que volta a aparecer junto/);
  });

  test("a marca muda com o que a pergunta mostrou", () => {
    const COM_FOTOS = { ...ALBUM, total: 12, videos: 0 };
    const marca = marcaDoAlbum(COM_FOTOS);
    const noutraOrdem = { ...COM_FOTOS, ordem: 9, cor: null };
    expect(marcaDoAlbum(noutraOrdem)).toBe(marca);
    for (const mudou of [{ nome: "x" }, { total: 13 }, { videos: 1 }, { exclusivo: 1 }]) {
      expect(marcaDoAlbum({ ...COM_FOTOS, ...mudou })).not.toBe(marca);
    }
    // do álbum vazio ela não diz se é exclusivo
    const vazio = { ...COM_FOTOS, total: 0 };
    expect(marcaDoAlbum({ ...vazio, exclusivo: 1 })).toBe(marcaDoAlbum(vazio));
  });
});
