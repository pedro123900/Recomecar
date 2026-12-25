import { describe, expect, test } from "vitest";
import { diasDoRetiro, type FiltrosGrade } from "./galeria";
import { numeroDaGrade, semFoto, tituloDaPagina } from "./topo-da-grade";

const DIAS = diasDoRetiro({
  data_pre: "2099-09-19",
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
});

describe("numeroDaGrade: o número é o título", () => {
  test("dada cada linha da tabela, então o número, a palavra ao lado e a linha de baixo são os da tabela, no singular e no plural", () => {
    const tabela: [number, number, string, string, string][] = [
      [182, 7, "182", "fotos", "e 7 vídeos"],
      [12, 1, "12", "fotos", "e 1 vídeo"],
      [1, 0, "1", "foto", ""],
      [0, 4, "4", "vídeos", ""],
      [0, 1, "1", "vídeo", ""],
      [4312, 63, "4.312", "fotos", "e 63 vídeos"],
      [4312, 1063, "4.312", "fotos", "e 1.063 vídeos"],
      [0, 0, "0", "fotos", ""],
    ];
    for (const [fotos, videos, numero, palavra, resto] of tabela) {
      expect(numeroDaGrade(fotos, videos)).toMatchObject({ numero, palavra, resto });
    }
  });

  // O tamanho sai pronto do servidor, como conta de CSS. Aqui ela é resolvida com
  // a largura da tela, como o navegador faz.
  const tamanhoEm = (tela: number, fotos: number, videos: number) => {
    const { tamanho } = numeroDaGrade(fotos, videos);
    const conta = tamanho.match(
      /^min\((\d+)px, \(100vw - ([\d.]+)px\) \/ ([\d.]+)\)$/,
    );
    if (!conta) throw new Error(`conta fora da forma: ${tamanho}`);
    const [maximo, legenda, algarismos] = conta.slice(1).map(Number);
    return Math.min(maximo, (tela - legenda) / algarismos).toFixed(1);
  };

  test("dada cada linha da tabela de tamanhos, então a conta dá o tamanho da tabela em 390 e em 360px", () => {
    const tabela: [number, number, string, string][] = [
      [182, 7, "122.0", "122.0"],
      [888, 88, "122.0", "105.0"],
      [4312, 63, "88.0", "86.5"],
      [10482, 88, "77.3", "66.3"],
    ];
    for (const [fotos, videos, em390, em360] of tabela) {
      expect(tamanhoEm(390, fotos, videos)).toBe(em390);
      expect(tamanhoEm(360, fotos, videos)).toBe(em360);
    }
  });

  test("dados todos os algarismos, o ponto e as quatro palavras, então a conta leva a largura medida de cada um", () => {
    // as contas do protótipo aprovado, inteiras; juntas, passam pelas 28 larguras
    const tabela: [number, number, string][] = [
      [1, 0, "min(122px, (100vw - 113.2px) / 0.36)"],
      [0, 1, "min(122px, (100vw - 127.8px) / 0.36)"],
      [0, 4, "min(122px, (100vw - 140.7px) / 0.57)"],
      [888, 50, "min(122px, (100vw - 192.8px) / 1.59)"],
      [5679, 0, "min(88px, (100vw - 119.0px) / 2.21)"],
      [9705, 1, "min(88px, (100vw - 149.0px) / 2.26)"],
      [12345, 12497, "min(88px, (100vw - 214.8px) / 2.61)"],
    ];
    for (const [fotos, videos, tamanho] of tabela) {
      expect(numeroDaGrade(fotos, videos).tamanho).toBe(tamanho);
    }
  });

  test("dadas 999 e 1.000 fotos, então o máximo é 122 e 88px, e só a segunda é de milhar", () => {
    // numa tela larga, em que o bloco cabe inteiro
    expect(tamanhoEm(1366, 999, 0)).toBe("122.0");
    expect(numeroDaGrade(999, 0).mil).toBe(false);
    expect(tamanhoEm(1366, 1000, 0)).toBe("88.0");
    expect(numeroDaGrade(1000, 0).mil).toBe(true);
    // quem manda é o número mostrado, e não a soma dos dois
    expect(numeroDaGrade(999, 1000).mil).toBe(false);
    expect(numeroDaGrade(0, 1000).mil).toBe(true);
  });
});

