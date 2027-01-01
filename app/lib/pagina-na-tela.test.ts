import { describe, expect, test } from "vitest";
import type { ItemGaleria } from "./galeria";
import {
  fotoACaminho,
  fotoPedida,
  fotoVizinha,
  paginaComAFoto,
  semAFoto,
  temFoto,
  type UltimaPagina,
} from "./pagina-na-tela";

const item = (id: number) => ({ id }) as ItemGaleria;
const url = (consulta: string) => new URL(`https://site.teste/retiros/97-teste/fotos${consulta}`);

interface Pagina {
  total: number;
  itens: ItemGaleria[];
  fotoAberta: ItemGaleria | null;
}
// a página do sábado, com três fotos, e a que está aberta nela
const naTela = (aberta: ItemGaleria | null, consulta = "?dia=dia-2"): UltimaPagina<Pagina> => ({
  enderecos: [semAFoto(url(consulta))],
  dados: { total: 3, itens: [item(1), item(2), item(3)], fotoAberta: aberta },
  naTela: true,
});
// a mesma, já pedida e ainda não desenhada
const aCaminho = (aberta: ItemGaleria | null) => ({ ...naTela(aberta), naTela: false });

describe("abrir, passar e fechar a foto que já está na página", () => {
  test("dada a página sem foto aberta, quando a pessoa abre uma dela, então só a foto aberta muda", () => {
    const pagina = naTela(null);
    const nova = paginaComAFoto(pagina, url("?dia=dia-2&foto=2"));
    expect(nova).toEqual({ ...pagina.dados, fotoAberta: item(2) });
    // as mesmas fotos, e não uma cópia: é por elas que a página sabe que não mudou
    expect(nova?.itens).toBe(pagina.dados.itens);
  });

  test("dada uma foto aberta, então passar para outra e fechar também não voltam ao servidor", () => {
    expect(paginaComAFoto(naTela(item(2)), url("?dia=dia-2&foto=3"))?.fotoAberta).toEqual(item(3));
    expect(paginaComAFoto(naTela(item(2)), url("?dia=dia-2"))).toMatchObject({ fotoAberta: null });
  });

  test("dada a foto que abriu sozinha, por um link de fora da página, então fechar mostra a página que já veio", () => {
    expect(paginaComAFoto(naTela(item(99)), url("?dia=dia-2"))).toMatchObject({ fotoAberta: null });
  });
});

describe("com a última página ainda sem desenhar, num celular lento", () => {
  test("dados dois toques na mesma miniatura, então o segundo não volta ao servidor", () => {
    const pedida = aCaminho(item(2));
    expect(paginaComAFoto(pedida, url("?dia=dia-2&foto=2"))).toEqual(pedida.dados);
  });

  test("dada a grade de um link com uma foto que não abre, então outro toque ainda vale enquanto a pedida não entra no endereço", () => {
    expect(fotoACaminho(aCaminho(item(2)), url("?dia=dia-2&foto=999"))).toBe(false);
  });

  test("dadas Próxima e Anterior seguidas, então a foto de antes também não", () => {
    expect(paginaComAFoto(aCaminho(item(3)), url("?dia=dia-2&foto=2"))?.fotoAberta).toEqual(item(2));
  });
});

// O link que alguém mandou pode trazer só o momento, e a página completa o dia nos links dela: os
// dois endereços são da mesma página, e o Fechar volta para o que foi pedido.
describe("a página pedida por um endereço que ela escreve de outro jeito", () => {
  const pagina = (aberta: ItemGaleria | null) => ({
    ...naTela(aberta),
    enderecos: [semAFoto(url("?momento=10")), semAFoto(url("?dia=dia-2&momento=10"))],
  });

  test("dada uma foto aberta pela grade dela, então abrir e voltar não vão ao servidor", () => {
    expect(paginaComAFoto(pagina(null), url("?dia=dia-2&momento=10&foto=2"))?.fotoAberta).toEqual(item(2));
    expect(paginaComAFoto(pagina(item(2)), url("?momento=10"))?.fotoAberta).toBeNull();
  });

  test("dado outro momento, então vai", () => {
    expect(paginaComAFoto(pagina(null), url("?momento=11"))).toBeNull();
  });
});

describe("o endereço muda antes da tela", () => {
  test("dado o da foto, então os toques nela valem; dado o da grade, o Voltar já saiu dela", () => {
    expect(temFoto(naTela(item(2)), url("?dia=dia-2&foto=2"))).toBe(true);
    expect(temFoto(naTela(item(2)), url("?dia=dia-2"))).toBe(false);
  });

  test("dada a grade com uma foto que não abre no endereço, então ela conta como grade", () => {
    expect(temFoto(naTela(item(2)), url("?dia=dia-2&foto=999"))).toBe(false);
    expect(temFoto(naTela(item(2)), url("?dia=dia-2&foto=abc"))).toBe(false);
  });

  test("dada a foto de um link, que não está nesta página da grade, então os toques nela valem", () => {
    expect(temFoto(naTela(item(7)), url("?dia=dia-2&foto=7"))).toBe(true);
  });

  // o servidor abre a foto 2 para "002": se aqui ela não contasse, o Fechar não faria nada
  test("dado o número da foto escrito com zeros, então é a mesma foto", () => {
    expect(temFoto(naTela(item(2)), url("?dia=dia-2&foto=002"))).toBe(true);
    expect(temFoto(naTela(item(7)), url("?dia=dia-2&foto=007"))).toBe(true);
  });

  test("dada a Próxima já pedida, com o endereço ainda na foto de antes, então um Fechar logo depois vale", () => {
    expect(temFoto(aCaminho(item(3)), url("?dia=dia-2&foto=2"))).toBe(true);
  });

  test("dada página nenhuma, então foto nenhuma conta", () => {
    expect(temFoto(null, url("?dia=dia-2&foto=2"))).toBe(false);
  });
});

