import { describe, expect, test } from "vitest";
import type { MetadadosExif } from "./exif";
import { diasDoRetiro } from "./galeria";
import type { AjusteDoBanco } from "./relogio";
import {
  barraDoLote,
  cartoesDoLote,
  cliqueNoX,
  colunaDoLote,
  lerLugares,
  linhasDoCartao,
  marcarNoLote,
  mudarMarcacao,
  opcaoDeLugar,
  previaDoCartao,
  rotuloPelaLista,
  SEM_MARCACAO,
  vizinhoDoTirado,
  type ArquivoDaTela,
  type Cronograma,
  type Marcacao,
} from "./tela-do-lote";
import { avisosDoLote, textoResumo, vaiNoEnvio } from "./upload";

// Tudo sintético: datas de 2099, nomes e câmera inventados.
const DIAS = diasDoRetiro({
  data_pre: "2099-03-07",
  data_dia1: "2099-03-13",
  data_dia2: "2099-03-14",
  data_dia3: "2099-03-15",
});
const AJUSTE: AjusteDoBanco = {
  aparelho_marca: "CamTeste",
  aparelho_modelo: "Alfa",
  aparelho_serial: null,
  minutos: -1800,
  origem: "camera",
  referencia_lida: "2099-03-14 18:00:00",
  referencia_certa: "2099-03-13 12:00:00",
  criado_em: "2099-03-16 09:00:00",
};
const CRONOGRAMA: Cronograma = {
  dias: DIAS,
  momentos: [
    {
      id: 7,
      nome: "Momento A",
      dia: "2099-03-14",
      inicio: "2099-03-14 09:00:00",
      fim: "2099-03-14 11:00:00",
    },
  ],
  eventos: [],
  ajustes: [AJUSTE],
};
// Momento A, na fila, das 09:00 às 11:00, e Momento B ao mesmo tempo, das 09:30 às 11:30.
const comDois = (recebe: 0 | 1): Cronograma => ({
  ...CRONOGRAMA,
  momentos: [
    ...CRONOGRAMA.momentos,
    {
      id: 8,
      nome: "Momento B",
      dia: "2099-03-14",
      inicio: "2099-03-14 09:30:00",
      fim: "2099-03-14 11:30:00",
      ao_mesmo_tempo: 1,
      recebe_fotos: recebe,
    },
  ],
});
const SEM_EXIF: MetadadosExif = { capturadaEm: null, marca: null, modelo: null, serial: null };

let proximo = 0;
const arquivo = (dados: Partial<ArquivoDaTela> = {}): ArquivoDaTela => ({
  id: proximo++,
  ehVideo: false,
  exif: { ...SEM_EXIF, capturadaEm: "2099-03-14 09:41:00" },
  recusa: null,
  escolha: null,
  falha: null,
  ...dados,
});
const semData = (dados: Partial<ArquivoDaTela> = {}) => arquivo({ exif: SEM_EXIF, ...dados });
const video = (dados: Partial<ArquivoDaTela> = {}) =>
  arquivo({ ehVideo: true, exif: SEM_EXIF, ...dados });
const foraDoLimite = (dados: Partial<ArquivoDaTela> = {}) =>
  arquivo({
    exif: { capturadaEm: "1970-01-01 00:12:00", marca: "CamTeste", modelo: "Alfa", serial: null },
    ...dados,
  });
const recusado = () => arquivo({ exif: SEM_EXIF, recusa: "Tipo não suportado: .CR3 (SINT.CR3)" });

const NAO_ENTRA =
  "Não entra: com o ajuste de 30 h para trás de CamTeste Alfa, a foto de 01/01/1970 00:12 cairia em 30/12/1969 18:12, antes de 1970, que é o limite da data de captura. Escolha o lugar dela em Organizar manualmente.";
const CAIU = "Não enviado: a conexão caiu durante o envio.";

// o que os avisos do lote dizem
const avisos = (itens: ArquivoDaTela[], manual: boolean, cronograma: Cronograma) => {
  const lugares = lerLugares(itens, manual, cronograma);
  return avisosDoLote(itens.map((i) => lugares[i.id].conta), manual);
};

