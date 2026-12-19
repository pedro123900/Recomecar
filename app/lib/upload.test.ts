import { describe, expect, test } from "vitest";
import { diasDoRetiro } from "./galeria";
import {
  aplicarEscolha,
  separarRepetidos,
  somarAoLote,
  textoRepetido,
  tirarDoLote,
  criarNumerador,
  LIMITE_PUT_BYTES,
  avisosDoLote,
  contarMidia,
  dataHoraBr,
  desfechoSemDestino,
  destinoGravado,
  formatarDuracaoDeVideo,
  formatarTamanho,
  lerDadosDaFoto,
  loteQueSobrou,
  recusaPorTamanho,
  rotuloDoEnviar,
  textoEnviado,
  textoFalha,
  textoFimDoLote,
  textoLugarNoCartao,
  textoRecusaLugar,
  textoResumo,
  type ArquivoDoLote,
} from "./upload";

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
const repetir = (n: number, a: ArquivoDoLote) => Array.from({ length: n }, () => a);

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

describe("formatarTamanho e contarMidia", () => {
  test("tamanho em 1024: KB, MB e GB", () => {
    expect(formatarTamanho(820 * 1024)).toBe("820 KB");
    expect(formatarTamanho(350 * 1024 ** 2)).toBe("350 MB");
    expect(formatarTamanho(1.2 * 1024 ** 3)).toBe("1,20 GB");
  });

  test("contagem de fotos e vídeos, com singular e plural", () => {
    expect(contarMidia(12, 2)).toBe("12 fotos e 2 vídeos");
    expect(contarMidia(1, 0)).toBe("1 foto");
    expect(contarMidia(0, 1)).toBe("1 vídeo");
    expect(contarMidia(1, 1)).toBe("1 foto e 1 vídeo");
    expect(contarMidia(1240, 0)).toBe("1.240 fotos");
  });
});

describe("textoResumo: o lote depois da leitura", () => {
  test("fotos, vídeos e recusados", () => {
    const lote = [
      ...repetir(380, foto(false)),
      ...repetir(29, video()),
      ...repetir(3, { ...foto(false), recusado: true }),
    ];
    expect(textoResumo(lote)).toBe(
      "412 arquivos escolhidos: 380 fotos e 29 vídeos para enviar, 3 recusados.",
    );
  });

  test("sem recusados e com um arquivo só", () => {
    expect(textoResumo([foto(false)])).toBe("1 arquivo escolhido: 1 foto para enviar.");
  });

  test("todos recusados", () => {
    expect(textoResumo([{ ...foto(false), recusado: true }])).toBe(
      "1 arquivo escolhido: nenhum para enviar, 1 recusado.",
    );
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
    expect(textoLugarNoCartao(d)).toBe("Vídeo sem lugar: Geral");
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
      "Não enviado: o envio parou com erro 403. Tente de novo pelo botão no fim da lista; se o erro voltar, avise quem cuida do painel da Cloudflare.",
    );
    expect(textoFalha({ tipo: "put", status: null })).toBe(
      "Não enviado: a conexão caiu durante o envio. Confira a internet e tente de novo pelo botão no fim da lista.",
    );
    expect(textoFalha({ tipo: "banco" })).toBe(
      "Não enviado: o banco recusou o registro. Tente de novo pelo botão no fim da lista; se o erro voltar, avise quem cuida do painel da Cloudflare.",
    );
    expect(textoFalha({ tipo: "servidor" })).toBe(
      "Não enviado: o site não respondeu. Confira a internet e tente de novo pelo botão no fim da lista.",
    );
    expect(textoFalha({ tipo: "video" })).toBe(
      "Não enviado: o navegador não conseguiu abrir este vídeo. Converta para MP4 e escolha o arquivo de novo.",
    );
    expect(textoFalha({ tipo: "foto" })).toBe(
      "Não enviado: o navegador não conseguiu abrir esta foto. Confira se o arquivo abre no computador e escolha de novo.",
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
    expect(rotuloDoEnviar(4, true)).toBe("Enviar de novo os 4 que falharam");
    expect(rotuloDoEnviar(1, true)).toBe("Enviar de novo o que falhou");
  });

  test("duração em minutos e segundos", () => {
    expect(formatarDuracaoDeVideo(42.4)).toBe("0:42");
    expect(formatarDuracaoDeVideo(125)).toBe("2:05");
    expect(formatarDuracaoDeVideo(3725)).toBe("62:05");
  });

  test("duração desconhecida não aparece", () => {
    expect(formatarDuracaoDeVideo(Infinity)).toBeNull();
    expect(formatarDuracaoDeVideo(NaN)).toBeNull();
    expect(formatarDuracaoDeVideo(0)).toBeNull();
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

  test("o banco respondeu com erro, mas o registro está lá: enviado", () => {
    expect(
      desfechoSemDestino({ falha: "banco" }, { ok: false, destino: NO_MOMENTO }, null),
    ).toEqual({ ok: true, texto: "Enviado: Momento A, Dia 2, à mão." });
  });

  test("sem resposta do gravar e sem registro no banco: não enviado, o site não respondeu", () => {
    expect(desfechoSemDestino(null, { ok: true }, null)).toEqual({
      ok: false,
      texto:
        "Não enviado: o site não respondeu. Confira a internet e tente de novo pelo botão no fim da lista.",
    });
  });

  test("o banco recusou e não há registro: não enviado, o banco recusou", () => {
    expect(desfechoSemDestino({ falha: "banco" }, { ok: true }, null).texto).toBe(
      "Não enviado: o banco recusou o registro. Tente de novo pelo botão no fim da lista; se o erro voltar, avise quem cuida do painel da Cloudflare.",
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
    );
    expect(sobrou.map((i) => [i.id, i.escolha])).toEqual([
      [1, null],
      [4, { momentoId: 6 }],
    ]);
    expect(sobrou[0].falha).toBe("Não enviado: Momento C não está mais no cronograma.");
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

  test("dado IMG_1.JPG no lote, quando o mesmo arquivo é escolhido de novo junto com um novo, então só o novo entra e a tela diz qual já estava", () => {
    const noLote = [arquivo("IMG_1.JPG")];
    const novo = arquivo("IMG_2.JPG");
    const { novos, repetidos } = separarRepetidos(noLote, [arquivo("IMG_1.JPG"), novo]);
    expect(novos).toEqual([novo]);
    expect(repetidos.map(textoRepetido)).toEqual(["IMG_1.JPG já está no lote."]);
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
