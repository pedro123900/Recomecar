import { describe, expect, test } from "vitest";
import { dataHoraBr } from "./formato";
import { diasDoRetiro } from "./galeria";
import {
  aplicarEscolha,
  semDerrubarOLote,
  separarRepetidos,
  somarAoLote,
  terminarArquivo,
  tirarDoLote,
  type EstadoDoEnvio,
  criarNumerador,
  LIMITE_PUT_BYTES,
  avisosDoLote,
  bytesDoLote,
  progressoDoEnvio,
  contagemDoEnvio,
  motivoNaLista,
  textoDoArquivoDaVez,
  tituloDoEnvio,
  desfechoSemDestino,
  limiteImpedeRegistro,
  textoRecusaLimiteNoRegistro,
  destinoGravado,
  formatarTamanho,
  horasDoRegistro,
  lerDadosDaFoto,
  loteQueSobrou,
  recusaPorTamanho,
  rotuloDoEnviar,
  textoDataDoCartao,
  textoEnviado,
  textoFalha,
  textoFimDoLote,
  textoLugarNoCartao,
  pedidoDeAssinatura,
  recusaDoLimiteNoEnvio,
  textoRecusaLimite,
  textoRecusaLugar,
  textoDaLeitura,
  textoResumo,
  tituloDasBarradas,
  tituloDosRecusados,
  tituloDosRepetidos,
  vaiNoEnvio,
  horaForaDoLimite,
  type ArquivoDoLote,
} from "./upload";
import type { AjusteDoBanco } from "./relogio";

const foto = (semData: boolean, marcado = false): ArquivoDoLote => ({
  tipo: "foto",
  semData,
  recusado: false,
  marcado,
});
const video = (marcado = false): ArquivoDoLote => ({
  tipo: "video",
  semData: true,
  recusado: false,
  marcado,
});
const foraDoLimite = (marcado: boolean): ArquivoDoLote => ({
  tipo: "foto",
  semData: false,
  recusado: false,
  marcado,
  foraDoLimite: true,
});
const repetir = (n: number, a: ArquivoDoLote) => Array.from({ length: n }, () => a);
// a foto que cai num horário com mais de um momento, e para onde ela vai
const dividida = (destino: string, momentos = 2): ArquivoDoLote => ({
  ...foto(false),
  dividida: { momentos, destino },
});

describe("avisosDoLote: o que a tela avisa antes de enviar", () => {
  test("automático com 10 fotos sem data e 3 vídeos: os dois avisos, com os números", () => {
    const lote = [...repetir(10, foto(true)), ...repetir(5, foto(false)), ...repetir(3, video())];
    expect(avisosDoLote(lote, false)).toEqual([
      "10 fotos sem data vão para Geral. Use Organizar manualmente para escolher o lugar delas.",
      "3 vídeos sem lugar escolhido vão para Geral.",
    ]);
  });

  test("lote só com fotos com data: nada a avisar", () => {
    expect(avisosDoLote(repetir(4, foto(false)), false)).toEqual([]);
    expect(avisosDoLote(repetir(4, foto(false)), true)).toEqual([]);
  });

  test("manual com 4 das 10 fotos sem data marcadas: o aviso conta 6", () => {
    const lote = [...repetir(4, foto(true, true)), ...repetir(6, foto(true))];
    expect(avisosDoLote(lote, true)).toEqual([
      "6 fotos sem data e sem lugar escolhido vão para Geral.",
    ]);
  });

  test("manual: vídeo marcado sai da contagem, e com todos marcados o aviso some", () => {
    expect(avisosDoLote([video(true), video(), video()], true)).toEqual([
      "2 vídeos sem lugar escolhido vão para Geral.",
    ]);
    expect(avisosDoLote([video(true), video(true)], true)).toEqual([]);
  });

  test("automático ignora as marcas: desmarcar a opção volta a contar o lote inteiro", () => {
    const lote = [...repetir(4, foto(true, true)), ...repetir(6, foto(true)), video(true)];
    expect(avisosDoLote(lote, false)).toEqual([
      "10 fotos sem data vão para Geral. Use Organizar manualmente para escolher o lugar delas.",
      "1 vídeo sem lugar escolhido vai para Geral.",
    ]);
  });

  test("arquivo recusado não entra em aviso nenhum", () => {
    const recusada = { ...foto(true), recusado: true };
    const recusado = { ...video(), recusado: true };
    expect(avisosDoLote([recusada, recusado], false)).toEqual([]);
  });

  test("um só arquivo: singular", () => {
    expect(avisosDoLote([foto(true)], false)).toEqual([
      "1 foto sem data vai para Geral. Use Organizar manualmente para escolher o lugar dela.",
    ]);
    expect(avisosDoLote([foto(true)], true)).toEqual([
      "1 foto sem data e sem lugar escolhido vai para Geral.",
    ]);
  });
});

describe("avisosDoLote: fotos num horário com mais de um momento", () => {
  test("um destino: quantas são e para onde vão, também com uma só", () => {
    expect(avisosDoLote(repetir(12, dividida("Karaokê")), false)).toEqual([
      "12 fotos caem num horário com dois momentos. Elas vão para Karaokê.",
    ]);
    expect(avisosDoLote([dividida("Karaokê")], false)).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Karaokê.",
    ]);
  });

  test("de dois destinos em diante, do maior para o menor, com três nomes e o resto somado", () => {
    const aviso = (...destinos: [string, number][]) =>
      avisosDoLote(destinos.flatMap(([nome, n]) => repetir(n, dividida(nome))), false);
    expect(aviso(["Fantoches", 5], ["Karaokê", 7])).toEqual([
      "12 fotos caem num horário com dois momentos: 7 vão para Karaokê e 5 para Fantoches.",
    ]);
    expect(aviso(["Karaokê", 1], ["Fantoches", 1])).toEqual([
      "2 fotos caem num horário com dois momentos: 1 vai para Karaokê e 1 para Fantoches.",
    ]);
    expect(aviso(["Horta", 2], ["Karaokê", 4], ["Fantoches", 3])).toEqual([
      "9 fotos caem num horário com dois momentos: 4 vão para Karaokê, 3 para Fantoches e 2 para Horta.",
    ]);
    expect(aviso(["Bingo", 1], ["Karaokê", 4], ["Horta", 2], ["Fantoches", 3])).toEqual([
      "10 fotos caem num horário com dois momentos: 4 vão para Karaokê, 3 para Fantoches, 2 para Horta e 1 para outro momento.",
    ]);
    expect(
      aviso(["Peteca", 1], ["Karaokê", 5], ["Horta", 3], ["Bingo", 2], ["Fantoches", 4]),
    ).toEqual([
      "15 fotos caem num horário com dois momentos: 5 vão para Karaokê, 4 para Fantoches, 3 para Horta e 3 para outros 2 momentos.",
    ]);
  });

  test("uma foto num horário com três: a frase inteira diz mais de um momento", () => {
    expect(avisosDoLote([...repetir(2, dividida("Karaokê")), dividida("Karaokê", 3)], false)).toEqual([
      "3 fotos caem num horário com mais de um momento. Elas vão para Karaokê.",
    ]);
    expect(avisosDoLote([dividida("Fantoches", 4), dividida("Karaokê")], false)).toEqual([
      "2 fotos caem num horário com mais de um momento: 1 vai para Fantoches e 1 para Karaokê.",
    ]);
  });

  test("a de lugar escolhido à mão e a recusada não contam; no automático a marca não vale", () => {
    const lote = [
      dividida("Karaokê"),
      { ...dividida("Karaokê"), marcado: true },
      { ...dividida("Karaokê", 3), recusado: true },
    ];
    expect(avisosDoLote(lote, true)).toEqual([
      "1 foto cai num horário com dois momentos. Ela vai para Karaokê.",
    ]);
    expect(avisosDoLote(lote, false)).toEqual([
      "2 fotos caem num horário com dois momentos. Elas vão para Karaokê.",
    ]);
  });
});