// o que o cartão de um arquivo só diz
function cartao(a: ArquivoDaTela, manual = false, medidas = { tamanho: 1000, duracao: null as number | null }) {
  return linhasDoCartao(a, lerLugares([a], manual, CRONOGRAMA)[a.id], medidas);
}

describe("lerLugares: o que o resumo, o botão, a coluna e o cartão sabem de cada arquivo", () => {
  test("dada uma foto barrada pelo limite, então o resumo e o botão contam um a menos; com lugar à mão, contam com ela; com o modo à mão desligado, descontam de novo", () => {
    const outra = arquivo();
    const barrada = foraDoLimite();
    const contar = (itens: ArquivoDaTela[], manual: boolean) => {
      const lugares = lerLugares(itens, manual, CRONOGRAMA);
      return [
        textoResumo(itens.map((i) => lugares[i.id].conta)).paraEnviar,
        rotuloPelaLista(itens.filter((i) => vaiNoEnvio(lugares[i.id].conta))),
      ];
    };
    expect(contar([outra, barrada], false)).toEqual(["1 foto para enviar.", "Enviar 1 arquivo"]);
    expect(contar([outra, barrada], true)).toEqual(["1 foto para enviar.", "Enviar 1 arquivo"]);
    const comLugar = { ...barrada, escolha: { dia: "dia-2" } };
    expect(contar([outra, comLugar], true)).toEqual(["2 fotos para enviar.", "Enviar 2 arquivos"]);
    expect(contar([outra, comLugar], false)).toEqual(["1 foto para enviar.", "Enviar 1 arquivo"]);
  });

  test("dado o momento escolhido que saiu do cronograma, então a escolha não vale, e a foto fora do limite volta a ser barrada", () => {
    const perdida = foraDoLimite({ escolha: { momentoId: 99 } });
    const { limite, conta } = lerLugares([perdida], true, CRONOGRAMA)[perdida.id];
    expect(limite).toBe(NAO_ENTRA);
    expect(vaiNoEnvio(conta)).toBe(false);
  });

  test("dada uma foto num horário com dois momentos, então o aviso diz para onde ela vai: quem está do lado e recebe, ou a fila", () => {
    expect(avisos([arquivo()], false, comDois(1))).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Momento B.",
    ]);
    expect(avisos([arquivo()], false, comDois(0))).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Momento A.",
    ]);
    expect(avisos([arquivo()], false, CRONOGRAMA)).toEqual([]);
  });

  test("dada uma foto num horário com três, então o aviso diz mais de um momento", () => {
    const [a, b] = comDois(1).momentos;
    const comTres: Cronograma = {
      ...CRONOGRAMA,
      momentos: [a, b, { ...b, id: 9, nome: "Momento C", recebe_fotos: 0 }],
    };
    expect(avisos([arquivo()], false, comTres)).toEqual([
      "1 foto cai num horário com mais de um momento. Ela vai para Momento B.",
    ]);
  });

  test("dada a câmera com ajuste, então vale a hora corrigida: a que cai no horário dos dois conta, e a que sai de lá não", () => {
    const naCamera = (capturadaEm: string) =>
      arquivo({ exif: { capturadaEm, marca: "CamTeste", modelo: "Alfa", serial: null } });
    // 30 h para trás: a primeira cai em 14/03 às 10:00, e a segunda, em 13/03 às 04:00
    expect(avisos([naCamera("2099-03-15 16:00:00")], false, comDois(1))).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Momento B.",
    ]);
    expect(avisos([naCamera("2099-03-14 10:00:00")], false, comDois(1))).toEqual([]);
  });

  test("dadas a foto sem data, a barrada, o vídeo e a de lugar à mão, então nenhuma conta como a de um horário com dois momentos", () => {
    const aMao = arquivo({ escolha: { momentoId: 7 } });
    const lote = [semData(), foraDoLimite(), video(), aMao];
    expect(avisos(lote, true, comDois(1))).toEqual([
      "1 foto sem data e sem lugar escolhido vai para Geral.",
      "1 vídeo sem lugar escolhido vai para Geral.",
    ]);
    // no automático a marca não vale, e a foto volta a contar
    expect(avisos([aMao], false, comDois(1))).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Momento B.",
    ]);
  });

  test("dado um horário em que ninguém recebe, então o aviso diz o evento do dia ou Geral", () => {
    const soDoLado: Cronograma = {
      ...CRONOGRAMA,
      momentos: comDois(0).momentos.map((m) => ({ ...m, ao_mesmo_tempo: 1, recebe_fotos: 0 })),
    };
    expect(avisos([arquivo()], false, soDoLado)).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Geral.",
    ]);
    const eventos = [{ id: 3, nome: "Evento C", data: "2099-03-14", horario: null }];
    expect(avisos([arquivo()], false, { ...soDoLado, eventos })).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Evento C.",
    ]);
  });

  test("dado um arquivo recusado, então ele não vai no envio", () => {
    const r = recusado();
    expect(vaiNoEnvio(lerLugares([r], false, CRONOGRAMA)[r.id].conta)).toBe(false);
  });
});

