import { beforeEach, afterEach, describe, expect, test, vi } from "vitest";
import { derivadasDeFoto, derivadasDeVideo, SemConversor } from "./derivadas.client";
import {
  desistirDoArquivo,
  enviarArquivo,
  FalhaPut,
  nadaFeito,
  redeDoNavegador,
  type ArquivoParaEnviar,
  type Rede,
  type ResultadoEnvio,
} from "./envio.client";
import { criarFila, SemResposta, Travou, type Passo } from "./fila-do-envio";

// abrir uma foto ou um vídeo só existe no navegador
vi.mock("./derivadas.client", async (deVerdade) => ({
  ...(await deVerdade<typeof import("./derivadas.client")>()),
  derivadasDeFoto: vi.fn(),
  derivadasDeVideo: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2099-01-02T14:32:00"));
});
afterEach(() => vi.useRealTimers());

const NO_DIA_2 = { tipo: "momento", nome: "Origami", dia: "Dia 2", manual: false };
const derivada = (tipo: string) => ({ blob: new Blob([tipo]), contentType: "image/webp" });

const arquivo = (nome: string, resto: Partial<ArquivoParaEnviar> = {}): ArquivoParaEnviar => ({
  arquivo: new File(["conteúdo"], nome),
  mime: "image/jpeg",
  ehVideo: false,
  exif: { capturadaEm: "2099-01-03 11:10:00", marca: null, modelo: null, serial: null },
  escolha: null,
  nomeDoMomento: null,
  feito: nadaFeito(),
  ...resto,
});

// Uma volta só, como a fila entrega: quem repete é ela, e aqui não há fila.
const passo: Passo = {
  umPorVez: (fazer) => fazer(new AbortController().signal),
  pelaRede: (pedir) => pedir(new AbortController().signal, () => {}),
  minhaVez: async () => {},
};
// o mesmo, com o sinal que a fila corta quando o arquivo larga o lugar
const passoQueLarga = ({ signal }: AbortController): Passo => ({
  ...passo,
  pelaRede: (pedir) => pedir(signal, () => {}),
});

// O site e o bucket. `sobe` e `responde` trocam o que cada pedido devolve; o resto dá certo.
function montar() {
  const chamadas: string[] = [];
  const sobe = new Map<string, number | null>();
  const responde = new Map<string, () => Record<string, unknown>>();
  let bilhetes = 0;
  let urls = 0;
  const assinadas = () => {
    const vez = `u${++urls}`;
    return { thumb: `${vez}/thumb`, media: `${vez}/media`, original: `${vez}/original` };
  };
  const daVez = (intent: string): Record<string, unknown> => {
    if (intent === "assinar") return { bilhete: `bilhete-${++bilhetes}`, urls: assinadas() };
    if (intent === "renovar") return { urls: assinadas() };
    if (intent === "gravar") return { destino: NO_DIA_2 };
    return { ok: true };
  };
  const rede: Rede = {
    preparar: async () => {
      chamadas.push("preparar");
      const pronta = { largura: 40, altura: 30, duracao: null };
      return { ...pronta, thumb: derivada("thumb"), segunda: derivada("media") };
    },
    pedir: async (corpo) => {
      const { intent, bilhete } = corpo as { intent: string; bilhete?: string };
      chamadas.push(bilhete ? `${intent} ${bilhete}` : intent);
      return responde.get(intent)?.() ?? daVez(intent);
    },
    subir: async (url, _corpo, _headers, _sinal, aoAndar) => {
      chamadas.push(`PUT ${url}`);
      const status = sobe.get(url.split("/")[1]);
      if (status !== undefined) throw new FalhaPut(status);
      aoAndar(1);
    },
    legivel: async () => true,
  };
  const enviar = (item: ArquivoParaEnviar) => enviarArquivo(item, passo, rede, () => {});
  const falhar = async (item: ArquivoParaEnviar) => enviar(item).catch((erro) => erro);
  const desistir = (item: ArquivoParaEnviar, erro: unknown) =>
    desistirDoArquivo(item, erro, rede, new AbortController().signal);
  // o que a fila faz com o arquivo que não vale repetir
  const terminar = (item: ArquivoParaEnviar) =>
    enviar(item).catch((erro) => desistir(item, erro));
  const limpar = () => chamadas.splice(0);
  return { chamadas, sobe, responde, rede, enviar, falhar, desistir, terminar, limpar };
}

const semResposta = () => {
  throw new SemResposta({ tipo: "servidor" });
};

// o mesmo envio, agora com a fila de verdade
function naFila(rede: Rede, item: ArquivoParaEnviar) {
  const terminados: string[] = [];
  const devolvido = vi.fn();
  const acabou = vi.fn();
  const fila = criarFila<ArquivoParaEnviar, ResultadoEnvio>({
    enviar: (item, passo) => enviarArquivo(item, passo, rede, () => {}),
    desistir: (item, erro, sinal) => desistirDoArquivo(item, erro, rede, sinal),
    sondar: async () => null,
    naoDivide: () => false,
    empatam: () => false,
    aoDevolver: devolvido,
    aoTerminar: (_, { texto }) => void terminados.push(texto),
    aoPausar() {},
    aoContinuar() {},
  });
  void fila.rodar([item]).then(acabou);
  return { fila, terminados, devolvido, acabou };
}

test("dado um arquivo, então ele é preparado, assinado, sobe com as derivadas primeiro e é gravado", async () => {
  const { chamadas, enviar } = montar();
  await expect(enviar(arquivo("IMG_1.JPG"))).resolves.toEqual({
    ok: true,
    texto: "Enviado: Origami, Dia 2, pela data e hora.",
  });
  expect(chamadas).toEqual([
    "preparar",
    "assinar",
    "PUT u1/thumb",
    "PUT u1/media",
    "PUT u1/original",
    "gravar bilhete-1",
  ]);
});

test("dado o que se faz no navegador, então é dentro da vez de um arquivo só", async () => {
  const { chamadas, rede } = montar();
  const comVez: Passo = {
    ...passo,
    async umPorVez(fazer) {
      chamadas.push("a vez dele");
      const feito = await fazer(new AbortController().signal);
      chamadas.push("a vez do seguinte");
      return feito;
    },
  };
  await enviarArquivo(arquivo("IMG_1.JPG"), comVez, rede, () => {});
  expect(chamadas.slice(0, 4)).toEqual(["a vez dele", "preparar", "a vez do seguinte", "assinar"]);
});

test("dado o original que leva 3 minutos e anda a cada 30 segundos, então a fila sabe que ele está vivo", async () => {
  const { rede } = montar();
  const { subir } = rede;
  rede.subir = async (url, corpo, headers, sinal, aoAndar) => {
    for (let i = 1; url.endsWith("/original") && i <= 6; i++) {
      await new Promise((seguir) => setTimeout(seguir, 30_000));
      aoAndar(i / 6);
    }
    return subir(url, corpo, headers, sinal, aoAndar);
  };
  const { terminados, devolvido } = naFila(rede, arquivo("comprido.webm"));
  await vi.advanceTimersByTimeAsync(181_000);
  expect(devolvido).not.toHaveBeenCalled();
  expect(terminados).toEqual(["Enviado: Origami, Dia 2, pela data e hora."]);
});

test("dado o arquivo que já subiu inteiro, então ele espera a vez antes de gravar", async () => {
  const { chamadas, rede } = montar();
  const comVez = { ...passo, minhaVez: async () => void chamadas.push("a vez dele") };
  await enviarArquivo(arquivo("IMG_1.JPG"), comVez, rede, () => {});
  expect(chamadas.slice(-3)).toEqual(["PUT u1/original", "a vez dele", "gravar bilhete-1"]);
});

test("dado quem precisa esperar a vez, então a linha dele diz que já subiu, e a barra fica onde está", async () => {
  const { rede } = montar();
  const status: string[] = [];
  const comEspera = { ...passo, minhaVez: async (aoEsperar: () => void) => aoEsperar() };
  await enviarArquivo(arquivo("teatro.mp4"), comEspera, rede, (texto, { fase, fracao }) =>
    status.push(`${texto} (${fase}, ${fracao})`),
  );
  expect(status.slice(-3)).toEqual([
    "Enviando: 100% (enviando, 1)",
    "Já subiu, e espera a vez de entrar na edição. (subiu, 1)",
    "Enviando: 100% (enviando, 1)",
  ]);
});

test("dado o andamento, então só o original anda a barra", async () => {
  const { rede } = montar();
  const status: string[] = [];
  await enviarArquivo(arquivo("IMG_1.JPG"), passo, rede, (texto, { fase, fracao }) =>
    status.push(`${texto} (${fase}, ${fracao})`),
  );
  expect(status).toEqual([
    // uma vez ao pegar o lugar, e outra quando o navegador começa a abrir
    "Preparando (preparando, 0)",
    "Preparando (preparando, 0)",
    "Enviando: 0% (enviando, 0)",
    "Enviando: 0% (enviando, 0)",
    "Enviando: 0% (enviando, 0)",
    "Enviando: 0% (enviando, 0)",
    "Enviando: 0% (enviando, 0)",
    "Enviando: 100% (enviando, 1)",
    "Enviando: 100% (enviando, 1)",
  ]);
});

describe("o original que recomeça do zero", () => {
  // o que a tela ouviu, só do original
  const textos = async (item: ArquivoParaEnviar, rede: Rede) => {
    const ouvidos: string[] = [];
    await enviarArquivo(item, passo, rede, (texto, { deNovo }) =>
      ouvidos.push(deNovo ? `${texto} (de novo)` : texto),
    ).catch(() => {});
    return ouvidos.filter((o) => o.startsWith("Enviando"));
  };
  // sobe metade e cai; depois, sobe inteiro
  const queCai = (rede: Rede, vezes: number) => {
    const { subir } = rede;
    rede.subir = async (url, corpo, headers, sinal, aoAndar) => {
      if (!url.endsWith("original") || vezes-- <= 0) return subir(url, corpo, headers, sinal, aoAndar);
      aoAndar(0.5);
      throw new FalhaPut(null);
    };
  };

  test("dada a queda no meio, quando ele tenta outra vez, então a linha diz Enviando de novo até o fim", async () => {
    const { rede } = montar();
    const item = arquivo("IMG_1.JPG");
    queCai(rede, 1);
    expect((await textos(item, rede)).at(-1)).toBe("Enviando: 50%");
    expect(await textos(item, rede)).toEqual([
      // uma vez ao pegar o lugar, e outra quando ele começa a subir
      "Enviando de novo: 0% (de novo)",
      "Enviando de novo: 0% (de novo)",
      "Enviando de novo: 100% (de novo)",
      "Enviando de novo: 100% (de novo)",
    ]);
  });

  test("dado o arquivo que volta a um lugar, então a primeira notícia dele já é a do que ele vai fazer", async () => {
    const primeira = async (preparar: (item: ArquivoParaEnviar, rede: Rede) => void) => {
      const { rede } = montar();
      const item = arquivo("IMG_1.JPG");
      preparar(item, rede);
      const ouvidos: string[] = [];
      const enviar = () =>
        enviarArquivo(item, passo, rede, (texto) => ouvidos.push(texto)).catch(() => {});
      await enviar();
      ouvidos.splice(0);
      await enviar();
      return ouvidos[0];
    };
    expect(await primeira((_, rede) => queCai(rede, 1))).toBe("Enviando de novo: 0%");
    // o original já está no bucket, e só falta gravar: a barra não volta
    const semGravar = async (item: ArquivoParaEnviar) => {
      const { rede, responde, falhar } = montar();
      responde.set("gravar", semResposta);
      await falhar(item);
      responde.clear();
      const ouvidos: string[] = [];
      await enviarArquivo(item, passo, rede, (texto) => ouvidos.push(texto));
      return ouvidos;
    };
    expect(new Set(await semGravar(arquivo("IMG_1.JPG")))).toEqual(new Set(["Enviando: 100%"]));
  });

  test("dado o que já estava no bucket e, noutro envio, trocou de lugar, então ele começa como os outros", async () => {
    const { rede, responde, falhar } = montar();
    const item = arquivo("IMG_1.JPG", { escolha: { dia: "dia-1" } });
    responde.set("gravar", semResposta);
    await falhar(item);
    responde.clear();
    item.feito.andou = false;
    const ouvidos: string[] = [];
    await enviarArquivo({ ...item, escolha: { momentoId: 14 } }, passo, rede, (texto) =>
      ouvidos.push(texto),
    );
    expect(ouvidos[0]).toBe("Preparando");
  });

  test("dado o 403 no meio dele, então a URL é trocada, e ele recomeça dizendo que é de novo", async () => {
    const { rede } = montar();
    const { subir } = rede;
    let recusou = false;
    rede.subir = async (url, corpo, headers, sinal, aoAndar) => {
      if (recusou || !url.endsWith("original")) return subir(url, corpo, headers, sinal, aoAndar);
      recusou = true;
      aoAndar(0.5);
      throw new FalhaPut(403);
    };
    expect(await textos(arquivo("IMG_1.JPG"), rede)).toEqual([
      "Enviando: 0%",
      "Enviando: 0%",
      "Enviando: 0%",
      "Enviando: 0%",
      "Enviando: 0%",
      "Enviando: 50%",
      "Enviando de novo: 0% (de novo)",
      "Enviando de novo: 100% (de novo)",
      "Enviando de novo: 100% (de novo)",
    ]);
  });

  test("dada a queda antes de subir um pedaço, então não é de novo: a barra não volta", async () => {
    const { rede, sobe } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("original", null);
    await textos(item, rede);
    sobe.clear();
    expect((await textos(item, rede)).at(-1)).toBe("Enviando: 100%");
  });

  test("dada a queda numa miniatura, então o original começa do jeito de sempre", async () => {
    const { rede, sobe } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", null);
    await textos(item, rede);
    sobe.clear();
    expect((await textos(item, rede)).at(-1)).toBe("Enviando: 100%");
  });
});

describe("continuar de onde parou", () => {
  test("dada a queda no meio do original, quando ele tenta de novo, então só o original sobe, com o mesmo bilhete", async () => {
    const { chamadas, sobe, enviar, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("original", null);
    expect((await falhar(item)).falha).toEqual({ tipo: "put", status: null });
    limpar();
    sobe.clear();
    await expect(enviar(item)).resolves.toMatchObject({ ok: true });
    expect(chamadas).toEqual(["PUT u1/original", "gravar bilhete-1"]);
  });

  test("dado o gravar sem resposta, quando o arquivo desiste, então nada é apagado, e o envio seguinte só pergunta ao banco", async () => {
    const { chamadas, responde, enviar, falhar, desistir, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    responde.set("gravar", semResposta);
    const erro = await falhar(item);
    await expect(desistir(item, erro)).resolves.toEqual({
      ok: false,
      texto:
        "Não enviado: o site não respondeu. Confira a internet: o arquivo fica no lote para enviar de novo.",
    });
    expect(chamadas.filter((c) => c.startsWith("descartar"))).toEqual([]);
    limpar();
    responde.clear();
    await expect(enviar(item)).resolves.toMatchObject({ ok: true });
    expect(chamadas).toEqual(["gravar bilhete-1"]);
  });

  // no motor do Safari, o prazo do arquivo pode vencer entre a resposta chegar e ela ser lida
  test("dada a resposta do gravar que chega quando o arquivo acabou de largar o lugar, então ela não conta: nada é apagado, e o envio seguinte só pergunta ao banco", async () => {
    const { chamadas, responde, rede, enviar, desistir, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    const largou = new AbortController();
    responde.set("gravar", () => {
      largou.abort();
      return { destino: NO_DIA_2 };
    });
    await enviarArquivo(item, passoQueLarga(largou), rede, () => {}).catch(() => {});
    await desistir(item, new Travou({ tipo: "parado" }));
    expect(chamadas.filter((c) => c.startsWith("descartar"))).toEqual([]);
    limpar();
    responde.clear();
    await expect(enviar(item)).resolves.toMatchObject({ ok: true });
    expect(chamadas).toEqual(["gravar bilhete-1"]);
  });

  // o primeiro gravar ainda pode chegar ao banco, e nenhuma recusa que venha depois o desmente
  describe("dado um gravar sem resposta e, depois dele, uma recusa", () => {
    const recusas = [
      [{ falha: "banco" }, /^Não enviado: o banco recusou o registro\./],
      [{ erro: "A foto não entra: o ajuste mudou." }, /^A foto não entra: o ajuste mudou\.$/],
    ] as const;
    test.each(recusas)("%j: nada é apagado, o bilhete fica, e a tela mostra o motivo que veio", async (recusa, motivo) => {
      const { chamadas, responde, enviar, falhar, terminar, limpar } = montar();
      const item = arquivo("IMG_1.JPG");
      responde.set("gravar", semResposta);
      await falhar(item);
      responde.set("gravar", () => recusa);
      const { ok, texto } = await terminar(item);
      expect(ok).toBe(false);
      expect(texto).toMatch(motivo);
      expect(chamadas.filter((c) => c.startsWith("descartar"))).toEqual([]);
      limpar();
      responde.clear();
      await expect(enviar(item)).resolves.toMatchObject({ ok: true });
      expect(chamadas).toEqual(["gravar bilhete-1"]);
    });
  });

  test("dado o arquivo que desiste, quando o site acha o registro dele, então ele conta como enviado", async () => {
    const { responde, terminar } = montar();
    responde.set("gravar", () => ({ falha: "banco" }));
    responde.set("descartar", () => ({ ok: false, destino: NO_DIA_2 }));
    await expect(terminar(arquivo("IMG_1.JPG"))).resolves.toEqual({
      ok: true,
      texto: "Enviado: Origami, Dia 2, pela data e hora.",
    });
  });

  test("dado o arquivo que não chegou ao gravar, quando ele desiste, então o que subiu é apagado, e o envio seguinte começa de novo", async () => {
    const { chamadas, sobe, enviar, falhar, desistir, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("original", null);
    await falhar(item);
    limpar();
    const { texto } = await desistir(item, new Travou({ tipo: "parado" }));
    expect(texto).toBe(
      "Não enviado: o envio ficou 1 minuto parado, duas vezes. O arquivo fica no lote para enviar de novo.",
    );
    expect(chamadas).toEqual(["descartar bilhete-1"]);
    limpar();
    sobe.clear();
    await enviar(item);
    expect(chamadas).toEqual([
      "assinar",
      "PUT u2/thumb",
      "PUT u2/media",
      "PUT u2/original",
      "gravar bilhete-2",
    ]);
  });

  test("dado o lugar trocado entre um envio e outro, então o que subiu com o antigo é descartado, e a assinatura leva o novo", async () => {
    const { chamadas, sobe, enviar, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG", { escolha: { dia: "dia-1" } });
    sobe.set("original", null);
    await falhar(item);
    limpar();
    sobe.clear();
    await enviar({ ...item, escolha: { momentoId: 14 } });
    expect(chamadas).toEqual([
      "descartar bilhete-1",
      "assinar",
      "PUT u2/thumb",
      "PUT u2/media",
      "PUT u2/original",
      "gravar bilhete-2",
    ]);
  });

  test("dado o lugar trocado, mas o arquivo já no acervo, então ele conta como enviado, no lugar em que está", async () => {
    const { chamadas, responde, enviar, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG", { escolha: { dia: "dia-1" } });
    responde.set("gravar", semResposta);
    await falhar(item);
    limpar();
    responde.set("descartar", () => ({
      ok: false,
      destino: { tipo: "dia", dia: "Dia 1", momentoSumiu: false },
    }));
    await expect(enviar({ ...item, escolha: { momentoId: 14 } })).resolves.toEqual({
      ok: true,
      texto: "Enviado: Dia 1, sem momento, à mão.",
    });
    expect(chamadas).toEqual(["descartar bilhete-1"]);
  });

  test("dado o lugar trocado depois de um gravar sem resposta, então a tela só pergunta se ele entrou: o que subiu fica, porque o registro pode chegar atrasado", async () => {
    const { responde, sobe, enviar, falhar, rede } = montar();
    const pedir = vi.spyOn(rede, "pedir");
    const perguntas = () =>
      pedir.mock.calls.map(([corpo]) => corpo).filter((c) => (c as { intent: string }).intent === "descartar");
    const semRegistro = arquivo("IMG_1.JPG", { escolha: { dia: "dia-1" } });
    responde.set("gravar", semResposta);
    await falhar(semRegistro);
    responde.delete("gravar");
    await enviar({ ...semRegistro, escolha: { momentoId: 14 } });
    expect(perguntas()).toEqual([
      { intent: "descartar", bilhete: "bilhete-1", soPerguntar: true },
    ]);
    // o que nem chegou a pedir o registro sai do bucket, como antes
    pedir.mockClear();
    const semGravar = arquivo("IMG_2.JPG", { escolha: { dia: "dia-1" } });
    sobe.set("original", null);
    await falhar(semGravar);
    sobe.clear();
    await enviar({ ...semGravar, escolha: { momentoId: 14 } });
    expect(perguntas()).toEqual([
      { intent: "descartar", bilhete: "bilhete-3", soPerguntar: false },
    ]);
  });

  test("dado o lugar trocado depois de um gravar sem resposta, então a dúvida era do bilhete antigo: se o novo desiste, o que subiu é apagado", async () => {
    const { chamadas, responde, sobe, falhar, desistir } = montar();
    const item = arquivo("IMG_1.JPG", { escolha: { dia: "dia-1" } });
    responde.set("gravar", semResposta);
    await falhar(item);
    const trocado = { ...item, escolha: { momentoId: 14 } };
    sobe.set("original", 400);
    await desistir(trocado, await falhar(trocado));
    expect(chamadas.at(-1)).toBe("descartar bilhete-2");
  });
});

describe("a URL assinada, que vale 15 minutos", () => {
  test.each([
    [9, "PUT u1/thumb"],
    [11, "renovar bilhete-1"],
  ])("dada uma espera de %i minutos, então a primeira coisa é %s", async (minutos, primeira) => {
    const { chamadas, sobe, enviar, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", null);
    await falhar(item);
    limpar();
    sobe.clear();
    vi.setSystemTime(Date.now() + minutos * 60_000);
    await enviar(item);
    expect(chamadas[0]).toBe(primeira);
  });

  test("dada uma pausa de meia hora, então as URLs são trocadas uma vez, antes de o arquivo subir", async () => {
    const { chamadas, sobe, enviar, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", null);
    await falhar(item);
    limpar();
    sobe.clear();
    vi.setSystemTime(Date.now() + 30 * 60_000);
    await enviar(item);
    expect(chamadas).toEqual([
      "renovar bilhete-1",
      "PUT u2/thumb",
      "PUT u2/media",
      "PUT u2/original",
      "gravar bilhete-1",
    ]);
  });

  test("dada essa pausa, quando o site não troca as URLs, então o arquivo tenta com as que tem", async () => {
    const { chamadas, sobe, responde, enviar, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", null);
    await falhar(item);
    limpar();
    sobe.clear();
    responde.set("renovar", () => ({ erro: "Bilhete inválido." }));
    vi.setSystemTime(Date.now() + 30 * 60_000);
    await enviar(item);
    expect(chamadas.slice(0, 2)).toEqual(["renovar bilhete-1", "PUT u1/thumb"]);
  });

  test("dado o arquivo que larga o lugar com a troca no ar, quando ela chega, então ele não sobe nem mexe na barra", async () => {
    const { chamadas, sobe, responde, rede, falhar, limpar } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", null);
    await falhar(item);
    limpar();
    sobe.clear();
    vi.setSystemTime(Date.now() + 30 * 60_000);
    const largou = new AbortController();
    responde.set("renovar", () => {
      largou.abort();
      return { urls: { thumb: "u2/thumb" } };
    });
    const status: string[] = [];
    await enviarArquivo(item, passoQueLarga(largou), rede, (texto) => status.push(texto)).catch(() => {});
    expect(chamadas).toEqual(["renovar bilhete-1"]);
    expect(status).toEqual(["Preparando"]);
  });

  // Entre a troca chegar e o PUT começar, o código espera algumas vezes, e o arquivo pode largar
  // o lugar em qualquer uma delas.
  test.each([
    ["passou do prazo", 30, null],
    ["o R2 respondeu 403", 0, 403],
  ])("dada a URL trocada porque %s, quando o arquivo larga o lugar logo depois, então nenhum envio começa", async (_, minutos, status) => {
    for (let depois = 1; depois <= 10; depois++) {
      const { sobe, responde, rede, falhar } = montar();
      const item = arquivo("IMG_1.JPG");
      sobe.set("thumb", null);
      await falhar(item);
      if (status === null) sobe.clear();
      else sobe.set("thumb", status);
      vi.setSystemTime(Date.now() + minutos * 60_000);
      const largou = new AbortController();
      responde.set("renovar", () => {
        void (async () => {
          for (let i = 0; i < depois; i++) await null;
          largou.abort();
        })();
        return { urls: { thumb: "u2/thumb", media: "u2/media", original: "u2/original" } };
      });
      const { subir } = rede;
      let comecouTarde = false;
      rede.subir = (url, corpo, headers, sinal, aoAndar) => {
        comecouTarde ||= sinal.aborted;
        return subir(url, corpo, headers, sinal, aoAndar);
      };
      await enviarArquivo(item, passoQueLarga(largou), rede, () => {}).catch(() => {});
      expect(comecouTarde, `${depois} passos depois da resposta`).toBe(false);
    }
  });

  test("dado um 403, então ela é trocada e o arquivo sobe de novo; dado outro 403 em seguida, então ele falha", async () => {
    const { chamadas, sobe, falhar, desistir } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", 403);
    const erro = await falhar(item);
    expect(erro).not.toBeInstanceOf(SemResposta);
    const { texto } = await desistir(item, erro);
    expect(texto).toMatch(/^Não enviado: o envio parou com erro 403\./);
    expect(chamadas).toEqual([
      "preparar",
      "assinar",
      "PUT u1/thumb",
      "renovar bilhete-1",
      "PUT u2/thumb",
      "descartar bilhete-1",
    ]);
  });

  test("dado um 403, quando o site não troca as URLs, então o motivo é o erro 403", async () => {
    const { chamadas, sobe, responde, falhar, desistir } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("thumb", 403);
    responde.set("renovar", () => ({ erro: "Bilhete inválido." }));
    const { texto } = await desistir(item, await falhar(item));
    expect(texto).toMatch(/^Não enviado: o envio parou com erro 403\./);
    // e o arquivo não sobe outra vez para a mesma recusa
    expect(chamadas.filter((c) => c.startsWith("PUT"))).toEqual(["PUT u1/thumb"]);
  });
});

test("dado quem parou e envia de novo, com os bilhetes que já tinha, então a tela ainda sabe onde fica o bucket", async () => {
  const perguntados: string[] = [];
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", async (endereco: string, { method }: RequestInit) => {
    if (method === "POST") {
      return Response.json({ urls: { original: "https://fotos.teste/chave?assinada" } });
    }
    perguntados.push(endereco);
    return new Response(null, { status: 204 });
  });
  await redeDoNavegador("/acao").pedir({ intent: "assinar" }, new AbortController().signal);
  // o segundo envio começa sem pedir assinatura nenhuma
  await redeDoNavegador("/acao").conferir();
  vi.unstubAllGlobals();
  expect(perguntados).toEqual(["/acao", "https://fotos.teste"]);
});

describe("o que vale repetir e o que não vale", () => {
  test("erro que costuma passar volta para a fila; recusa, não", async () => {
    for (const [status, passa] of [
      [null, true],
      [408, true],
      [429, true],
      [500, true],
      [503, true],
      [400, false],
      [413, false],
    ] as const) {
      const { sobe, falhar } = montar();
      sobe.set("original", status);
      const erro = await falhar(arquivo("IMG_1.JPG"));
      expect(erro instanceof SemResposta, String(status)).toBe(passa);
    }
  });

  test("dado o arquivo que saiu do computador no meio do envio, então a culpa não é da conexão", async () => {
    const { rede, sobe, falhar, desistir } = montar();
    rede.legivel = async () => false;
    sobe.set("original", null);
    const item = arquivo("IMG_1.JPG");
    const erro = await falhar(item);
    expect(erro).not.toBeInstanceOf(SemResposta);
    const { texto } = await desistir(item, erro);
    expect(texto).toMatch(/^Não enviado: o navegador não conseguiu mais ler o arquivo\./);
  });

  test("dado o banco que recusa o registro, então vale repetir, e o que subiu continua lá", async () => {
    const { chamadas, responde, falhar, desistir } = montar();
    const item = arquivo("IMG_1.JPG");
    responde.set("gravar", () => ({ falha: "banco" }));
    const erro = await falhar(item);
    expect(erro).toBeInstanceOf(SemResposta);
    expect(chamadas.at(-1)).toBe("gravar bilhete-1");
    const { texto } = await desistir(item, erro);
    expect(texto).toMatch(/^Não enviado: o banco recusou o registro\./);
    // o banco respondeu que o registro não está lá: agora pode apagar
    expect(chamadas.at(-1)).toBe("descartar bilhete-1");
  });

  test("dado o lugar que o servidor não aceita, então o arquivo volta sem ele, e nada sobe", async () => {
    const { chamadas, responde, enviar } = montar();
    responde.set("assinar", () => ({ recusa: "momento-sumiu" }));
    const item = arquivo("IMG_1.JPG", { escolha: { momentoId: 14 }, nomeDoMomento: "Origami" });
    await expect(enviar(item)).resolves.toEqual({
      ok: false,
      texto:
        "Não enviado: Origami não está mais no cronograma. Escolha outro lugar e envie de novo.",
      lugarRecusado: true,
    });
    expect(chamadas).toEqual(["preparar", "assinar"]);
  });

  test("dado o site que não assina, com um motivo, então nada sobe, e o motivo vai para a tela", async () => {
    const { chamadas, responde, enviar } = montar();
    responde.set("assinar", () => ({ erro: "A foto não entra: a data fica fora do limite." }));
    await expect(enviar(arquivo("IMG_1.JPG"))).resolves.toEqual({
      ok: false,
      texto: "A foto não entra: a data fica fora do limite.",
    });
    expect(chamadas).toEqual(["preparar", "assinar"]);
  });

  test("dada a recusa do registro com um motivo, então o motivo vai para a tela e o que subiu é apagado", async () => {
    const { chamadas, responde, terminar } = montar();
    responde.set("gravar", () => ({ erro: "A foto não entra: o ajuste mudou." }));
    await expect(terminar(arquivo("IMG_1.JPG"))).resolves.toEqual({
      ok: false,
      texto: "A foto não entra: o ajuste mudou.",
    });
    expect(chamadas.at(-1)).toBe("descartar bilhete-1");
  });

  test("dado o descartar que também fica sem resposta, então o arquivo falha do mesmo jeito, com o motivo dele", async () => {
    const { responde, sobe, falhar, desistir } = montar();
    const item = arquivo("IMG_1.JPG");
    sobe.set("original", 400);
    responde.set("descartar", semResposta);
    const { texto } = await desistir(item, await falhar(item));
    expect(texto).toMatch(/^Não enviado: o envio parou com erro 400\./);
  });

  test("dado o registro recusado com um motivo, quando a pessoa para no meio da limpeza, então o envio acaba na hora, com o motivo", async () => {
    const { rede, responde } = montar();
    responde.set("gravar", () => ({ erro: "A foto não entra: o ajuste mudou." }));
    const { pedir } = rede;
    // a rede ficou muda, e o descartar não tem resposta
    rede.pedir = (corpo, sinal) =>
      (corpo as { intent: string }).intent !== "descartar"
        ? pedir(corpo, sinal)
        : new Promise((_, recusar) =>
            sinal.addEventListener("abort", () => recusar(new Error("largado"))),
          );
    const { fila, terminados, acabou } = naFila(rede, arquivo("IMG_1.JPG"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(acabou).not.toHaveBeenCalled();
    fila.parar();
    await vi.advanceTimersByTimeAsync(0);
    expect(acabou).toHaveBeenCalledWith([]);
    expect(terminados).toEqual(["A foto não entra: o ajuste mudou."]);
  });

  test("dado um erro que ninguém previu, então a frase é a do erro na página", async () => {
    const { desistir } = montar();
    const { texto } = await desistir(arquivo("IMG_1.JPG"), new Error("defeito"));
    expect(texto).toMatch(/^Não enviado: o envio deste arquivo parou por um erro na página\./);
  });
});

describe("abrir o arquivo no navegador", () => {
  const { preparar } = redeDoNavegador("/acao");
  const { signal } = new AbortController();
  const naoAbre = (item: ArquivoParaEnviar) => preparar(item, signal).catch((erro) => erro);
  const video = arquivo("teatro.mp4", { ehVideo: true });

  test("dado o conversor de HEIC que não foi baixado, então o que falhou foi a conexão", async () => {
    vi.mocked(derivadasDeFoto).mockRejectedValueOnce(new SemConversor());
    const erro = await naoAbre(arquivo("IMG_1.HEIC"));
    expect(erro).toBeInstanceOf(SemResposta);
    expect(erro.falha).toEqual({ tipo: "conversor" });
  });

  test("dado o arquivo que saiu do computador, então a culpa não é da foto", async () => {
    vi.mocked(derivadasDeFoto).mockRejectedValueOnce(new Error("defeito"));
    const item = arquivo("IMG_1.JPG");
    item.arquivo.slice = () => {
      throw new Error("NotReadableError");
    };
    expect((await naoAbre(item)).falha).toEqual({ tipo: "arquivo" });
  });

  test("dado o arquivo que está lá e o navegador não abre, então é defeito dele", async () => {
    vi.mocked(derivadasDeFoto).mockRejectedValueOnce(new Error("defeito"));
    vi.mocked(derivadasDeVideo).mockRejectedValueOnce(new Error("defeito"));
    expect((await naoAbre(arquivo("IMG_1.JPG"))).falha).toEqual({ tipo: "foto" });
    expect((await naoAbre(video)).falha).toEqual({ tipo: "video" });
  });

  test("dado o vídeo que o cartão já abriu, então ele não é aberto de novo", async () => {
    vi.mocked(derivadasDeVideo).mockClear();
    const pronto = { largura: 40, altura: 30, duracao: 8, thumb: derivada("t"), poster: derivada("p") };
    await expect(preparar({ ...video, video: pronto }, signal)).resolves.toMatchObject({
      duracao: 8,
      segunda: pronto.poster,
    });
    expect(derivadasDeVideo).not.toHaveBeenCalled();
  });

  test("dado o arquivo que passa 1 minuto abrindo, então quem o abre fica sabendo que ele largou o lugar", async () => {
    const { rede } = montar();
    const sinais: AbortSignal[] = [];
    rede.preparar = (_, sinal) => {
      sinais.push(sinal);
      return new Promise(() => {});
    };
    naFila(rede, arquivo("IMG_1.JPG"));
    await vi.advanceTimersByTimeAsync(59_000);
    expect(sinais.map((s) => s?.aborted)).toEqual([false]);
    await vi.advanceTimersByTimeAsync(2_000);
    // a primeira vez foi largada, e a segunda já começou
    expect(sinais.map((s) => s?.aborted)).toEqual([true, false]);
  });

  test("dado o sinal da fila, então ele chega às derivadas, da foto e do vídeo", async () => {
    const foto = arquivo("IMG_1.JPG");
    vi.mocked(derivadasDeFoto).mockRejectedValueOnce(new Error("defeito"));
    vi.mocked(derivadasDeVideo).mockRejectedValueOnce(new Error("defeito"));
    for (const item of [foto, video]) await preparar(item, signal).catch(() => {});
    expect(derivadasDeFoto).toHaveBeenLastCalledWith(foto.arquivo, "image/jpeg", signal);
    expect(derivadasDeVideo).toHaveBeenLastCalledWith(video.arquivo, signal);
  });
});