describe("recusaPorTamanho: limite do PUT único do R2", () => {
  const GIB = 1024 ** 3;

  test("o limite é 5 GiB menos 5 MiB", () => {
    expect(LIMITE_PUT_BYTES).toBe(5 * GIB - 5 * 1024 ** 2);
  });

  test("arquivo exatamente no limite passa", () => {
    expect(recusaPorTamanho("VID_0001.MOV", LIMITE_PUT_BYTES)).toBeNull();
  });

  test("um byte acima é recusado, com nome e tamanho", () => {
    // arquivo e limite na mesma unidade (1024³) e com as mesmas casas: o
    // limite arredonda para baixo, e todo arquivo recusado tem mais de 4,995,
    // então nunca aparece menor nem igual ao limite
    expect(recusaPorTamanho("VID_0001.MOV", LIMITE_PUT_BYTES + 1)).toBe(
      "VID_0001.MOV não entra: tem 5,00 GB, e o limite por arquivo é 4,99 GB.",
    );
  });

  test("arquivo de 6,2 GiB", () => {
    expect(recusaPorTamanho("VID_0002.MOV", Math.round(6.2 * GIB))).toBe(
      "VID_0002.MOV não entra: tem 6,20 GB, e o limite por arquivo é 4,99 GB.",
    );
  });
});

describe("formatarTamanho", () => {
  test("tamanho em 1024: KB, MB e GB", () => {
    expect(formatarTamanho(820 * 1024)).toBe("820 KB");
    expect(formatarTamanho(350 * 1024 ** 2)).toBe("350 MB");
    expect(formatarTamanho(1.2 * 1024 ** 3)).toBe("1,20 GB");
  });
});

describe("textoResumo: o lote depois da leitura", () => {
  const recusado = { ...foto(false), recusado: true };

  test("dado um lote com 10 fotos, 2 vídeos e 150 recusados, então as duas linhas não falam dos recusados", () => {
    const lote = [...repetir(10, foto(false)), ...repetir(2, video()), ...repetir(150, recusado)];
    expect(textoResumo(lote)).toEqual({
      escolhidos: "162 arquivos escolhidos",
      paraEnviar: "10 fotos e 2 vídeos para enviar.",
    });
  });

  test("dado um arquivo só, então tudo vai no singular", () => {
    expect(textoResumo([foto(false)])).toEqual({
      escolhidos: "1 arquivo escolhido",
      paraEnviar: "1 foto para enviar.",
    });
    expect(textoResumo([video()]).paraEnviar).toBe("1 vídeo para enviar.");
  });

  test("dado um lote todo recusado, então a segunda linha é Nenhum para enviar", () => {
    expect(textoResumo(repetir(3, recusado))).toEqual({
      escolhidos: "3 arquivos escolhidos",
      paraEnviar: "Nenhum para enviar.",
    });
  });

  test("dada uma foto barrada pelo limite da data, então ela é um arquivo escolhido e não é para enviar", () => {
    const barrada = { ...foraDoLimite(false), barrado: true };
    expect(textoResumo([barrada, ...repetir(9, foto(false)), ...repetir(2, video())])).toEqual({
      escolhidos: "12 arquivos escolhidos",
      paraEnviar: "9 fotos e 2 vídeos para enviar.",
    });
    expect(textoResumo([barrada]).paraEnviar).toBe("Nenhum para enviar.");
  });

  test("dado mais de mil arquivos, então os números saem com separador de milhar", () => {
    expect(textoResumo(repetir(1200, foto(false)))).toEqual({
      escolhidos: "1.200 arquivos escolhidos",
      paraEnviar: "1.200 fotos para enviar.",
    });
  });
});

describe("vaiNoEnvio: a lista que o resumo e o botão contam", () => {
  test("dado um arquivo recusado ou uma foto barrada, então ele não vai; os outros vão", () => {
    expect(vaiNoEnvio(foto(true))).toBe(true);
    expect(vaiNoEnvio(video())).toBe(true);
    expect(vaiNoEnvio({ ...foto(false), recusado: true })).toBe(false);
    expect(vaiNoEnvio({ ...foraDoLimite(false), barrado: true })).toBe(false);
  });
});

describe("os textos da coluna do lote", () => {
  test("dado cada problema, então o título vai no singular com 1 e no plural com vários", () => {
    expect(tituloDosRecusados(1)).toBe("1 arquivo recusado.");
    expect(tituloDosRecusados(1500)).toBe("1.500 arquivos recusados.");
    expect(tituloDasBarradas(1)).toBe("1 foto não entra.");
    expect(tituloDasBarradas(2)).toBe("2 fotos não entram.");
    expect(tituloDosRepetidos(1)).toBe("1 arquivo já estava no lote.");
    expect(tituloDosRepetidos(4)).toBe("4 arquivos já estavam no lote.");
  });

  test("dada a leitura no meio, então a frase diz quantos já foram lidos", () => {
    expect(textoDaLeitura(3, 12)).toBe("Lendo a data dos arquivos: 3 de 12.");
    expect(textoDaLeitura(1008, 1500)).toBe("Lendo a data dos arquivos: 1.008 de 1.500.");
  });
});