describe("linhasDoCartao", () => {
  test("dada uma foto com data, então o cartão diz a data e o lugar pela data", () => {
    expect(cartao(arquivo())).toEqual({
      detalhe: "14/03/2099 09:41",
      lugar: "Pela data: Momento A, Dia 2",
      aMao: false,
      motivo: null,
    });
  });

  test("dada uma foto sem data e sem lugar à mão, então o cartão diz só Sem data: Geral", () => {
    expect(cartao(semData())).toMatchObject({ detalhe: null, lugar: "Sem data: Geral" });
    expect(cartao(semData(), true)).toMatchObject({ detalhe: null, lugar: "Sem data: Geral" });
  });

  test("dada uma foto sem data com lugar à mão, então ele diz Sem data e o lugar; com o modo à mão desligado, volta o lugar pela data", () => {
    const foto = semData({ escolha: { momentoId: 7 } });
    expect(cartao(foto, true)).toMatchObject({
      detalhe: "Sem data",
      lugar: "À mão: Momento A, Dia 2",
      aMao: true,
    });
    expect(cartao(foto, false)).toMatchObject({
      detalhe: null,
      lugar: "Sem data: Geral",
      aMao: false,
    });
  });

  test("dado um vídeo sem lugar, então o cartão diz o tamanho, a duração e Sem lugar: Geral", () => {
    const medidas = { tamanho: 87 * 1024 ** 2, duracao: 66 };
    expect(cartao(video(), false, medidas)).toMatchObject({
      detalhe: "Vídeo · 87 MB · 1:06",
      lugar: "Sem lugar: Geral",
    });
  });

  test("dado um vídeo cuja duração ainda não foi lida, então a linha fica sem ela", () => {
    const medidas = { tamanho: 87 * 1024 ** 2, duracao: null };
    expect(cartao(video(), false, medidas).detalhe).toBe("Vídeo · 87 MB");
  });

  test("dada uma foto barrada, então o cartão mostra o motivo, sem o nome do arquivo, e não diz para onde ela vai", () => {
    expect(cartao(foraDoLimite())).toEqual({
      detalhe: "01/01/1970 00:12, sem data: a hora corrigida fica fora do limite",
      lugar: null,
      aMao: false,
      motivo: NAO_ENTRA,
    });
  });

  test("dada a foto barrada com lugar à mão, então o motivo sai e o lugar aparece", () => {
    expect(cartao(foraDoLimite({ escolha: { dia: "dia-2" } }), true)).toMatchObject({
      lugar: "À mão: Dia 2, sem momento",
      aMao: true,
      motivo: null,
    });
  });

  test("dado um arquivo que falhou, então o motivo é o da falha; se a foto também está barrada, o da barrada vence", () => {
    expect(cartao(arquivo({ falha: CAIU })).motivo).toBe(CAIU);
    expect(cartao(foraDoLimite({ falha: CAIU })).motivo).toBe(NAO_ENTRA);
  });
});

