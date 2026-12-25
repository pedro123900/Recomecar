import { describe, expect, test } from "vitest";
import {
  abaDoEndereco,
  criarLeituraDoAcervo,
  enderecoDaAba,
  enderecoDaPagina,
  lerOAcervoDeNovo,
  queryDaTela,
} from "./abas-do-upload";

const query = (texto: string) => new URLSearchParams(texto);
const url = (texto: string) => new URL(`https://site.teste/admin/retiros/99-teste/upload${texto}`);

describe("abaDoEndereco", () => {
  test("dado o endereço sem nada, então a aba é Enviar", () => {
    expect(abaDoEndereco(query(""))).toBe("enviar");
  });

  test("dado o aba do endereço, então vale ele, com filtro ou sem", () => {
    expect(abaDoEndereco(query("?aba=edicao"))).toBe("edicao");
    expect(abaDoEndereco(query("?aba=enviar"))).toBe("enviar");
    expect(abaDoEndereco(query("?aba=enviar&dia=dia-2"))).toBe("enviar");
  });

  test("dado um link antigo, com dia, momento ou pagina e sem aba, então é a segunda, também com o valor vazio", () => {
    for (const antigo of ["?dia=dia-2", "?momento=geral", "?pagina=2", "?dia=&momento="]) {
      expect(abaDoEndereco(query(antigo)), antigo).toBe("edicao");
    }
  });

  test("dado um valor desconhecido em aba, então é como se ele não estivesse lá", () => {
    expect(abaDoEndereco(query("?aba=outra"))).toBe("enviar");
    expect(abaDoEndereco(query("?aba="))).toBe("enviar");
    expect(abaDoEndereco(query("?aba=outra&dia=dia-2"))).toBe("edicao");
  });
});

describe("enderecoDaAba", () => {
  test("dados filtros na segunda aba, quando a pessoa vai para Enviar e volta, então o endereço traz os mesmos filtros e a mesma página", () => {
    const ida = enderecoDaAba(query("?dia=dia-2&momento=&pagina=3"), "enviar");
    expect(ida).toBe("?dia=dia-2&momento=&pagina=3&aba=enviar");
    expect(abaDoEndereco(query(ida))).toBe("enviar");
    const volta = enderecoDaAba(query(ida), "edicao");
    expect(volta).toBe("?dia=dia-2&momento=&pagina=3&aba=edicao");
    expect(abaDoEndereco(query(volta))).toBe("edicao");
  });

  test("dado o endereço sem nada, então ele ganha só o aba", () => {
    expect(enderecoDaAba(query(""), "edicao")).toBe("?aba=edicao");
  });

  test("dada a troca, então o endereço de antes não é mexido", () => {
    const antes = query("?aba=enviar");
    enderecoDaAba(antes, "edicao");
    expect(antes.toString()).toBe("aba=enviar");
  });
});

describe("enderecoDaPagina", () => {
  test("dado um filtro na segunda aba, então Próxima muda só a página, e o endereço de antes não é mexido", () => {
    const antes = query("?aba=edicao&dia=dia-2&momento=&pagina=2");
    expect(enderecoDaPagina(antes, 3)).toBe("?aba=edicao&dia=dia-2&momento=&pagina=3");
    expect(antes.get("pagina")).toBe("2");
  });
});

describe("lerOAcervoDeNovo", () => {
  const ler = (de: string, para: string, leituraPendente = false) =>
    lerOAcervoDeNovo(url(de), url(para), leituraPendente);

  test("dada uma mudança só no aba, então o acervo não é lido de novo", () => {
    expect(ler("", "?aba=edicao")).toBe(false);
    expect(ler("?aba=edicao", "?aba=enviar")).toBe(false);
    expect(ler("?dia=dia-2&pagina=2", "?dia=dia-2&pagina=2&aba=enviar")).toBe(false);
  });

  test("dado o endereço igual dos dois lados, que é a leitura pedida pelo envio e pelo apagar, então é", () => {
    expect(ler("?aba=edicao", "?aba=edicao")).toBe(true);
    expect(ler("", "")).toBe(true);
  });

  test("dado um filtro ou uma página diferente, então é, mesmo se o aba mudou junto", () => {
    expect(ler("?aba=edicao", "?aba=edicao&dia=dia-2")).toBe(true);
    expect(ler("?dia=dia-2", "?dia=dia-2&pagina=2")).toBe(true);
    expect(ler("?aba=enviar", "?aba=edicao&dia=dia-1")).toBe(true);
  });

  test("dada uma troca de aba com a leitura pedida ainda no meio, então é: o roteador cancela a leitura que estava em curso, e sem outra a foto apagada ficaria na tela", () => {
    expect(ler("?aba=edicao", "?aba=enviar", true)).toBe(true);
  });

  test("dada outra edição, então é", () => {
    const outra = new URL("https://site.teste/admin/retiros/98-teste/upload?aba=edicao");
    expect(lerOAcervoDeNovo(url("?aba=enviar"), outra, false)).toBe(true);
  });
});