describe("destino de cada arquivo: o cartão antes do envio e o status depois", () => {
  const dias = diasDoRetiro({
    data_pre: null,
    data_dia1: "2099-09-25",
    data_dia2: "2099-09-26",
    data_dia3: "2099-09-27",
  });
  const momentos = [{ id: 3, nome: "Momento A", dia: "2099-09-26" }];
  const eventos = [{ id: 50, nome: "Ação B" }];
  const base = { eventoId: null, momentoSumiu: false };
  const destino = (
    gravado: Parameters<typeof destinoGravado>[0],
    tipo: "foto" | "video",
    capturadaEm: string | null,
  ) => destinoGravado(gravado, tipo, capturadaEm, momentos, eventos, dias);

  test("momento pela data", () => {
    const d = destino(
      { ...base, momentoId: 3, manual: 0, diaManual: null },
      "foto",
      "2099-09-26 09:30:00",
    );
    expect(textoEnviado(d, null)).toBe("Enviado: Momento A, Dia 2, pela data e hora.");
    expect(textoLugarNoCartao(d)).toBe("Pela data: Momento A, Dia 2");
  });

  test("momento à mão", () => {
    const d = destino({ ...base, momentoId: 3, manual: 1, diaManual: "dia-2" }, "foto", null);
    expect(textoEnviado(d, null)).toBe("Enviado: Momento A, Dia 2, à mão.");
    expect(textoLugarNoCartao(d)).toBe("À mão: Momento A, Dia 2");
  });

  test("só o dia, à mão", () => {
    const d = destino({ ...base, momentoId: null, manual: 1, diaManual: "dia-2" }, "video", null);
    expect(textoEnviado(d, null)).toBe("Enviado: Dia 2, sem momento, à mão.");
    expect(textoLugarNoCartao(d)).toBe("À mão: Dia 2, sem momento");
  });

  test("momento que saiu do cronograma durante o envio: a foto fica no dia, e o status diz o nome", () => {
    const d = destino(
      { eventoId: null, momentoId: null, manual: 1, diaManual: "dia-2", momentoSumiu: true },
      "foto",
      null,
    );
    expect(textoEnviado(d, "Momento A")).toBe(
      "Enviado: Dia 2, sem momento, à mão. Momento A saiu do cronograma durante o envio.",
    );
  });

  test("evento de Preparação pela data", () => {
    const d = destino(
      { momentoId: null, eventoId: 50, manual: 0, diaManual: null, momentoSumiu: false },
      "foto",
      "2099-08-23 15:00:00",
    );
    expect(textoEnviado(d, null)).toBe("Enviado: Ação B (Preparação), pela data.");
    expect(textoLugarNoCartao(d)).toBe("Pela data: Ação B (Preparação)");
  });

  test("Geral: data fora dos momentos", () => {
    const d = destino(
      { ...base, momentoId: null, manual: 0, diaManual: null },
      "foto",
      "2099-09-25 20:14:00",
    );
    expect(textoEnviado(d, null)).toBe(
      "Enviado: Geral. 25/09/2099 20:14 fica fora dos momentos do cronograma.",
    );
    expect(textoLugarNoCartao(d)).toBe("Pela data: Geral");
  });

  test("Geral: foto sem data", () => {
    const d = destino({ ...base, momentoId: null, manual: 0, diaManual: null }, "foto", null);
    expect(textoEnviado(d, null)).toBe("Enviado: Geral, porque a foto não tem data.");
    expect(textoLugarNoCartao(d)).toBe("Sem data: Geral");
  });

  test("Geral: vídeo sem lugar escolhido", () => {
    const d = destino({ ...base, momentoId: null, manual: 0, diaManual: null }, "video", null);
    expect(textoEnviado(d, null)).toBe(
      "Enviado: Geral, porque o vídeo ficou sem lugar escolhido.",
    );
    expect(textoLugarNoCartao(d)).toBe("Sem lugar: Geral");
  });

  test("momento com o dia fora das datas do retiro: o status sai sem o dia", () => {
    const d = destinoGravado(
      { ...base, momentoId: 9, manual: 0, diaManual: null },
      "foto",
      "2099-10-03 09:30:00",
      [{ id: 9, nome: "Momento Z", dia: "2099-10-03" }],
      [],
      dias,
    );
    expect(textoEnviado(d, null)).toBe("Enviado: Momento Z, pela data e hora.");
  });

  test("data e hora em formato brasileiro", () => {
    expect(dataHoraBr("2099-09-25 20:14:00")).toBe("25/09/2099 20:14");
  });
});

describe("erros do envio: o que houve e o próximo passo", () => {
  test("recusa do lugar na assinatura", () => {
    expect(textoRecusaLugar("momento-sumiu", "Momento A")).toBe(
      "Não enviado: Momento A não está mais no cronograma. Escolha outro lugar e envie de novo.",
    );
    expect(textoRecusaLugar("momento-fora", "Momento A")).toBe(
      "Não enviado: Momento A está fora das datas do retiro. Escolha outro lugar e envie de novo.",
    );
    expect(textoRecusaLugar("sem-pre", null)).toBe(
      "Não enviado: esta edição não tem mais pré-retiro. Escolha outro lugar e envie de novo.",
    );
    expect(textoRecusaLugar("escolha-invalida", null)).toBe(
      "Não enviado: o lugar escolhido não foi reconhecido. Escolha o lugar de novo e envie.",
    );
  });

  test("falhas do envio terminam com o próximo passo", () => {
    expect(textoFalha({ tipo: "put", status: 403 })).toBe(
      "Não enviado: o envio parou com erro 403. O arquivo fica no lote para enviar de novo; se o erro voltar, avise quem cuida do painel da Cloudflare.",
    );
    expect(textoFalha({ tipo: "put", status: null })).toBe(
      "Não enviado: a conexão caiu durante o envio. Confira a internet: o arquivo fica no lote para enviar de novo.",
    );
    expect(textoFalha({ tipo: "banco" })).toBe(
      "Não enviado: o banco recusou o registro. O arquivo fica no lote para enviar de novo; se o erro voltar, avise quem cuida do painel da Cloudflare.",
    );
    expect(textoFalha({ tipo: "servidor" })).toBe(
      "Não enviado: o site não respondeu. Confira a internet: o arquivo fica no lote para enviar de novo.",
    );
    expect(textoFalha({ tipo: "video" })).toBe(
      "Não enviado: o navegador não conseguiu abrir este vídeo. Converta para MP4 e escolha o arquivo de novo.",
    );
    expect(textoFalha({ tipo: "foto" })).toBe(
      "Não enviado: o navegador não conseguiu abrir esta foto. Confira se o arquivo abre no computador e escolha de novo.",
    );
    expect(textoFalha({ tipo: "pagina" })).toBe(
      "Não enviado: o envio deste arquivo parou por um erro na página. O arquivo fica no lote para enviar de novo; se o erro voltar, anote os arquivos não enviados, recarregue a página e escolha só eles.",
    );
  });

  test("fim do lote", () => {
    expect(textoFimDoLote(405, 4)).toBe("409 arquivos: 405 enviados, 4 não enviados.");
    expect(textoFimDoLote(409, 0)).toBe("409 arquivos enviados.");
    expect(textoFimDoLote(1, 0)).toBe("1 arquivo enviado.");
    expect(textoFimDoLote(0, 1)).toBe("1 arquivo: nenhum enviado, 1 não enviado.");
  });
});