describe("cartoesDoLote: quais aparecem e quais o Mostrar esconde", () => {
  const comData = arquivo();
  const sem = semData();
  const filme = video();
  const colocada = arquivo({ escolha: { dia: "dia-1" } });
  const lote = [comData, sem, recusado(), filme, colocada];
  const aVista = (manual: boolean, mostrar: Parameters<typeof cartoesDoLote>[3]) =>
    cartoesDoLote(lote, lerLugares(lote, manual, CRONOGRAMA), manual, mostrar)
      .filter((c) => c.aVista)
      .map((c) => c.arquivo);

  test("dado o modo à mão, então o filtro esconde os outros, e nenhum sai da lista", () => {
    expect(aVista(true, "todos")).toEqual([comData, sem, filme, colocada]);
    expect(aVista(true, "sem-lugar")).toEqual([comData, sem, filme]);
    expect(aVista(true, "sem-data")).toEqual([sem]);
    expect(aVista(true, "videos")).toEqual([filme]);
    const lugares = lerLugares(lote, true, CRONOGRAMA);
    expect(cartoesDoLote(lote, lugares, true, "videos").map((c) => c.arquivo)).toEqual([
      comData,
      sem,
      filme,
      colocada,
    ]);
  });

  test("dado o filtro em vídeos, quando o modo à mão é desligado, então todos aparecem; ligado de novo, o filtro volta", () => {
    expect(aVista(true, "videos")).toEqual([filme]);
    expect(aVista(false, "videos")).toEqual([comData, sem, filme, colocada]);
    expect(aVista(true, "videos")).toEqual([filme]);
  });
});

describe("colunaDoLote: o que a coluna mostra em cada momento", () => {
  const coluna = (dados: Partial<Parameters<typeof colunaDoLote>[0]>) =>
    colunaDoLote({
      fase: "parado",
      escolhidos: 0,
      cartoes: 0,
      fim: null,
      janelaAberta: false,
      ...dados,
    });

  test("sem lote: Escolher arquivos em azul cheio e a explicação", () => {
    expect(coluna({})).toEqual({
      cheio: "escolher",
      podeEscolher: true,
      explicacao: true,
      frase: null,
      problemas: false,
      cartoes: false,
    });
  });

  test("lendo, sem lote: o mesmo, com o botão desligado e a frase da leitura", () => {
    expect(coluna({ fase: "lendo" })).toEqual({
      cheio: "escolher",
      podeEscolher: false,
      explicacao: true,
      frase: "leitura",
      problemas: false,
      cartoes: false,
    });
  });

  test("lote pronto: o botão cheio é o Enviar, e a explicação dá lugar ao resumo", () => {
    expect(coluna({ escolhidos: 162, cartoes: 12 })).toEqual({
      cheio: "enviar",
      podeEscolher: true,
      explicacao: false,
      frase: "resumo",
      problemas: true,
      cartoes: true,
    });
  });

  test("lendo mais arquivos, com lote: a frase da leitura no lugar do resumo, dos problemas e dos avisos, e os cartões ficam", () => {
    expect(coluna({ fase: "lendo", escolhidos: 12, cartoes: 12 })).toEqual({
      cheio: "enviar",
      podeEscolher: false,
      explicacao: false,
      frase: "leitura",
      problemas: false,
      cartoes: true,
    });
  });

  test("todos recusados: o resumo e a lista, com Escolher arquivos em azul cheio e sem cartões", () => {
    expect(coluna({ escolhidos: 3, cartoes: 0 })).toEqual({
      cheio: "escolher",
      podeEscolher: true,
      explicacao: false,
      frase: "resumo",
      problemas: true,
      cartoes: false,
    });
  });

  test("lendo mais arquivos em cima de um lote só de recusados: a frase da leitura, sem a explicação", () => {
    expect(coluna({ fase: "lendo", escolhidos: 3 })).toMatchObject({
      cheio: "escolher",
      podeEscolher: false,
      explicacao: false,
      frase: "leitura",
      problemas: false,
    });
  });

  test("durante o envio: a tela sem lote atrás da janela, com o botão desligado", () => {
    expect(
      coluna({ fase: "enviando", escolhidos: 12, cartoes: 12, janelaAberta: true }),
    ).toEqual({
      cheio: "escolher",
      podeEscolher: false,
      explicacao: true,
      frase: null,
      problemas: false,
      cartoes: false,
    });
  });

  test("terminado o envio, com a janela ainda aberta: a frase do fim é o título dela, e a tela não a repete nem mostra o resumo", () => {
    const fim = "12 arquivos: 9 enviados, 3 não enviados.";
    expect(coluna({ escolhidos: 3, cartoes: 3, fim, janelaAberta: true })).toMatchObject({
      frase: null,
      cartoes: true,
    });
  });

  test("terminado o envio, com a janela ainda aberta e só uma foto barrada no lote: nem resumo nem frase do fim, e o problema fica", () => {
    const fim = "11 arquivos enviados.";
    expect(coluna({ escolhidos: 1, cartoes: 1, fim, janelaAberta: true })).toEqual({
      cheio: "enviar",
      podeEscolher: true,
      explicacao: false,
      frase: null,
      problemas: true,
      cartoes: true,
    });
  });

  test("depois, sem falha: a tela sem lote, com a frase do fim", () => {
    expect(coluna({ fim: "12 arquivos enviados." })).toMatchObject({
      cheio: "escolher",
      explicacao: true,
      frase: "fim",
      cartoes: false,
    });
  });

  test("depois, com o que falhou ou ficou barrado no lote: a frase do fim no lugar do resumo", () => {
    expect(coluna({ escolhidos: 3, cartoes: 3, fim: "3 arquivos: nenhum enviado, 3 não enviados." })).toMatchObject({
      cheio: "enviar",
      explicacao: false,
      frase: "fim",
      problemas: true,
      cartoes: true,
    });
  });
});