describe("numeroDaGrade: o que o leitor de tela ouve", () => {
  test("dada qualquer contagem, então é uma frase só, com os espaços", () => {
    expect(numeroDaGrade(182, 7).frase).toBe("182 fotos e 7 vídeos");
    expect(numeroDaGrade(1, 0).frase).toBe("1 foto");
    expect(numeroDaGrade(0, 4).frase).toBe("4 vídeos");
    expect(numeroDaGrade(0, 0).frase).toBe("0 fotos");
    expect(numeroDaGrade(4312, 1).frase).toBe("4.312 fotos e 1 vídeo");
  });
});

describe("semFoto: a frase da página sem foto", () => {
  test("dado só o dia, então a frase usa o nome da aba dele", () => {
    expect(semFoto({ dia: "dia-1" }, DIAS)).toEqual({
      frase: "Sexta ainda não tem fotos.",
      verTodas: true,
    });
    expect(semFoto({ dia: "pre" }, DIAS).frase).toBe("Pré-retiro ainda não tem fotos.");
  });

  test("dado um turno, um álbum, um evento ou o Geral, então a frase é Nenhuma foto aqui.", () => {
    const aqui = { frase: "Nenhuma foto aqui.", verTodas: true };
    expect(semFoto({ dia: "dia-2", turno: "noite" }, DIAS)).toEqual(aqui);
    expect(semFoto({ album: 8 }, DIAS)).toEqual(aqui);
    expect(semFoto({ evento: 5 }, DIAS)).toEqual(aqui);
    expect(semFoto({ momento: "geral" }, DIAS)).toEqual(aqui);
  });

  test("dado um retiro com todas as fotos em álbum exclusivo, sem filtro, então a frase é a mesma, sem o botão, que não levaria a lugar nenhum", () => {
    expect(semFoto({}, DIAS)).toEqual({ frase: "Nenhuma foto aqui.", verTodas: false });
  });
});

describe("tituloDaPagina: o <title> diz o filtro, o retiro e o grupo", () => {
  const titulo = (filtros: FiltrosGrade) =>
    tituloDaPagina(
      {
        filtros,
        dias: DIAS,
        momentos: [{ id: 7, nome: "Momento A" }],
        eventos: [{ id: 5, nome: "Ação social" }],
        albuns: [{ id: 8, nome: "Anjos" }],
      },
      "99 Recomeçar",
    );

  test("dado nenhum filtro, então Todas as fotos", () => {
    expect(titulo({})).toBe("Todas as fotos | 99 Recomeçar | Grupo Recomeçar");
  });

  test("dado cada filtro, então o nome dele", () => {
    const tabela: [FiltrosGrade, string][] = [
      [{ dia: "dia-2" }, "Sábado"],
      [{ dia: "pre" }, "Pré-retiro"],
      [{ dia: "dia-2", turno: "manha" }, "Sábado de manhã"],
      [{ dia: "dia-2", turno: "tarde" }, "Sábado à tarde"],
      [{ dia: "dia-2", turno: "noite" }, "Sábado à noite"],
      [{ dia: "dia-2", momento: 7 }, "Momento A"],
      [{ dia: "dia-2", turno: "noite", momento: 7 }, "Momento A"],
      [{ momento: 7 }, "Momento A"],
      [{ momento: "geral" }, "Geral"],
      [{ evento: 5 }, "Ação social"],
      [{ album: 8 }, "Anjos"],
    ];
    for (const [filtros, nome] of tabela) {
      expect(titulo(filtros)).toBe(`${nome} | 99 Recomeçar | Grupo Recomeçar`);
    }
  });

  test("dado um álbum ou um evento sem foto pública, ou que não existe, então Fotos: o nome dele não sai", () => {
    expect(titulo({ album: 404 })).toBe("Fotos | 99 Recomeçar | Grupo Recomeçar");
    expect(titulo({ evento: 404 })).toBe("Fotos | 99 Recomeçar | Grupo Recomeçar");
  });
});