describe("lerDadosDaFoto: o servidor confere o que o navegador manda ao gravar", () => {
  const foto = {
    capturadaEm: "2099-09-26 09:30:00",
    largura: 4000,
    altura: 3000,
    duracao: null,
    marca: "Marca X",
    modelo: "Modelo Y",
    serial: "123",
  };

  test("foto válida passa como veio", () => {
    expect(lerDadosDaFoto(foto, "foto")).toEqual(foto);
  });

  test("vídeo entra sempre sem data, mesmo que o navegador mande uma", () => {
    expect(
      lerDadosDaFoto({ ...foto, duracao: 12.5, marca: null, modelo: null, serial: null }, "video"),
    ).toEqual({
      capturadaEm: null,
      largura: 4000,
      altura: 3000,
      duracao: 12.5,
      marca: null,
      modelo: null,
      serial: null,
    });
  });

  test("vídeo sem duração conhecida grava duração nula", () => {
    expect(lerDadosDaFoto({ ...foto, duracao: null }, "video")?.duracao).toBeNull();
    expect(lerDadosDaFoto({ ...foto, duracao: 0 }, "video")?.duracao).toBeNull();
  });

  test("foto nunca grava duração", () => {
    expect(lerDadosDaFoto({ ...foto, duracao: 9 }, "foto")?.duracao).toBeNull();
  });

  test("data fora do formato do banco vira sem data", () => {
    for (const capturadaEm of ["2099-09-26T09:30:00", "26/09/2099", "", 5, undefined]) {
      expect(lerDadosDaFoto({ ...foto, capturadaEm }, "foto")?.capturadaEm).toBeNull();
    }
  });

  test("largura ou altura que não é inteiro positivo recusa o registro", () => {
    for (const largura of [0, -1, 1.5, "4000", null]) {
      expect(lerDadosDaFoto({ ...foto, largura }, "foto")).toBeNull();
    }
    expect(lerDadosDaFoto(null, "foto")).toBeNull();
  });

  test("texto de aparelho vazio vira nulo, e texto que não é texto também", () => {
    expect(lerDadosDaFoto({ ...foto, marca: "  ", modelo: 7, serial: undefined }, "foto")).toMatchObject({
      marca: null,
      modelo: null,
      serial: null,
    });
  });
});

describe("rótulo do botão de enviar e duração do vídeo no cartão", () => {
  test("primeiro envio do lote", () => {
    expect(rotuloDoEnviar(409, false)).toBe("Enviar 409 arquivos");
    expect(rotuloDoEnviar(1, false)).toBe("Enviar 1 arquivo");
  });

  test("depois de falhas, o botão diz quantos faltam", () => {
    expect(rotuloDoEnviar(3, true)).toBe("Enviar os 3 de novo");
    expect(rotuloDoEnviar(1200, true)).toBe("Enviar os 1.200 de novo");
    expect(rotuloDoEnviar(1, true)).toBe("Enviar de novo");
  });

  test("dado um lote sem nada para enviar, então o botão diz 0, também depois de falhas", () => {
    expect(rotuloDoEnviar(0, false)).toBe("Enviar 0 arquivos");
    expect(rotuloDoEnviar(0, true)).toBe("Enviar 0 arquivos");
  });
});

describe("criarNumerador: ids dos arquivos na tela", () => {
  test("dois lotes seguidos nunca repetem id", () => {
    const numerar = criarNumerador();
    const primeiro = numerar(3);
    const segundo = numerar(2);
    expect(new Set(primeiro).size).toBe(3);
    expect(new Set(segundo).size).toBe(2);
    expect(segundo.filter((id) => primeiro.includes(id))).toEqual([]);
  });

  test("cada tela tem a própria numeração", () => {
    expect(criarNumerador()(2)).toEqual(criarNumerador()(2));
  });
});

describe("aplicarEscolha: o lugar vai só para o que está selecionado e à vista", () => {
  const itens = [
    { id: 1, escolha: null as { dia: string } | null },
    { id: 2, escolha: null },
    { id: 3, escolha: { dia: "dia-1" } },
  ];

  test("arquivo selecionado e à vista recebe o lugar; os outros não mudam", () => {
    const depois = aplicarEscolha(itens, new Set([1, 2]), new Set([1, 2, 3]), { dia: "dia-2" });
    expect(depois.map((i) => i.escolha)).toEqual([
      { dia: "dia-2" },
      { dia: "dia-2" },
      { dia: "dia-1" },
    ]);
  });

  test("arquivo selecionado que o filtro escondeu não recebe o lugar", () => {
    const depois = aplicarEscolha(itens, new Set([1, 2, 3]), new Set([2]), { dia: "dia-2" });
    expect(depois.map((i) => i.escolha)).toEqual([null, { dia: "dia-2" }, { dia: "dia-1" }]);
  });

  test("tirar o lugar também vale só para o que está à vista", () => {
    const depois = aplicarEscolha(itens, new Set([3]), new Set([1, 2]), null);
    expect(depois[2].escolha).toEqual({ dia: "dia-1" });
  });

  test("tirar o lugar de um arquivo selecionado e à vista deixa ele sem lugar", () => {
    const depois = aplicarEscolha(itens, new Set([3]), new Set([1, 2, 3]), null);
    expect(depois.map((i) => i.escolha)).toEqual([null, null, null]);
  });
});

// Achado do CodeRabbit no PR #17, terceiro ciclo: a exigência de lugar à mão era
// conferida só na assinatura. Se o ajuste da câmera mudar entre assinar e
// gravar, inclusive durante os PUTs, a foto chegaria ao registro com a hora
// corrigida fora do limite e entraria em Geral, sem a escolha que a decisão do
// Pedro exige. A conferência se repete antes do INSERT.
describe("limiteImpedeRegistro", () => {
  const horas = { arquivo: "1970-01-01 00:30:00", corrigida: null };

  test("dada uma foto que segue o motor e cuja hora corrigida não cabe no limite, o registro é impedido", () => {
    expect(
      limiteImpedeRegistro({ tipo: "foto", temLugarEscolhido: false, horas }),
    ).toBe(true);
  });

  test("dada a mesma foto com lugar escolhido à mão, o registro passa", () => {
    expect(
      limiteImpedeRegistro({ tipo: "foto", temLugarEscolhido: true, horas }),
    ).toBe(false);
  });

  test("dada uma foto sem data no arquivo, que vai para Geral, o registro passa", () => {
    expect(
      limiteImpedeRegistro({
        tipo: "foto",
        temLugarEscolhido: false,
        horas: { arquivo: null, corrigida: null },
      }),
    ).toBe(false);
  });

  test("dado um vídeo, que entra sempre sem data, o registro passa", () => {
    expect(
      limiteImpedeRegistro({ tipo: "video", temLugarEscolhido: false, horas }),
    ).toBe(false);
  });

  test("dada uma foto dentro do limite, o registro passa", () => {
    expect(
      limiteImpedeRegistro({
        tipo: "foto",
        temLugarEscolhido: false,
        horas: { arquivo: "2099-09-26 10:00:00", corrigida: "2099-09-26 22:00:00" },
      }),
    ).toBe(false);
  });

  test("a recusa diz qual câmera mudou e manda escolher o lugar à mão", () => {
    expect(textoRecusaLimiteNoRegistro("MarcaTeste ModeloTeste")).toBe(
      "A foto não entra: o ajuste de MarcaTeste ModeloTeste mudou durante o envio, e a hora dela ficaria fora do limite da data de captura. Escolha o lugar dela em Organizar manualmente.",
    );
  });
});