describe("barraDoLote: o pé no celular", () => {
  test("sem cartões não há barra; com algo marcado no modo à mão, os botões do lugar tomam o lugar do Enviar", () => {
    expect(barraDoLote(false, true, 3)).toBe(null);
    expect(barraDoLote(true, true, 0)).toBe("enviar");
    expect(barraDoLote(true, true, 3)).toBe("lugar");
  });

  test("dado o modo à mão desligado com arquivos marcados, então o Enviar continua lá", () => {
    expect(barraDoLote(true, false, 3)).toBe("enviar");
  });
});

describe("marcarNoLote", () => {
  const ids = [10, 11, 12, 13, 14];
  const marcar = (atual: number[], ultimo: number | null, id: number, comShift = false) =>
    [...marcarNoLote(new Set(atual), ids, ultimo, id, comShift)].sort();

  test("um toque marca, e outro desmarca", () => {
    expect(marcar([], null, 11)).toEqual([11]);
    expect(marcar([11, 13], 13, 11)).toEqual([13]);
  });

  test("com Shift, marca do último clicado até este, nos dois sentidos", () => {
    expect(marcar([11], 11, 13, true)).toEqual([11, 12, 13]);
    expect(marcar([13], 13, 10, true)).toEqual([10, 11, 12, 13]);
  });

  test("com Shift e sem último clicado à vista, vale como um toque comum", () => {
    expect(marcar([], null, 12, true)).toEqual([12]);
    expect(marcar([], 99, 12, true)).toEqual([12]);
  });

  test("a seleção de antes não é mexida: devolvida a mesma, a tela não se redesenharia", () => {
    const antes = new Set([11]);
    expect(marcarNoLote(antes, ids, null, 12, false)).not.toBe(antes);
    expect([...antes]).toEqual([11]);
  });
});