describe("a volta pelo histórico para um endereço escrito à mão", () => {
  test("dado o número da foto com zeros, então ela abre, sem ir ao servidor", () => {
    expect(paginaComAFoto(naTela(null), url("?dia=dia-2&foto=002"))?.fotoAberta).toEqual(item(2));
  });

  test("dado um que nem é número, então é a grade: a foto fecha, sem ir ao servidor", () => {
    expect(paginaComAFoto(naTela(item(2)), url("?dia=dia-2&foto=abc"))).toMatchObject({ fotoAberta: null });
  });
});

describe("a foto que o endereço pede", () => {
  test.each([
    ["?dia=dia-2&foto=2", 2],
    ["?foto=002", 2],
    ["?dia=dia-2", null],
    ["?foto=", null],
    ["?foto=abc", null],
    ["?foto=2x", null],
    ["?foto=-2", null],
  ])("%s", (consulta, foto) => {
    expect(fotoPedida(url(consulta))).toBe(foto);
  });
});

// O passo da foto entra no histórico no toque, e num celular lento ela aparece depois. Um segundo
// toque na grade, nesse intervalo, criaria outro passo, e o Fechar deixaria a foto na tela.
describe("a página de trás, com a foto pedida e ainda sem aparecer", () => {
  test("dada a foto já no endereço, então a página já está parada", () => {
    expect(fotoACaminho(aCaminho(item(2)), url("?dia=dia-2&foto=2"))).toBe(true);
  });

  test("dada a foto que ainda não entrou no endereço, então outro toque ainda vale", () => {
    expect(fotoACaminho(aCaminho(item(2)), url("?dia=dia-2"))).toBe(false);
  });

  test("dada a foto já na tela, a que não existe mais, a grade pedida, ou página nenhuma, então nada para", () => {
    expect(fotoACaminho(naTela(item(2)), url("?dia=dia-2&foto=2"))).toBe(false);
    expect(fotoACaminho(naTela(null), url("?dia=dia-2&foto=99"))).toBe(false);
    expect(fotoACaminho(aCaminho(null), url("?dia=dia-2&foto=2"))).toBe(false);
    expect(fotoACaminho(null, url("?dia=dia-2&foto=2"))).toBe(false);
  });
});

describe("o que só o servidor sabe", () => {
  test.each([
    ["outra aba", "?dia=dia-3&foto=2"],
    ["outro filtro no mesmo dia", "?dia=dia-2&turno=tarde"],
    ["outra página da grade", "?dia=dia-2&pagina=2"],
    ["a foto que não está na página", "?dia=dia-2&foto=99"],
    ["um endereço de foto que não é número", "?dia=dia-2&foto=abc"],
  ])("%s", (_, consulta) => {
    expect(paginaComAFoto(naTela(null), url(consulta))).toBeNull();
  });

  test("a foto que não está na página, com outra aberta", () => {
    expect(paginaComAFoto(naTela(item(2)), url("?dia=dia-2&foto=99"))).toBeNull();
  });

  test("o mesmo endereço pedido de novo, com foto aberta ou sem", () => {
    expect(paginaComAFoto(naTela(null), url("?dia=dia-2"))).toBeNull();
    expect(paginaComAFoto(naTela(item(2)), url("?dia=dia-2&foto=2"))).toBeNull();
  });

  test("outro retiro", () => {
    const deOutro = new URL("https://site.teste/retiros/98-teste/fotos?dia=dia-2&foto=2");
    expect(paginaComAFoto(naTela(null), deOutro)).toBeNull();
  });

  test("nenhuma página na tela", () => {
    expect(paginaComAFoto(null, url("?dia=dia-2&foto=2"))).toBeNull();
  });
});

describe("Anterior e Próxima, a partir da última foto pedida", () => {
  test("dada a foto do meio, então vai para as duas vizinhas", () => {
    expect(fotoVizinha(naTela(item(2)), 1)).toEqual(item(3));
    expect(fotoVizinha(naTela(item(2)), -1)).toEqual(item(1));
  });

  test("dada a última foto da página, ou a primeira, então não há para onde ir", () => {
    expect(fotoVizinha(naTela(item(3)), 1)).toBeNull();
    expect(fotoVizinha(naTela(item(1)), -1)).toBeNull();
  });

  test("dada a foto já fechada, a que abriu por um link de fora, ou página nenhuma, então também não", () => {
    expect(fotoVizinha(naTela(null), 1)).toBeNull();
    expect(fotoVizinha(naTela(item(99)), 1)).toBeNull();
    expect(fotoVizinha(null, 1)).toBeNull();
  });
});