describe("desfechoSemDestino: o gravar não disse para onde o arquivo foi", () => {
  const NO_MOMENTO = { tipo: "momento", nome: "Momento A", dia: "Dia 2", manual: true };

  test("a resposta do gravar se perdeu, mas o registro está no banco: o arquivo conta como enviado, com o destino", () => {
    expect(desfechoSemDestino(null, { ok: false, destino: NO_MOMENTO }, null)).toEqual({
      ok: true,
      texto: "Enviado: Momento A, Dia 2, à mão.",
    });
  });

  test("o registro existe e o momento escolhido saiu do cronograma: o status diz qual saiu", () => {
    expect(
      desfechoSemDestino(
        null,
        { ok: false, destino: { tipo: "dia", dia: "Dia 2", momentoSumiu: true } },
        "Momento A",
      ),
    ).toEqual({
      ok: true,
      texto:
        "Enviado: Dia 2, sem momento, à mão. Momento A saiu do cronograma durante o envio.",
    });
  });

  test("o gravar recusou com um motivo e nada ficou no banco: o cartão mostra o motivo do servidor", () => {
    expect(
      desfechoSemDestino(
        { erro: "A foto não entra: o ajuste de MarcaTeste ModeloTeste mudou durante o envio, e a hora dela ficaria fora do limite da data de captura. Escolha o lugar dela em Organizar manualmente." },
        { ok: true },
        null,
      ),
    ).toEqual({
      ok: false,
      texto:
        "A foto não entra: o ajuste de MarcaTeste ModeloTeste mudou durante o envio, e a hora dela ficaria fora do limite da data de captura. Escolha o lugar dela em Organizar manualmente.",
    });
  });

  test("o banco respondeu com erro, mas o registro está lá: enviado", () => {
    expect(
      desfechoSemDestino({ falha: "banco" }, { ok: false, destino: NO_MOMENTO }, null),
    ).toEqual({ ok: true, texto: "Enviado: Momento A, Dia 2, à mão." });
  });

  test("sem resposta do gravar e sem registro no banco: não enviado, o site não respondeu", () => {
    expect(desfechoSemDestino(null, { ok: true }, null)).toEqual({
      ok: false,
      texto:
        "Não enviado: o site não respondeu. Confira a internet: o arquivo fica no lote para enviar de novo.",
    });
  });

  test("o banco recusou e não há registro: não enviado, o banco recusou", () => {
    expect(desfechoSemDestino({ falha: "banco" }, { ok: true }, null).texto).toBe(
      "Não enviado: o banco recusou o registro. O arquivo fica no lote para enviar de novo; se o erro voltar, avise quem cuida do painel da Cloudflare.",
    );
  });

  test("o descartar também ficou sem resposta, ou veio sem destino reconhecido: não enviado", () => {
    for (const descartado of [null, { ok: false }, { destino: "x" }, { destino: { tipo: "outro" } }]) {
      expect(desfechoSemDestino(null, descartado, null).ok).toBe(false);
    }
  });
});

describe("loteQueSobrou: o que fica na tela depois de uma rodada", () => {
  const fila = [
    { id: 1, escolha: { momentoId: 6 } as { momentoId: number } | null, falha: null as string | null },
    { id: 2, escolha: { momentoId: 7 }, falha: null },
    { id: 3, escolha: null, falha: null },
    { id: 4, escolha: { momentoId: 6 }, falha: null },
  ];

  test("ficam só os arquivos que falharam, cada um com o motivo", () => {
    const sobrou = loteQueSobrou(
      fila,
      new Map([[2, { texto: "Não enviado: a conexão caiu.", lugarRecusado: false }]]),
      new Set([1, 2, 3, 4]),
    );
    expect(sobrou).toEqual([
      { id: 2, escolha: { momentoId: 7 }, falha: "Não enviado: a conexão caiu." },
    ]);
  });

  test("arquivo com o lugar recusado pelo servidor volta sem lugar escolhido", () => {
    const sobrou = loteQueSobrou(
      fila,
      new Map([
        [1, { texto: "Não enviado: Momento C não está mais no cronograma.", lugarRecusado: true }],
        [4, { texto: "Não enviado: a conexão caiu.", lugarRecusado: false }],
      ]),
      new Set([1, 2, 3, 4]),
    );
    expect(sobrou.map((i) => [i.id, i.escolha])).toEqual([
      [1, null],
      [4, { momentoId: 6 }],
    ]);
    expect(sobrou[0].falha).toBe("Não enviado: Momento C não está mais no cronograma.");
  });

  // Achado do CodeRabbit no PR #17: a foto barrada pelo limite da data de
  // captura não entra na fila do envio, e some do lote se a limpeza olhar só a
  // fila. A decisão do Pedro é que ela fica no lote, sem precisar ser escolhida
  // de novo, até ter lugar à mão.
  test("dada uma foto barrada pelo limite ao lado de uma permitida, quando a permitida é enviada, a barrada continua no lote e sem motivo de falha", () => {
    const sobrou = loteQueSobrou(fila, new Map(), new Set([1, 2, 4]));
    expect(sobrou).toEqual([{ id: 3, escolha: null, falha: null }]);
  });

  test("dado um lote só de fotos barradas, quando nada é enviado, o lote inteiro continua", () => {
    expect(loteQueSobrou(fila, new Map(), new Set()).map((i) => i.id)).toEqual([
      1, 2, 3, 4,
    ]);
  });
});