describe("tirar um arquivo do lote", () => {
  test("o foco vai para o seguinte; era o último, para o anterior; não sobrou, nulo", () => {
    expect(vizinhoDoTirado([10, 11, 12], 11)).toBe(12);
    expect(vizinhoDoTirado([10, 11, 12], 12)).toBe(11);
    expect(vizinhoDoTirado([10], 10)).toBeNull();
  });

  test("dado o segundo clique de um clique duplo no X, então ele não vale; dado o Enter do teclado, vale", () => {
    expect(cliqueNoX(1)).toEqual({ vale: true, peloTeclado: false });
    expect(cliqueNoX(2).vale).toBe(false);
    expect(cliqueNoX(3).vale).toBe(false);
    expect(cliqueNoX(0)).toEqual({ vale: true, peloTeclado: true });
  });
});

describe("rotuloPelaLista: o que o Enviar diz", () => {
  const falhou = { falha: CAIU };
  const nunca = { falha: null };

  test("dado um lote só com falhas, então ele diz de novo", () => {
    expect(rotuloPelaLista([falhou, falhou, falhou])).toBe("Enviar os 3 de novo");
    expect(rotuloPelaLista([falhou])).toBe("Enviar de novo");
  });

  test("dadas 3 falhas e um arquivo que nunca foi enviado, então ele diz quantos vão, sem de novo", () => {
    expect(rotuloPelaLista([falhou, falhou, nunca, falhou])).toBe("Enviar 4 arquivos");
    expect(rotuloPelaLista([nunca])).toBe("Enviar 1 arquivo");
  });

  test("dado um lote sem nada para enviar, então ele diz Enviar 0 arquivos", () => {
    expect(rotuloPelaLista([])).toBe("Enviar 0 arquivos");
  });
});

describe("previaDoCartao: esperando, pronta ou falhou", () => {
  const base = { pronta: false, falhou: false, ehVideo: false, mime: "image/jpeg" };

  test("enquanto a prévia não chega, o vídeo e o HEIC dizem o que são, e a foto comum não diz nada", () => {
    expect(previaDoCartao(base)).toEqual({ chegada: "esperando", texto: null });
    expect(previaDoCartao({ ...base, ehVideo: true, mime: "video/mp4" })).toEqual({
      chegada: "esperando",
      texto: "Vídeo",
    });
    expect(previaDoCartao({ ...base, mime: "image/heic" })).toEqual({
      chegada: "esperando",
      texto: "HEIC",
    });
  });

  test("a que chegou não diz nada, e a que falhou diz Sem prévia", () => {
    expect(previaDoCartao({ ...base, pronta: true, ehVideo: true })).toEqual({
      chegada: "pronta",
      texto: null,
    });
    expect(previaDoCartao({ ...base, falhou: true, ehVideo: true })).toEqual({
      chegada: "falhou",
      texto: "Sem prévia",
    });
  });
});

describe("opcaoDeLugar", () => {
  test("dado um momento, então a opção começa pelo dia: o mesmo nome pode estar em dois", () => {
    expect(opcaoDeLugar("Dia 2", { inicio: "2099-03-14 08:00:00", nome: "Momento A" })).toBe(
      "Dia 2, 08:00 Momento A",
    );
    expect(opcaoDeLugar("Pré-retiro", { inicio: "2099-03-07 09:00:00", nome: "Momento B" })).toBe(
      "Pré-retiro, 09:00 Momento B",
    );
  });

  test("dado o dia sozinho, então ela diz que é sem momento", () => {
    expect(opcaoDeLugar("Dia 2", null)).toBe("Dia 2, sem momento");
  });
});

