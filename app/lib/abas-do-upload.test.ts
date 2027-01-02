import { createMemoryRouter } from "react-router";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import {
  abaDoEndereco,
  criarLeituraDoAcervo,
  enderecoDaAba,
  enderecoDaPagina,
  esperandoALista,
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

describe("esperandoALista: a lista na tela vai dar lugar a outra", () => {
  const em = (search: string, pathname = "/admin/retiros/99-teste/upload") => ({ pathname, search });

  test("dado o Filtrar ou a Próxima no meio, então sim; dado o Filtrar com os mesmos campos, também", () => {
    expect(esperandoALista(em("?aba=edicao"), em("?aba=edicao&dia=dia-2"))).toBe(true);
    expect(esperandoALista(em("?aba=edicao"), em("?aba=edicao&pagina=2"))).toBe(true);
    expect(esperandoALista(em("?aba=edicao"), em("?aba=edicao"))).toBe(true);
  });

  test("dada a tela parada, a troca de aba ou a saída para outra página, então não", () => {
    expect(esperandoALista(em("?aba=edicao"), undefined)).toBe(false);
    expect(esperandoALista(em("?aba=edicao&dia=dia-2"), em("?aba=enviar&dia=dia-2"))).toBe(false);
    expect(esperandoALista(em("?aba=edicao"), em("", "/admin/retiros"))).toBe(false);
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
    const pedido = leitura.pedir("99", null, uma.ler);
    expect(leitura.precisa(...soAAba)).toBe(true);
    uma.terminar();
    await pedido;
    expect(leitura.precisa(...soAAba)).toBe(false);
  });

  test("dadas duas leituras no meio, quando só a primeira termina, então a troca de aba ainda lê", async () => {
    const leitura = criarLeituraDoAcervo();
    const [a, b] = [segura(), segura()];
    const pedidoA = leitura.pedir("99", null, a.ler);
    const pedidoB = leitura.pedir("99", null, b.ler);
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
    const pedido = leitura.pedir("99", null, uma.ler);
    uma.falhar();
    await expect(pedido).rejects.toThrow("a leitura caiu");
    expect(leitura.precisa(...soAAba)).toBe(false);
  });
});

describe("a última leitura da edição", () => {
  const LIDA = { acervo: ["foto 1", "foto 2"] };
  const semRede = () => Promise.reject(new TypeError("Failed to fetch"));
  // como o React Router entrega a resposta com erro
  const comErro = (status: number) => () =>
    Promise.reject({ status, statusText: "", internal: false, data: "" });
  const lida = async (endereco: string) => {
    const leitura = criarLeituraDoAcervo<typeof LIDA>();
    await leitura.ler("99", url(endereco), async () => LIDA);
    return leitura;
  };
  // o redirecionamento que o roteador segue
  const paraOnde = async (pedido: Promise<unknown>) => {
    const resposta = await pedido.then(
      () => null,
      (erro: Response) => erro,
    );
    return resposta?.headers.get("Location");
  };

  test("dada a resposta do site, então a lista é a dele, sem atraso", async () => {
    const leitura = criarLeituraDoAcervo<typeof LIDA>();
    await expect(leitura.ler("99", url("?aba=edicao"), async () => LIDA)).resolves.toEqual({
      ...LIDA,
      atraso: null,
    });
  });

  // a leitura que o envio ou o apagar pede, do jeito que o roteador a faz
  const deNovo = async (
    leitura: ReturnType<typeof criarLeituraDoAcervo<typeof LIDA>>,
    novidade: "envio" | "apagar" | null,
    pedir: () => Promise<typeof LIDA>,
  ) => {
    let resultado!: Awaited<ReturnType<typeof leitura.ler>>;
    await leitura.pedir("99", novidade, async () => {
      resultado = await leitura.ler("99", url("?aba=edicao"), pedir);
    });
    return resultado;
  };

  test("dada a leitura de novo sem resposta, então fica a mesma lista, com o atraso; a cada falha, um novo", async () => {
    const leitura = await lida("?aba=edicao");
    const primeira = await deNovo(leitura, "envio", semRede);
    expect(primeira.atraso).toMatchObject({ falta: "envio", troca: false });
    // a mesma, e não uma cópia: a grade não perde o que estava marcado
    expect(primeira.acervo).toBe(LIDA.acervo);
    const segunda = await deNovo(leitura, null, semRede);
    expect(segunda.atraso?.vez).not.toBe(primeira.atraso?.vez);
  });

  test("dado o login vencido, ou outra recusa que não é do site, então também fica a mesma lista", async () => {
    const leitura = await lida("?aba=edicao");
    for (const status of [401, 403, 429]) {
      await expect(deNovo(leitura, "envio", comErro(status)), String(status)).resolves.toMatchObject({
        ...LIDA,
        atraso: { falta: "envio", troca: false },
      });
    }
  });

  test("dada a edição que sumiu do endereço, quando o envio pede a lista, então fica a mesma; pela pessoa, vai para a página de erro", async () => {
    const leitura = await lida("?aba=edicao");
    await expect(deNovo(leitura, "envio", comErro(404))).resolves.toMatchObject({
      ...LIDA,
      atraso: { falta: "envio", sumiu: true },
    });
    await expect(leitura.ler("99", url("?aba=edicao"), comErro(404))).rejects.toMatchObject({
      status: 404,
    });
  });

  describe("a causa é o login do admin", () => {
    const comLogin = async (endereco: string, venceu: (acao: string) => Promise<boolean>) => {
      const leitura = criarLeituraDoAcervo<typeof LIDA>(venceu);
      await leitura.ler("99", url(endereco), async () => LIDA);
      return leitura;
    };
    const ACAO = "/admin/retiros/99-teste/upload/acao";

    test("dado que a lista veio, então ninguém pergunta pelo login; dado que não veio, o atraso traz a resposta", async () => {
      const venceu = vi.fn(async () => true);
      const leitura = await comLogin("?aba=edicao", venceu);
      expect(venceu).not.toHaveBeenCalled();
      const { atraso } = await deNovo(leitura, "envio", semRede);
      expect(atraso).toMatchObject({ falta: "envio", troca: false, login: true });
      expect(venceu).toHaveBeenCalledExactlyOnceWith(ACAO);
      venceu.mockResolvedValue(false);
      expect((await deNovo(leitura, null, semRede)).atraso?.login).toBe(false);
    });

    test("dado o filtro que não veio, então a volta do endereço também sabe, sem perguntar outra vez", async () => {
      const venceu = vi.fn(async () => true);
      const leitura = await comLogin("?aba=edicao", venceu);
      await paraOnde(leitura.ler("99", url("?aba=edicao&dia=dia-2"), semRede));
      const volta = await leitura.ler("99", url("?aba=edicao"), semRede);
      expect(volta.atraso).toMatchObject({ troca: true, login: true });
      expect(venceu).toHaveBeenCalledTimes(1);
    });

    test("dada a leitura que o envio pediu, quando ela termina no meio da pergunta, então a troca não é da pessoa", async () => {
      let responder!: (venceu: boolean) => void;
      const leitura = await comLogin("?aba=edicao", () => new Promise((r) => (responder = r)));
      let lida!: ReturnType<typeof leitura.ler>;
      await leitura.pedir("99", "envio", async () => {
        lida = leitura.ler("99", url("?aba=edicao"), semRede);
        await vi.waitFor(() => expect(responder).toBeTypeOf("function"));
      });
      responder(false);
      expect((await lida).atraso).toMatchObject({ falta: "envio", troca: false });
    });

    test("dada a pessoa que pede outra lista no meio da pergunta, então a que falhou não mexe no endereço", async () => {
      const corte = new AbortController();
      const leitura = await comLogin("?aba=edicao", async () => {
        corte.abort();
        return true;
      });
      await expect(
        leitura.ler("99", url("?aba=edicao&dia=dia-2"), semRede, corte.signal),
      ).rejects.toThrow("Failed to fetch");
      expect(leitura.precisa(url("?aba=enviar"), url("?aba=edicao"))).toBe(false);
    });
  });

  test("dado o site mudo, então em 20 segundos a leitura desiste, e fica a mesma lista", async () => {
    const leitura = await lida("?aba=edicao");
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const espera = deNovo(leitura, "envio", () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(espera).resolves.toMatchObject({ ...LIDA, atraso: { falta: "envio" } });
  });

  test("dado o que falta na lista, então ele fica até uma leitura dar certo, e o mais novo é o que vale", async () => {
    const leitura = await lida("?aba=edicao");
    await deNovo(leitura, "apagar", semRede);
    // a lista tenta sozinha, sem nada de novo para contar
    expect((await deNovo(leitura, null, semRede)).atraso?.falta).toBe("apagar");
    expect((await deNovo(leitura, "envio", semRede)).atraso?.falta).toBe("envio");
    expect((await deNovo(leitura, null, async () => LIDA)).atraso).toBeNull();
    expect((await deNovo(leitura, null, semRede)).atraso?.falta).toBeNull();
  });

  test("dado o que falta numa edição, então a outra não sabe dele", async () => {
    const leitura = await lida("?aba=edicao");
    await deNovo(leitura, "envio", semRede);
    await leitura.ler("98", url("?aba=edicao"), async () => LIDA);
    const outra = await leitura.pedir("98", null, async () => {}).then(() =>
      leitura.ler("98", url("?aba=edicao"), semRede),
    );
    expect(outra.atraso?.falta).toBeNull();
  });

  test("dado o Filtrar com os mesmos campos, sem resposta, então a troca é que não valeu", async () => {
    const leitura = await lida("?aba=edicao");
    const mesma = await leitura.ler("99", url("?aba=edicao"), semRede);
    expect(mesma.atraso).toMatchObject({ falta: null, troca: true });
  });

  test("dado o Filtrar sem resposta, então o endereço volta para o da lista na tela, e nada mais é pedido", async () => {
    const leitura = await lida("?aba=edicao&dia=dia-1&momento=&pagina=2");
    await expect(
      paraOnde(leitura.ler("99", url("?aba=edicao&dia=dia-2&momento="), semRede)),
    ).resolves.toBe("/admin/retiros/99-teste/upload?dia=dia-1&momento=&pagina=2&aba=edicao");
    const pedir = vi.fn(semRede);
    const volta = await leitura.ler(
      "99",
      url("?dia=dia-1&momento=&pagina=2&aba=edicao"),
      pedir,
    );
    expect(volta).toMatchObject({ ...LIDA, atraso: { troca: true, falta: null } });
    expect(pedir).not.toHaveBeenCalled();
  });

  test("dado o Filtrar sem resposta, quando a pessoa já foi para outro filtro, então ele é lido", async () => {
    const leitura = await lida("?aba=edicao");
    await paraOnde(leitura.ler("99", url("?aba=edicao&dia=dia-2"), semRede));
    const NOVA = { acervo: ["foto 3"] };
    await expect(
      leitura.ler("99", url("?aba=edicao&dia=dia-3"), async () => NOVA),
    ).resolves.toEqual({ ...NOVA, atraso: null });
    // e a volta que não aconteceu não vale para a próxima vez
    await expect(leitura.ler("99", url("?aba=edicao"), async () => LIDA)).resolves.toEqual({
      ...LIDA,
      atraso: null,
    });
  });

  // O roteador corta uma leitura antes de pedir a seguinte, e quase sempre ela falha.
  describe("a leitura cortada que ainda assim chega inteira", () => {
    const cortada = (leitura: Awaited<ReturnType<typeof lida>>, endereco: string) => {
      const corte = new AbortController();
      let chegar!: (velha: typeof LIDA) => void;
      const espera = new Promise<typeof LIDA>((resolver) => {
        chegar = resolver;
      });
      const velha = leitura.ler("99", url(endereco), () => espera, corte.signal);
      corte.abort();
      return () => {
        chegar({ acervo: ["velha"] });
        return velha;
      };
    };

    test("dado o filtro cortado que chega depois do seguinte, então a última lista é a do seguinte", async () => {
      const leitura = await lida("?aba=edicao");
      const chegar = cortada(leitura, "?aba=edicao&dia=dia-2");
      await leitura.ler("99", url("?aba=edicao&dia=dia-3"), async () => LIDA);
      await chegar();
      await expect(
        paraOnde(leitura.ler("99", url("?aba=edicao&dia=dia-1"), semRede)),
      ).resolves.toBe("/admin/retiros/99-teste/upload?dia=dia-3&aba=edicao");
    });

    test("dada a que chega depois de um envio, então a tela ainda sabe que ele falta na lista", async () => {
      const leitura = await lida("?aba=edicao");
      const chegar = cortada(leitura, "?aba=edicao");
      const semResposta = await deNovo(leitura, "envio", () => chegar().then(semRede));
      expect(semResposta.atraso?.falta).toBe("envio");
    });
  });

  test("dado o erro que é do site, ou a edição que ainda não foi lida, então a página de erro aparece", async () => {
    const leitura = await lida("?aba=edicao");
    const defeito = new Error("Unexpected Server Error");
    await expect(
      leitura.ler("99", url("?aba=edicao"), () => Promise.reject(defeito)),
    ).rejects.toBe(defeito);
    // a edição foi apagada, ou mudou de endereço
    await expect(leitura.ler("99", url("?aba=edicao"), comErro(404))).rejects.toMatchObject({
      status: 404,
    });
    await expect(leitura.ler("98", url("?aba=edicao"), semRede)).rejects.toThrow(
      "Failed to fetch",
    );
  });
});

// O roteador decide sozinho se chama a leitura depois do redirecionamento: só com ele de
// verdade se vê se a tela fica sabendo que a lista não veio.
describe("a lista que não veio, com o roteador", () => {
  const naAba = (filtros: string) =>
    `/admin/retiros/99-teste/upload?aba=edicao${filtros && `&${filtros}`}`;
  const semAba = (endereco: string) => {
    const filtros = new URLSearchParams(endereco);
    filtros.delete("aba");
    return String(filtros);
  };
  // a rota como a tela a declara (upload.tsx); cada lista diz de que filtros ela é
  const abrir = async (filtros: string) => {
    const leitura = criarLeituraDoAcervo<{ lista: string }>();
    const site = { responde: true, demora: false, pedidos: 0 };
    const roteador = createMemoryRouter(
      [
        {
          id: "upload",
          path: "/admin/retiros/:edicao/upload",
          element: null,
          loader: ({ request, params }) => {
            const url = new URL(request.url);
            const pedir = async () => {
              site.pedidos++;
              if (!site.responde) throw new TypeError("Failed to fetch");
              // a resposta começou a chegar: largada agora, é este o erro que o React Router lança
              if (site.demora) {
                await new Promise((_, recusar) => {
                  request.signal.addEventListener("abort", () =>
                    recusar(new Error("Unable to decode turbo-stream response")),
                  );
                });
              }
              return { lista: semAba(url.search) };
            };
            return leitura.ler(params.edicao!, url, pedir, request.signal);
          },
          shouldRevalidate: ({ currentUrl, nextUrl, defaultShouldRevalidate }) =>
            defaultShouldRevalidate && leitura.precisa(currentUrl, nextUrl),
        },
      ],
      { initialEntries: [naAba(filtros)] },
    );
    await vi.waitFor(() => expect(roteador.state.initialized).toBe(true));
    const irPara = (novos: string) => roteador.navigate(naAba(novos), { replace: true });
    const naTela = () => ({
      ...roteador.state.loaderData.upload,
      endereco: semAba(roteador.state.location.search),
    });
    return { leitura, site, roteador, irPara, naTela };
  };

  test.each([
    ["a edição inteira na tela, quando o filtro não vem", "", "dia=dia-2&momento="],
    ["um filtro já ligado, quando o seguinte não vem", "dia=dia-1&momento=", "dia=dia-2&momento="],
    ["a página 2, quando a 3 não vem", "pagina=2", "pagina=3"],
  ])("com %s, então a tela fica sabendo, e o endereço é o da lista", async (_, antes, pedido) => {
    const { site, irPara, naTela } = await abrir(antes);
    site.responde = false;
    await irPara(pedido);
    expect(naTela()).toMatchObject({
      lista: antes,
      endereco: antes,
      atraso: { troca: true, falta: null },
    });
  });

  test.each([
    ["pede outro", "dia=dia-3&momento="],
    ["volta para a lista que está na tela", ""],
  ])("dado o filtro que ainda chegava, quando a pessoa %s, então o que ela largou não conta como lista que não veio", async (_, seguinte) => {
    const { site, irPara, naTela } = await abrir("");
    site.demora = true;
    void irPara("dia=dia-2&momento=");
    await vi.waitFor(() => expect(site.pedidos).toBe(2));
    site.demora = false;
    await irPara(seguinte);
    expect(naTela()).toEqual({ lista: seguinte, endereco: seguinte, atraso: null });
    // e nada dele fica para a próxima vez
    await irPara("");
    expect(naTela()).toEqual({ lista: "", endereco: "", atraso: null });
  });

  test("dado o filtro que não veio, quando a internet volta, então a leitura seguinte pergunta ao site", async () => {
    const { leitura, site, roteador, irPara, naTela } = await abrir("dia=dia-1&momento=");
    site.responde = false;
    await irPara("dia=dia-2&momento=");
    site.responde = true;
    const ate = site.pedidos;
    await leitura.pedir("99-teste", "envio", () => roteador.revalidate());
    expect(site.pedidos).toBe(ate + 1);
    expect(naTela().atraso).toBeNull();
  });
});