describe("somar ao lote: escolher arquivos de novo não tira os que já estavam", () => {
  const arquivo = (name: string, size = 1000, lastModified = 4070908800000) => ({
    name,
    size,
    lastModified,
  });

  test("dado um lote com dois arquivos, um com lugar à mão, quando entram mais dois, então o lote tem os quatro e o lugar continua", () => {
    const lote = [
      { id: 0, escolha: { dia: "dia-2" } },
      { id: 1, escolha: null },
    ];
    const novos = [
      { id: 2, escolha: null },
      { id: 3, escolha: null },
    ];
    expect(somarAoLote(lote, novos)).toEqual([
      { id: 0, escolha: { dia: "dia-2" } },
      { id: 1, escolha: null },
      { id: 2, escolha: null },
      { id: 3, escolha: null },
    ]);
  });

  test("dado IMG_1.JPG no lote, quando o mesmo arquivo é escolhido de novo junto com um novo, então só o novo entra e o nome do repetido vai para a lista", () => {
    const noLote = [arquivo("IMG_1.JPG")];
    const novo = arquivo("IMG_2.JPG");
    const { novos, repetidos } = separarRepetidos(noLote, [arquivo("IMG_1.JPG"), novo]);
    expect(novos).toEqual([novo]);
    expect(repetidos).toEqual(["IMG_1.JPG"]);
  });

  test("mesmo nome com tamanho ou data de modificação diferente é outro arquivo, e entra", () => {
    const noLote = [arquivo("IMG_1.JPG")];
    const maior = arquivo("IMG_1.JPG", 2000);
    const maisNovo = arquivo("IMG_1.JPG", 1000, 4070995200000);
    expect(separarRepetidos(noLote, [maior, maisNovo])).toEqual({
      novos: [maior, maisNovo],
      repetidos: [],
    });
  });

  test("o mesmo arquivo duas vezes na mesma escolha entra uma vez só", () => {
    const a = arquivo("IMG_3.JPG");
    expect(separarRepetidos([], [a, arquivo("IMG_3.JPG")])).toEqual({
      novos: [a],
      repetidos: ["IMG_3.JPG"],
    });
  });

  test("lote vazio: tudo o que foi escolhido entra", () => {
    const escolhidos = [arquivo("IMG_1.JPG"), arquivo("VID_1.MP4", 5000)];
    expect(separarRepetidos([], escolhidos)).toEqual({ novos: escolhidos, repetidos: [] });
  });
});

describe("tirarDoLote: o botão de cada cartão", () => {
  const lote = [
    { id: 4, escolha: { momentoId: 7 } },
    { id: 5, escolha: null },
    { id: 6, escolha: { dia: "dia-1" } },
  ];

  test("dado um lote com três arquivos, quando tiro o do meio, então ficam os outros dois, com o lugar que tinham", () => {
    expect(tirarDoLote(lote, 5)).toEqual([
      { id: 4, escolha: { momentoId: 7 } },
      { id: 6, escolha: { dia: "dia-1" } },
    ]);
  });

  test("tirar um arquivo que não está no lote não muda nada", () => {
    expect(tirarDoLote(lote, 99)).toEqual(lote);
  });
});

describe("textoDataDoCartao", () => {
  test("dada uma foto de câmera sem ajuste, o texto é só a hora lida do arquivo", () => {
    expect(textoDataDoCartao("2099-09-27 09:54:37", null)).toBe("27/09/2099 09:54");
  });

  test("dada uma foto de câmera com ajuste de 12 h para trás, o texto traz a hora lida e a corrigida", () => {
    expect(textoDataDoCartao("2099-09-27 09:54:37", -720)).toBe(
      "27/09/2099 09:54, corrigida para 26/09/2099 21:54",
    );
  });

  test("dada uma foto sem data de câmera ajustada, o texto continua Sem data", () => {
    expect(textoDataDoCartao(null, -720)).toBe("Sem data");
  });

  test("dado um ajuste de zero minutos, o texto é só a hora lida", () => {
    expect(textoDataDoCartao("2099-09-27 09:54:37", 0)).toBe("27/09/2099 09:54");
  });
});

describe("horasDoRegistro", () => {
  test("dada uma câmera com ajuste de 12 h para trás, a hora do arquivo fica guardada e a corrigida vai para capturada_em", () => {
    expect(horasDoRegistro("2099-09-27 09:54:37", -720)).toEqual({
      arquivo: "2099-09-27 09:54:37",
      corrigida: "2099-09-26 21:54:37",
    });
  });

  test("dada uma câmera sem ajuste, as duas horas são a mesma", () => {
    expect(horasDoRegistro("2099-09-27 09:54:37", null)).toEqual({
      arquivo: "2099-09-27 09:54:37",
      corrigida: "2099-09-27 09:54:37",
    });
  });

  test("dado um arquivo sem data, as duas horas são nulas", () => {
    expect(horasDoRegistro(null, -720)).toEqual({ arquivo: null, corrigida: null });
  });
});

describe("limite da data de captura no upload", () => {
  test("dada uma foto de 01/01/1970 00:30 numa câmera 12 h adiantada, a hora corrigida fica fora do limite", () => {
    expect(horaForaDoLimite("1970-01-01 00:30:00", -720)).toBe("1969-12-31 12:30:00");
  });

  test("dada a mesma câmera e uma foto do retiro, a hora corrigida fica dentro do limite", () => {
    expect(horaForaDoLimite("2099-09-27 09:54:37", -720)).toBeNull();
  });

  test("dada uma foto sem data, não há hora corrigida a conferir", () => {
    expect(horaForaDoLimite(null, -720)).toBeNull();
  });

  test("dada uma câmera sem ajuste, o limite não recusa foto nenhuma", () => {
    expect(horaForaDoLimite("1970-01-01 00:30:00", null)).toBeNull();
    expect(horaForaDoLimite("1970-01-01 00:30:00", 0)).toBeNull();
  });

  test("dada uma foto de 31/12/9999 23:30 numa câmera 12 h atrasada, a hora corrigida passa do limite de cima", () => {
    expect(horaForaDoLimite("9999-12-31 23:30:00", 720)).toBe("+010000-01-01 11:30");
  });

  test("a recusa do envio automático traz o ajuste, a câmera, a hora lida, a hora que daria, o limite e a saída pelo modo manual", () => {
    expect(
      textoRecusaLimite("CamTeste Alfa", -720, "1970-01-01 00:30:00", "1969-12-31 12:30:00"),
    ).toBe(
      "Não entra: com o ajuste de 12 h para trás de CamTeste Alfa, a foto de 01/01/1970 00:30 cairia em 31/12/1969 12:30, antes de 1970, que é o limite da data de captura. Escolha o lugar dela em Organizar manualmente.",
    );
  });

  test("passando do limite de cima, a recusa diz depois de 9999 e mostra a data como ela saiu", () => {
    expect(
      textoRecusaLimite("CamTeste Beta", 720, "9999-12-31 23:30:00", "+010000-01-01 11:30"),
    ).toBe(
      "Não entra: com o ajuste de 12 h para a frente de CamTeste Beta, a foto de 31/12/9999 23:30 cairia em +010000-01-01 11:30, depois de 9999, que é o limite da data de captura. Escolha o lugar dela em Organizar manualmente.",
    );
  });

  test("dada uma foto fora do limite, o cartão diz a hora lida e que ela entra sem data", () => {
    expect(textoDataDoCartao("1970-01-01 00:30:00", -720)).toBe(
      "01/01/1970 00:30, sem data: a hora corrigida fica fora do limite",
    );
  });

  test("dada uma foto fora do limite com lugar escolhido, o lote avisa que ela entra sem data", () => {
    expect(avisosDoLote([foraDoLimite(true)], true)).toEqual([
      "1 foto entra sem data: com o ajuste da câmera, a hora corrigida fica fora do limite da data de captura. Ela fica no lugar escolhido à mão.",
    ]);
  });

  test("dadas três fotos fora do limite com lugar escolhido, o aviso vai no plural", () => {
    expect(avisosDoLote(repetir(3, foraDoLimite(true)), true)).toEqual([
      "3 fotos entram sem data: com o ajuste da câmera, a hora corrigida fica fora do limite da data de captura. Elas ficam no lugar escolhido à mão.",
    ]);
  });

  test("dada uma foto fora do limite ainda sem lugar, o lote não avisa: ela está barrada, com a frase no cartão", () => {
    expect(avisosDoLote([foraDoLimite(false)], true)).toEqual([]);
    expect(avisosDoLote([foraDoLimite(false)], false)).toEqual([]);
  });

  test("dada uma foto fora do limite com lugar escolhido antes, desligar Organizar manualmente tira o aviso: a escolha não vale mais", () => {
    expect(avisosDoLote([foraDoLimite(true)], false)).toEqual([]);
  });
});