describe("a escolha à mão que vale é a conferida contra o cronograma de agora", () => {
  // câmera ajustada 30 h para trás: a hora corrigida cai antes de 1970
  const barravel = arquivo({
    exif: {
      capturadaEm: "1970-01-01 00:12:00",
      marca: "CamTeste",
      modelo: "Alfa",
      serial: null,
    },
    escolha: { momentoId: 7 },
  });
  const filme = video({ escolha: { momentoId: 7 } });
  const lote = [barravel, filme];
  const semOMomento: Cronograma = { ...CRONOGRAMA, momentos: [] };
  const naTela = (cronograma: Cronograma, manual = true) => {
    const lugares = lerLugares(lote, manual, cronograma);
    const contas = lote.map((i) => lugares[i.id].conta);
    return {
      paraEnviar: textoResumo(contas).paraEnviar,
      avisos: avisosDoLote(contas, manual),
      semLugar: cartoesDoLote(lote, lugares, true, "sem-lugar")
        .filter((c) => c.aVista)
        .map((c) => c.arquivo),
    };
  };

  test("dado o momento no cronograma, então a foto fora do limite entra sem data, com o aviso, e nada está sem lugar", () => {
    const { paraEnviar, avisos, semLugar } = naTela(CRONOGRAMA);
    expect(paraEnviar).toBe("1 foto e 1 vídeo para enviar.");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("1 foto entra sem data");
    expect(semLugar).toEqual([]);
  });

  test("dado o momento que saiu do cronograma, então nenhum aviso diz que a foto barrada entra, o vídeo volta a ter aviso, e o filtro acha os dois", () => {
    const { paraEnviar, avisos, semLugar } = naTela(semOMomento);
    expect(paraEnviar).toBe("1 vídeo para enviar.");
    expect(avisos).toEqual(["1 vídeo sem lugar escolhido vai para Geral."]);
    expect(semLugar).toEqual(lote);
  });

  test("dado um arquivo com lugar à mão, quando o modo é desligado, então os avisos voltam a contar com ele", () => {
    expect(naTela(CRONOGRAMA, false).avisos).toEqual([
      "1 vídeo sem lugar escolhido vai para Geral.",
    ]);
  });
});

describe("mudarMarcacao: o que está marcado, o filtro e o último clicado", () => {
  const ids = [10, 11, 12, 13];
  const com = (dados: Partial<Marcacao>): Marcacao => ({ ...SEM_MARCACAO, ...dados });
  const cheia = com({ marcados: new Set([10, 12]), mostrar: "videos", ultimoClicado: 12 });

  test("dado um toque, então ele marca e vira o começo do próximo intervalo; com Shift, marca até ele", () => {
    const um = mudarMarcacao(SEM_MARCACAO, { tipo: "tocou", id: 11, comShift: false, ids });
    expect(um).toEqual(com({ marcados: new Set([11]), ultimoClicado: 11 }));
    const ate = mudarMarcacao(um, { tipo: "tocou", id: 13, comShift: true, ids });
    expect(ate).toEqual(com({ marcados: new Set([11, 12, 13]), ultimoClicado: 13 }));
  });

  test("dado Selecionar todos, então marca os que estão à vista, e o filtro fica", () => {
    expect(mudarMarcacao(cheia, { tipo: "marcou-todos", ids: [12, 13] })).toEqual({
      ...cheia,
      marcados: new Set([12, 13]),
    });
  });

  test("dado Limpar seleção ou Colocar no lugar, então só as marcas saem", () => {
    for (const tipo of ["limpou", "colocou"] as const) {
      expect(mudarMarcacao(cheia, { tipo }), tipo).toEqual({ ...cheia, marcados: new Set() });
    }
  });

  test("dada uma leitura nova, então o filtro volta a mostrar todos, e as marcas ficam", () => {
    expect(mudarMarcacao(cheia, { tipo: "leu" })).toEqual({ ...cheia, mostrar: "todos" });
  });

  test("dado outro filtro, então as marcas saem, porque valem para o que está à vista", () => {
    expect(mudarMarcacao(cheia, { tipo: "mostrou", mostrar: "sem-data" })).toEqual(
      com({ mostrar: "sem-data" }),
    );
  });

  test("dado o fim do envio, então nada fica marcado nem filtrado", () => {
    expect(mudarMarcacao(cheia, { tipo: "terminou-o-envio" })).toEqual(SEM_MARCACAO);
  });

  test("dado um arquivo tirado, então a marca dele sai, e o intervalo não parte mais dele", () => {
    expect(mudarMarcacao(cheia, { tipo: "tirou", id: 12 })).toEqual(
      com({ marcados: new Set([10]), mostrar: "videos" }),
    );
    expect(mudarMarcacao(cheia, { tipo: "tirou", id: 13 })).toEqual(cheia);
  });
});
