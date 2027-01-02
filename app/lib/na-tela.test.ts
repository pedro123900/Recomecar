import { describe, expect, test } from "vitest";
import { cortarNome, juntar, listaDoProblema } from "./na-tela";

// o espaço que não quebra, visível no teste
const visto = (texto: string) => juntar(texto).replaceAll("\u00a0", "_");

describe("juntar: o que nunca se separa no fim da linha", () => {
  test("dada a conta do que vai junto, ou das fotos, então cada número fica com a palavra", () => {
    expect(visto("2 eventos e 3 álbuns. Ou 1 evento e 1 álbum.")).toBe(
      "2_eventos e 3_álbuns. Ou 1_evento e 1_álbum.",
    );
    expect(visto("182 fotos e 7 vídeos. Ou 1 foto e 1 vídeo.")).toBe(
      "182_fotos e 7_vídeos. Ou 1_foto e 1_vídeo.",
    );
  });

  test("dada a conta de momentos, então o número fica com a palavra", () => {
    expect(visto("23 momentos, das 08:00 às 00:45.")).toBe("23_momentos, das 08:00 às 00:45.");
    expect(visto("Os 17 momentos seguintes voltam 20 min.")).toBe(
      "Os 17_momentos seguintes voltam 20_min.",
    );
    expect(visto("1 momento, das 14:00 às 15:30.")).toBe("1_momento, das 14:00 às 15:30.");
  });

  test("dado o dia, então o número fica com ele", () => {
    expect(visto("Pela data: Momento A, Dia 2")).toBe("Pela data: Momento A, Dia_2");
    expect(visto("Dia 3, sem momento · à mão")).toBe("Dia_3, sem momento · à mão");
  });

  test("dada uma contagem, então ela fica inteira", () => {
    expect(visto("Lendo a data dos arquivos: 3 de 12.")).toBe(
      "Lendo a data dos arquivos: 3_de_12.",
    );
    expect(visto("1.008 de 1.500 arquivos")).toBe("1.008_de_1.500 arquivos");
    expect(visto("12 arquivos: 9 enviados, 3 não enviados.")).toBe(
      "12 arquivos: 9 enviados, 3_não_enviados.",
    );
    expect(visto("2 arquivos: 1 enviado, 1 não enviado.")).toBe(
      "2 arquivos: 1 enviado, 1_não_enviado.",
    );
  });

  test("dada uma diferença de hora, então o número fica com a unidade", () => {
    expect(visto("com o ajuste de 30 h para trás")).toBe("com o ajuste de 30_h para trás");
    expect(visto("2 h e 15 min para a frente")).toBe("2_h e 15_min para a frente");
  });

  test("dado um texto sem nada disso, então ele sai igual", () => {
    expect(juntar("Pela data: Geral")).toBe("Pela data: Geral");
    expect(juntar("dois momentos ao mesmo tempo")).toBe("dois momentos ao mesmo tempo");
    expect(juntar("2 horas de estrada, 14 de março")).toBe("2 horas de estrada, 14 de março");
  });
});

describe("cortarNome: o fim do nome aparece sempre", () => {
  test("dado um nome com mais de 12 sinais, então o segundo pedaço são os 12 últimos", () => {
    expect(cortarNome("Imagem sintetica 0001 (1).jpeg")).toEqual([
      "Imagem sintetica 0",
      "001 (1).jpeg",
    ]);
    expect(cortarNome("SINT_0001.JPEG")).toEqual(["SI", "NT_0001.JPEG"]);
  });

  test("dado um nome com 12 sinais ou menos, então o primeiro pedaço é vazio", () => {
    expect(cortarNome("SINT_001.JPG")).toEqual(["", "SINT_001.JPG"]);
    expect(cortarNome("SINT_1.JPG")).toEqual(["", "SINT_1.JPG"]);
    expect(cortarNome("a.mp4")).toEqual(["", "a.mp4"]);
  });

  test("dado um nome com acento gravado à parte ou com emoji, então nenhum sinal é partido no meio", () => {
    // "é" em dois sinais, como o macOS grava, bem no lugar do corte
    expect(cortarNome("fe\u0301rias_1.jpeg")).toEqual(["f", "érias_1.jpeg"]);
    expect(cortarNome("x🎈1234567.jpg")).toEqual(["x", "🎈1234567.jpg"]);
  });

  test("dado um emoji feito de vários no ponto do corte, então ele vai inteiro", () => {
    // o primeiro são três emojis ligados, e a bandeira, duas letras
    expect(cortarNome("x👨‍👩‍👧1234567.jpg")).toEqual(["x", "👨‍👩‍👧1234567.jpg"]);
    expect(cortarNome("x🇧🇷1234567.jpg")).toEqual(["x", "🇧🇷1234567.jpg"]);
    // e conta como um sinal só: 12 com ele não têm o que cortar
    expect(cortarNome("👨‍👩‍👧1234567.jpg")).toEqual(["", "👨‍👩‍👧1234567.jpg"]);
  });
});

describe("listaDoProblema: aberta até 3, fechada de 4 em diante", () => {
  test("dados 3 arquivos, então a lista está aberta e não há Ver quais", () => {
    expect(listaDoProblema(3, false)).toEqual({ aberta: true, botao: null });
    expect(listaDoProblema(1, false)).toEqual({ aberta: true, botao: null });
  });

  test("dados 4 arquivos, então ela está fechada, com Ver quais; aberta, o botão é Esconder", () => {
    expect(listaDoProblema(4, false)).toEqual({ aberta: false, botao: "Ver quais" });
    expect(listaDoProblema(4, true)).toEqual({ aberta: true, botao: "Esconder" });
  });

  test("dado um problema sem arquivo nenhum, então não há lista nem botão", () => {
    expect(listaDoProblema(0, false)).toEqual({ aberta: false, botao: null });
    expect(listaDoProblema(0, true)).toEqual({ aberta: false, botao: null });
  });
});