describe("limite da data de captura no servidor", () => {
  const AJUSTES: AjusteDoBanco[] = [
    {
      aparelho_marca: "CamTeste",
      aparelho_modelo: "Alfa",
      aparelho_serial: null,
      minutos: -720,
      origem: "foto",
      referencia_lida: "2099-09-27 09:54:37",
      referencia_certa: "2099-09-26 21:54:00",
      criado_em: "2099-12-19 19:00:00",
    },
  ];
  const DA_CAMERA = {
    capturadaEm: "1970-01-01 00:30:00",
    marca: "CamTeste",
    modelo: "Alfa",
    serial: null,
  };

  test("dada uma foto fora do limite sem lugar escolhido, o servidor recusa antes de assinar as URLs", () => {
    expect(recusaDoLimiteNoEnvio("foto", DA_CAMERA, AJUSTES, false)).toBe(
      "Não entra: com o ajuste de 12 h para trás de CamTeste Alfa, a foto de 01/01/1970 00:30 cairia em 31/12/1969 12:30, antes de 1970, que é o limite da data de captura. Escolha o lugar dela em Organizar manualmente.",
    );
  });

  test("dada a mesma foto com lugar escolhido à mão, o servidor deixa passar", () => {
    expect(recusaDoLimiteNoEnvio("foto", DA_CAMERA, AJUSTES, true)).toBeNull();
  });

  test("dada uma foto do retiro na mesma câmera, o servidor deixa passar", () => {
    expect(
      recusaDoLimiteNoEnvio(
        "foto",
        { ...DA_CAMERA, capturadaEm: "2099-09-27 09:54:37" },
        AJUSTES,
        false,
      ),
    ).toBeNull();
  });

  test("dada uma câmera sem ajuste guardado, o servidor deixa passar", () => {
    expect(recusaDoLimiteNoEnvio("foto", DA_CAMERA, [], false)).toBeNull();
  });

  test("dado um vídeo, que entra sempre sem data, o limite não se aplica", () => {
    expect(recusaDoLimiteNoEnvio("video", DA_CAMERA, AJUSTES, false)).toBeNull();
  });

  // Achado do CodeRabbit no PR #17: a trava do servidor só vale se o pedido de
  // assinatura levar o que ela confere. Este teste amarra as duas pontas, em vez
  // de chamar o helper com um corpo montado à mão.
  test("dado o pedido de assinatura que o navegador monta, o servidor tem o que precisa para recusar a foto fora do limite", () => {
    const pedido = pedidoDeAssinatura({
      arquivo: { name: "IMG_0001.JPG", size: 2_000_000 },
      mime: "image/jpeg",
      exif: {
        capturadaEm: "1970-01-01 00:30:00",
        marca: "CamTeste",
        modelo: "Alfa",
        serial: null,
      },
      escolha: null,
    });
    expect(
      recusaDoLimiteNoEnvio("foto", pedido, AJUSTES, false),
    ).toContain("Não entra");
  });

  test("dada uma foto sem data, o limite não se aplica", () => {
    expect(
      recusaDoLimiteNoEnvio("foto", { ...DA_CAMERA, capturadaEm: null }, AJUSTES, false),
    ).toBeNull();
  });

  test("dada a foto fora do limite gravada pelo modo manual, o registro guarda a hora do arquivo e data nula", () => {
    expect(horasDoRegistro("1970-01-01 00:30:00", -720)).toEqual({
      arquivo: "1970-01-01 00:30:00",
      corrigida: null,
    });
  });

  test("dada uma foto do retiro, o registro guarda a hora do arquivo e a corrigida", () => {
    expect(horasDoRegistro("2099-09-27 09:54:37", -720)).toEqual({
      arquivo: "2099-09-27 09:54:37",
      corrigida: "2099-09-26 21:54:37",
    });
  });
});

describe("progresso do lote no modal de envio", () => {
  test("dado três arquivos de 1.000, 2.000 e 3.000 bytes, quando se soma o lote, então o total é 6.000", () => {
    expect(bytesDoLote([{ size: 1000 }, { size: 2000 }, { size: 3000 }])).toBe(6000);
  });

  test("dado um lote vazio, quando se soma, então o total é 0", () => {
    expect(bytesDoLote([])).toBe(0);
  });

  test("dado o lote no começo, quando nada terminou e nenhum arquivo está em envio, então o valor é 0 e o máximo é o total", () => {
    expect(progressoDoEnvio(6000, 0, null)).toEqual({ valor: 0, maximo: 6000 });
  });

  test("dado 300 bytes terminados e um arquivo de 100 bytes com metade enviada, quando se calcula o progresso, então o valor é 350", () => {
    expect(progressoDoEnvio(6000, 300, { bytes: 100, fracao: 0.5 })).toEqual({
      valor: 350,
      maximo: 6000,
    });
  });

  test("dado um arquivo em Preparando, quando a fração é 0, então o valor conta só os bytes dos arquivos terminados", () => {
    expect(progressoDoEnvio(6000, 300, { bytes: 100, fracao: 0 }).valor).toBe(300);
  });

  test("dado o navegador informando fração acima de 1, quando se calcula, então o valor para no total do lote", () => {
    expect(progressoDoEnvio(400, 300, { bytes: 100, fracao: 1.4 }).valor).toBe(400);
  });

  test("dado fração negativa, quando se calcula, então o valor conta só os terminados", () => {
    expect(progressoDoEnvio(6000, 300, { bytes: 100, fracao: -0.2 }).valor).toBe(300);
  });

  test("dado o lote inteiro terminado, quando se calcula, então o valor é igual ao máximo", () => {
    const { valor, maximo } = progressoDoEnvio(6000, 6000, null);
    expect(valor).toBe(maximo);
  });

  test("dado um lote em que todo arquivo tem 0 byte, quando se calcula, então o máximo é 1 e o valor é 0", () => {
    expect(progressoDoEnvio(0, 0, { bytes: 0, fracao: 1 })).toEqual({ valor: 0, maximo: 1 });
  });
});