describe("queryDaTela: o endereço que a tela segue", () => {
  const em = (search: string, pathname = "/admin/retiros/99-teste/upload") => ({ pathname, search });

  test("dada nenhuma navegação no meio, então é o de agora", () => {
    expect(queryDaTela(em("?dia=dia-1"), undefined).toString()).toBe("dia=dia-1");
  });

  test("dado o Filtrar ainda sem resposta, quando a pessoa vai a Enviar e volta, então o filtro continua no endereço", () => {
    const indo = queryDaTela(em("?aba=edicao"), em("?aba=edicao&dia=dia-2&momento="));
    expect(enderecoDaAba(indo, "enviar")).toBe("?aba=enviar&dia=dia-2&momento=");
  });

  test("dado um filtro ainda sem resposta, quando a pessoa toca em Próxima, então o endereço leva o filtro novo", () => {
    const indo = queryDaTela(
      em("?aba=edicao&dia=dia-1&momento="),
      em("?aba=edicao&dia=dia-2&momento="),
    );
    expect(enderecoDaPagina(indo, 2)).toBe("?aba=edicao&dia=dia-2&momento=&pagina=2");
  });

  test("dada uma troca de aba no meio, então a aba ligada é a do último toque", () => {
    expect(abaDoEndereco(queryDaTela(em("?aba=edicao"), em("?aba=enviar")))).toBe("enviar");
  });

  test("dada a saída para outra página, então continua o de agora", () => {
    expect(queryDaTela(em("?aba=edicao"), em("", "/admin/retiros")).toString()).toBe("aba=edicao");
  });
});

describe("criarLeituraDoAcervo", () => {
  const soAAba = [url("?aba=edicao"), url("?aba=enviar")] as const;
  // uma leitura que só termina quando o teste manda
  const segura = () => {
    let terminar = () => {};
    let falhar = () => {};
    const promessa = new Promise<void>((ok, erro) => {
      terminar = ok;
      falhar = () => erro(new Error("a leitura caiu"));
    });
    return { ler: () => promessa, terminar: () => terminar(), falhar: () => falhar() };
  };

  test("dada uma leitura no meio, então a troca de aba lê; terminada, não lê mais", async () => {
    const leitura = criarLeituraDoAcervo();
    expect(leitura.precisa(...soAAba)).toBe(false);
    const uma = segura();
    const pedido = leitura.pedir(uma.ler);
    expect(leitura.precisa(...soAAba)).toBe(true);
    uma.terminar();
    await pedido;
    expect(leitura.precisa(...soAAba)).toBe(false);
  });

  test("dadas duas leituras no meio, quando só a primeira termina, então a troca de aba ainda lê", async () => {
    const leitura = criarLeituraDoAcervo();
    const [a, b] = [segura(), segura()];
    const pedidoA = leitura.pedir(a.ler);
    const pedidoB = leitura.pedir(b.ler);
    a.terminar();
    await pedidoA;
    expect(leitura.precisa(...soAAba)).toBe(true);
    b.terminar();
    await pedidoB;
    expect(leitura.precisa(...soAAba)).toBe(false);
  });

  test("dada uma leitura que falha, então ela também conta como terminada", async () => {
    const leitura = criarLeituraDoAcervo();
    const uma = segura();
    const pedido = leitura.pedir(uma.ler);
    uma.falhar();
    await expect(pedido).rejects.toThrow("a leitura caiu");
    expect(leitura.precisa(...soAAba)).toBe(false);
  });
});