describe("textos do modal de envio", () => {
  test("dado 24 arquivos terminados de 40, quando se monta a contagem, então ela é 24 de 40 arquivos", () => {
    expect(contagemDoEnvio(24, 40)).toBe("24 de 40 arquivos");
  });

  test("dado 1 de 1, quando se monta a contagem, então ela é 1 de 1 arquivo", () => {
    expect(contagemDoEnvio(1, 1)).toBe("1 de 1 arquivo");
  });

  test("dado 1.200 de 1.500, quando se monta a contagem, então os números saem com separador de milhar", () => {
    expect(contagemDoEnvio(1200, 1500)).toBe("1.200 de 1.500 arquivos");
  });

  test("dado 40 arquivos na fila, quando se monta o título, então ele é Enviando 40 arquivos", () => {
    expect(tituloDoEnvio(40)).toBe("Enviando 40 arquivos");
  });

  test("dado 1 arquivo na fila, quando se monta o título, então ele é Enviando 1 arquivo", () => {
    expect(tituloDoEnvio(1)).toBe("Enviando 1 arquivo");
  });

  test("dado o arquivo na fase de preparar, quando se monta a linha do arquivo da vez, então ela é Preparando: IMG_0001.JPG", () => {
    expect(textoDoArquivoDaVez("IMG_0001.JPG", "preparando")).toBe("Preparando: IMG_0001.JPG");
  });

  test("dado o arquivo na fase de enviar, quando se monta a linha, então ela é Enviando: IMG_0001.JPG", () => {
    expect(textoDoArquivoDaVez("IMG_0001.JPG", "enviando")).toBe("Enviando: IMG_0001.JPG");
  });

  test("dado o motivo de uma falha, quando ele vai para a lista Não enviados, então o começo Não enviado: sai", () => {
    expect(motivoNaLista("Não enviado: o site não respondeu. Confira a internet.")).toBe(
      "O site não respondeu. Confira a internet.",
    );
  });

  test("dado um motivo que não começa com Não enviado:, quando ele vai para a lista, então o texto fica inteiro", () => {
    expect(motivoNaLista("O momento escolhido saiu do cronograma.")).toBe(
      "O momento escolhido saiu do cronograma.",
    );
  });
});

describe("estado do envio, arquivo a arquivo", () => {
  const inicio: EstadoDoEnvio = {
    total: 3,
    totalBytes: 100,
    terminados: 1,
    feitosBytes: 10,
    atual: { nome: "B.jpg", bytes: 10, fase: "enviando", fracao: 1 },
    falhas: [],
    fim: null,
  };

  test("dado um arquivo que terminou enviado, quando ele sai da vez, então a contagem e os bytes andam e o arquivo da vez fica vazio", () => {
    expect(
      terminarArquivo(inicio, { id: 7, nome: "B.jpg", bytes: 10 }, { ok: true, texto: "Enviado: Geral." }),
    ).toEqual({
      ...inicio,
      terminados: 2,
      feitosBytes: 20,
      atual: null,
      falhas: [],
    });
  });

  test("dado o arquivo que terminou, quando a barra é calculada logo depois, então o tamanho dele não conta duas vezes", () => {
    const depois = terminarArquivo(inicio, { id: 7, nome: "B.jpg", bytes: 10 }, { ok: true, texto: "Enviado: Geral." });
    expect(progressoDoEnvio(depois.totalBytes, depois.feitosBytes, depois.atual).valor).toBe(20);
  });

  test("dado um arquivo que falhou, então ele anda o tamanho dele e entra na lista de falhas com o motivo", () => {
    const depois = terminarArquivo(
      inicio,
      { id: 7, nome: "B.jpg", bytes: 10 },
      { ok: false, texto: "Não enviado: a conexão caiu." },
    );
    expect(depois.feitosBytes).toBe(20);
    expect(depois.terminados).toBe(2);
    expect(depois.falhas).toEqual([
      { id: 7, nome: "B.jpg", texto: "Não enviado: a conexão caiu." },
    ]);
  });

  test("dado um segundo arquivo que falha, então a falha nova entra depois da que já estava", () => {
    const uma = terminarArquivo(inicio, { id: 7, nome: "B.jpg", bytes: 10 }, { ok: false, texto: "Não enviado: a." });
    const duas = terminarArquivo(uma, { id: 8, nome: "C.jpg", bytes: 10 }, { ok: false, texto: "Não enviado: b." });
    expect(duas.falhas.map((f) => f.nome)).toEqual(["B.jpg", "C.jpg"]);
  });
});

describe("o erro de um arquivo não derruba o lote", () => {
  type Resultado = { ok: boolean; texto: string };
  const falha: Resultado = { ok: false, texto: "Não enviado: erro na página." };

  test("dado um envio que termina, então vem o resultado dele", async () => {
    const r = await semDerrubarOLote(
      async (): Promise<Resultado> => ({ ok: true, texto: "Enviado: Geral." }),
      falha,
    );
    expect(r).toEqual({ ok: true, texto: "Enviado: Geral." });
  });

  test("dado um envio que lança, então vem a falha, sem recusar a promessa", async () => {
    const r = await semDerrubarOLote(async (): Promise<Resultado> => {
      throw new TypeError("erro que ninguém previu");
    }, falha);
    expect(r).toEqual(falha);
  });

  test("dado um lote em que o do meio lança, então os seguintes são enviados e o lote termina", async () => {
    const lote = ["A.jpg", "B.jpg", "C.jpg"];
    const tentados: string[] = [];
    let enviados = 0;
    const falhas: string[] = [];
    for (const nome of lote) {
      const r = await semDerrubarOLote(async (): Promise<Resultado> => {
        tentados.push(nome);
        if (nome === "B.jpg") throw new Error("erro que ninguém previu");
        return { ok: true, texto: "Enviado: Geral." };
      }, falha);
      if (r.ok) enviados++;
      else falhas.push(nome);
    }
    expect(tentados).toEqual(["A.jpg", "B.jpg", "C.jpg"]);
    expect(enviados).toBe(2);
    expect(falhas).toEqual(["B.jpg"]);
    expect(textoFimDoLote(enviados, falhas.length)).toBe(
      "3 arquivos: 2 enviados, 1 não enviado.",
    );
  });
});
