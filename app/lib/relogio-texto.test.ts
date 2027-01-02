// Os textos da tela de ajuste de relógio, aprovados pelo Pedro em 19/12/2026
// (Anexo A do plano). Regra do DESIGN.md: toda frase traz um fato, com nome e
// hora quando houver, e nenhuma frase repete o rótulo do botão ou da opção.

import { describe, expect, it } from "vitest";
import {
  avisoSemSerie,
  linhaDaCamera,
  textoLugaresPendentes,
  textoDiferenca,
  textoDoAjusteGuardado,
  textoForaDeCamera,
  textoPrevia,
  textoRecusaAjuste,
  textoTirarSemFoto,
  tituloDaCamera,
  type AjusteDoBanco,
  type PreviaAjuste,
} from "./relogio";

const CAMERA = { marca: "Marca A", modelo: "Modelo 1", serial: null };

const previa = (
  campos: Partial<Extract<PreviaAjuste, { ok: true }>> = {},
): Extract<PreviaAjuste, { ok: true }> => ({
  ok: true,
  novoAjuste: -720,
  minutos: -720,
  fotos: 38,
  de: "2099-09-25 07:30:00",
  ate: "2099-09-27 04:05:00",
  trocaDeMomento: [],
  entraEmMomento: [],
  vaiParaGeral: 0,
  entraNaPreparacao: [],
  aMao: 0,
  voltamATerData: 0,
  seguemSemData: 0,
  ...campos,
});

// Nomes sintéticos, conferidos contra os momentos e os eventos do banco local:
// nenhum deles existe no cronograma cadastrado lá.
const NOMES = {
  momentos: {
    1: "Momento Alfa",
    2: "Momento Beta",
    3: "Momento Gama",
    4: "Momento Delta",
    5: "Momento Épsilon",
  },
  eventos: {
    1: "Evento Alfa",
    2: "Evento Beta",
    3: "Evento Gama",
    4: "Evento Delta",
  },
};

const paraMomentos = (...pares: [number, number][]) =>
  pares.map(([momentoId, fotos]) => ({ momentoId, fotos }));

const paraEventos = (...pares: [number, number][]) =>
  pares.map(([eventoId, fotos]) => ({ eventoId, fotos }));

describe("textoDiferenca", () => {
  it("dado 720 minutos para trás, o texto é 12 h para trás", () => {
    expect(textoDiferenca(-720)).toBe("12 h para trás");
  });

  it("dado 247 minutos para a frente, o texto traz as horas e os minutos", () => {
    expect(textoDiferenca(247)).toBe("4 h e 7 min para a frente");
  });

  it("dado 7 minutos para trás, o texto é só de minutos", () => {
    expect(textoDiferenca(-7)).toBe("7 min para trás");
  });

  it("dado 60 minutos para a frente, o texto é 1 h para a frente", () => {
    expect(textoDiferenca(60)).toBe("1 h para a frente");
  });

  it("dado 1 minuto para trás, o texto é 1 min para trás", () => {
    expect(textoDiferenca(-1)).toBe("1 min para trás");
  });
});

describe("tituloDaCamera", () => {
  it("dada uma câmera sem número de série, o título é marca e modelo", () => {
    expect(tituloDaCamera(CAMERA)).toBe("Marca A Modelo 1");
  });

  it("dada uma câmera com número de série, o título traz a série", () => {
    expect(tituloDaCamera({ ...CAMERA, serial: "S-1" })).toBe(
      "Marca A Modelo 1, série S-1",
    );
  });
});

describe("linhaDaCamera", () => {
  it("dadas 38 fotos num intervalo, a linha traz a contagem e o intervalo", () => {
    expect(
      linhaDaCamera({ fotos: 38, primeira: "2099-09-25 19:30:00", ultima: "2099-09-27 16:05:00" }),
    ).toBe("38 fotos, de 25/09/2099 19:30 a 27/09/2099 16:05.");
  });

  it("dada uma foto só, a linha traz uma hora só", () => {
    expect(
      linhaDaCamera({ fotos: 1, primeira: "2099-09-25 19:30:00", ultima: "2099-09-25 19:30:00" }),
    ).toBe("1 foto, de 25/09/2099 19:30.");
  });

  it("dada uma câmera sem foto na edição, a linha diz isso", () => {
    expect(linhaDaCamera({ fotos: 0, primeira: null, ultima: null })).toBe(
      "Nenhuma foto nesta edição.",
    );
  });

  // Achado do CodeRabbit no PR #17: a foto que entrou à mão com a hora
  // corrigida fora do limite fica com capturada_em nula, e a câmera dela aparece
  // na lista com contagem, mas sem extremos. Dizer "nenhuma foto" seria falso.
  it("dada uma câmera com fotos, mas nenhuma com data no site, a linha traz a contagem e o motivo", () => {
    expect(linhaDaCamera({ fotos: 3, primeira: null, ultima: null })).toBe(
      "3 fotos, nenhuma com data no site: a hora corrigida não coube no limite da data de captura.",
    );
  });
});

const AJUSTE_DE_FOTO: AjusteDoBanco = {
  aparelho_marca: "Marca A",
  aparelho_modelo: "Modelo 1",
  aparelho_serial: null,
  minutos: -720,
  origem: "foto",
  referencia_lida: "2099-09-27 09:54:37",
  referencia_certa: "2099-09-26 21:54:00",
  criado_em: "2099-12-19 18:40:00",
};

describe("textoDoAjusteGuardado", () => {
  it("dado um ajuste vindo de uma foto, o texto traz a hora que a foto marcava e a hora certa", () => {
    expect(textoDoAjusteGuardado(AJUSTE_DE_FOTO)).toBe(
      "Ajuste de 12 h para trás, feito em 19/12/2099 18:40, por uma foto que marcava 27/09/2099 09:54 e foi tirada 26/09/2099 21:54.",
    );
  });

  it("dado um ajuste vindo da câmera, o texto traz a hora que a câmera mostrava", () => {
    expect(
      textoDoAjusteGuardado({
        ...AJUSTE_DE_FOTO,
        minutos: 247,
        origem: "camera",
        referencia_lida: "2099-12-19 14:33:00",
        referencia_certa: "2099-12-19 18:40:00",
      }),
    ).toBe(
      "Ajuste de 4 h e 7 min para a frente, feito em 19/12/2099 18:40, pela câmera, que mostrava 19/12/2099 14:33.",
    );
  });
});

describe("textoPrevia", () => {
  it("dada a prévia de um ajuste, a primeira linha diz quantas fotos andam e quanto", () => {
    expect(textoPrevia(previa(), "Marca A Modelo 1", "antes", false, NOMES)[0]).toBe(
      "38 fotos de Marca A Modelo 1 andam 12 h para trás.",
    );
  });

  it("dada a prévia de tirar o ajuste, a primeira linha diz que as fotos voltam à hora do arquivo", () => {
    expect(textoPrevia(previa({ minutos: 720 }), "Marca A Modelo 1", "antes", true, NOMES)[0]).toBe(
      "38 fotos de Marca A Modelo 1 voltam à hora do arquivo, 12 h para a frente.",
    );
  });

  it("dada uma foto só, a primeira linha fica no singular", () => {
    expect(textoPrevia(previa({ fotos: 1 }), "Marca A Modelo 1", "antes", false, NOMES)[0]).toBe(
      "1 foto de Marca A Modelo 1 anda 12 h para trás.",
    );
  });

  it("dada a prévia, a segunda linha traz o intervalo novo", () => {
    expect(textoPrevia(previa(), "Marca A Modelo 1", "antes", false, NOMES)[1]).toBe(
      "A hora mais antiga passa a ser 25/09/2099 07:30, e a mais nova, 27/09/2099 04:05.",
    );
  });

  it("dada uma foto só, a segunda linha traz uma hora só", () => {
    expect(
      textoPrevia(
        previa({ fotos: 1, de: "2099-09-25 07:30:00", ate: "2099-09-25 07:30:00" }),
        "Marca A Modelo 1",
        "antes",
        false,
        NOMES,
      )[1],
    ).toBe("A hora passa a ser 25/09/2099 07:30.");
  });

  it("dada uma prévia com as quatro categorias, cada uma vira uma frase", () => {
    const linhas = textoPrevia(
      previa({
        trocaDeMomento: paraMomentos([1, 9]),
        entraEmMomento: paraMomentos([2, 5]),
        vaiParaGeral: 2,
        entraNaPreparacao: paraEventos([1, 3]),
      }),
      "Marca A Modelo 1",
      "antes",
      false,
      NOMES,
    );
    expect(linhas.slice(2)).toEqual([
      "9 fotos trocam de momento e vão para Momento Alfa.",
      "5 fotos entram em Momento Beta.",
      "2 fotos saem para Geral, fora de todos os momentos do cronograma.",
      "3 fotos entram em Evento Alfa, evento da Preparação.",
    ]);
  });

  it("dada uma categoria com uma foto só, a frase fica no singular", () => {
    const linhas = textoPrevia(
      previa({
        trocaDeMomento: paraMomentos([1, 1]),
        entraEmMomento: paraMomentos([2, 1]),
        vaiParaGeral: 1,
        entraNaPreparacao: paraEventos([1, 1]),
      }),
      "Marca A Modelo 1",
      "antes",
      false,
      NOMES,
    );
    expect(linhas.slice(2)).toEqual([
      "1 foto troca de momento e vai para Momento Alfa.",
      "1 foto entra em Momento Beta.",
      "1 foto sai para Geral, fora de todos os momentos do cronograma.",
      "1 foto entra em Evento Alfa, evento da Preparação.",
    ]);
  });

  it("dada uma prévia com fotos à mão, a frase diz por que elas ficam onde estão", () => {
    const linhas = textoPrevia(previa({ aMao: 4 }), "Marca A Modelo 1", "antes", false, NOMES);
    expect(linhas.slice(2)).toEqual([
      "4 fotos ficam onde estão, porque foram colocadas à mão no upload.",
    ]);
  });

  it("dada uma prévia em que nada muda de lugar, a frase diz isso", () => {
    expect(textoPrevia(previa(), "Marca A Modelo 1", "antes", false, NOMES).slice(2)).toEqual([
      "Nenhuma foto muda de lugar.",
    ]);
  });

  it("depois de gravar, a primeira linha começa com Pronto e vai para o passado", () => {
    const linhas = textoPrevia(
      previa({ trocaDeMomento: paraMomentos([1, 9]), vaiParaGeral: 2, aMao: 4 }),
      "Marca A Modelo 1",
      "depois",
      false,
      NOMES,
    );
    expect(linhas).toEqual([
      "Pronto: 38 fotos de Marca A Modelo 1 andaram 12 h para trás.",
      "A hora mais antiga passou a ser 25/09/2099 07:30, e a mais nova, 27/09/2099 04:05.",
      "9 fotos trocaram de momento e foram para Momento Alfa.",
      "2 fotos saíram para Geral, fora de todos os momentos do cronograma.",
      "4 fotos ficaram onde estavam, porque foram colocadas à mão no upload.",
    ]);
  });

  it("depois de tirar o ajuste, a primeira linha diz que as fotos voltaram à hora do arquivo, com a diferença", () => {
    expect(
      textoPrevia(previa({ minutos: 720 }), "Marca A Modelo 1", "depois", true, NOMES)[0],
    ).toBe(
      "Pronto: 38 fotos de Marca A Modelo 1 voltaram à hora do arquivo, 12 h para a frente.",
    );
  });

  it("depois de tirar o ajuste de uma foto só, a primeira linha fica no singular, com a diferença", () => {
    expect(
      textoPrevia(
        previa({ fotos: 1, minutos: 720 }),
        "Marca A Modelo 1",
        "depois",
        true,
        NOMES,
      )[0],
    ).toBe("Pronto: 1 foto de Marca A Modelo 1 voltou à hora do arquivo, 12 h para a frente.");
  });
});

// Item 4 da conferência do Pedro (20/12/2026): o limite de duas câmeras do mesmo
// modelo sem número de série, que o plano mandava escrever na tela, aparece na
// lista e no topo da página da câmera, só quando não há série.
describe("avisoSemSerie", () => {
  it("dada uma câmera sem número de série, o aviso diz que as fotos de todas as câmeras do modelo aparecem juntas", () => {
    expect(avisoSemSerie(CAMERA)).toBe(
      "Sem número de série no arquivo: se mais de uma câmera deste modelo foi usada, as fotos de todas aparecem juntas aqui.",
    );
  });

  it("dada uma câmera com número de série, não há aviso", () => {
    expect(avisoSemSerie({ ...CAMERA, serial: "S-1" })).toBe(null);
  });
});

describe("textoForaDeCamera", () => {
  it("dadas fotos sem data e vídeos, os dois números vêm numa frase só", () => {
    expect(textoForaDeCamera(12, 3, 0)).toEqual([
      "12 fotos sem data e 3 vídeos ficam de fora: o ajuste anda com a hora lida do arquivo, e esses arquivos não têm nenhuma. O lugar deles se escolhe no upload.",
    ]);
  });

  it("dadas só fotos sem data, a frase fala só delas", () => {
    expect(textoForaDeCamera(12, 0, 0)).toEqual([
      "12 fotos sem data ficam de fora: o ajuste anda com a hora lida do arquivo, e elas não têm nenhuma. O lugar delas se escolhe no upload.",
    ]);
  });

  it("dados só vídeos, a frase diz que vídeo entra sempre sem data", () => {
    expect(textoForaDeCamera(0, 3, 0)).toEqual([
      "3 vídeos ficam de fora: o ajuste anda com a hora lida do arquivo, e vídeo entra sempre sem data. O lugar deles se escolhe no upload.",
    ]);
  });

  it("dadas fotos sem marca e modelo, a frase diz por que elas ficam de fora", () => {
    expect(textoForaDeCamera(0, 0, 5)).toEqual([
      "5 fotos ficam de fora por não ter marca e modelo no arquivo: sem isso não dá para saber qual câmera tirou cada uma.",
    ]);
  });

  it("dada uma foto só sem marca e modelo, a frase fica no singular", () => {
    expect(textoForaDeCamera(0, 0, 1)).toEqual([
      "1 foto fica de fora por não ter marca e modelo no arquivo: sem isso não dá para saber qual câmera a tirou.",
    ]);
  });

  it("dado nada de fora, não há frase nenhuma", () => {
    expect(textoForaDeCamera(0, 0, 0)).toEqual([]);
  });
});

describe("textoRecusaAjuste", () => {
  it("dada data ou hora em branco, a recusa diz o que preencher", () => {
    expect(textoRecusaAjuste({ motivo: "formulario" })).toBe(
      "Nada foi ajustado. Preencha a data e a hora certas (HH:MM).",
    );
  });

  it("dada diferença zero sem ajuste guardado, a recusa diz só o fato", () => {
    expect(textoRecusaAjuste({ motivo: "diferenca-zero", temAjuste: false })).toBe(
      "Nada foi ajustado. A diferença deu zero: a foto já está na hora digitada.",
    );
  });

  it("dada diferença zero com ajuste guardado, a recusa aponta o caminho de voltar à hora do arquivo", () => {
    expect(textoRecusaAjuste({ motivo: "diferenca-zero", temAjuste: true })).toBe(
      "Nada foi ajustado. A diferença deu zero: a foto já está na hora digitada. Para voltar todas as fotos à hora do arquivo, use Tirar ajuste.",
    );
  });

  it("dada uma foto de outra edição, a recusa diz isso", () => {
    expect(textoRecusaAjuste({ motivo: "foto-de-outra-edicao" })).toBe(
      "Nada foi ajustado. A foto escolhida não está mais nesta edição. Escolha outra.",
    );
  });

  it("dada uma foto de outra câmera, a recusa nomeia a câmera", () => {
    expect(
      textoRecusaAjuste({ motivo: "foto-de-outra-camera", camera: "Marca A Modelo 1" }),
    ).toBe("Nada foi ajustado. A foto escolhida não é de Marca A Modelo 1.");
  });

  it("dada uma câmera que ficou sem foto, a recusa nomeia a câmera", () => {
    expect(textoRecusaAjuste({ motivo: "sem-foto", camera: "Marca A Modelo 1" })).toBe(
      "Nada foi ajustado. Marca A Modelo 1 não tem mais foto nesta edição.",
    );
  });

  it("dado um ajuste que levaria uma foto para antes de 1970, a recusa traz as duas datas", () => {
    expect(
      textoRecusaAjuste({
        motivo: "fora-do-limite",
        minutos: -720,
        lidaEm: "1970-01-01 00:30:00",
        cairiaEm: "1969-12-31 12:30:00",
      }),
    ).toBe(
      "Nada foi ajustado. Com 12 h para trás, a foto de 01/01/1970 00:30 cairia em 31/12/1969 12:30, antes de 1970, que é o limite da data de captura.",
    );
  });

  // A hora vem como a conta de data do JS a devolve, com o sinal e seis dígitos
  // de ano: é a forma que previaDoAjuste entrega, conferida pelo caminho
  // inteiro em relogio.test.ts. Fora de quatro dígitos a data sai crua, porque
  // trocar os pedaços de lugar embaralharia o dia com o mês.
  it("dado um ajuste que passaria do ano 9999, a recusa diz o limite de cima", () => {
    expect(
      textoRecusaAjuste({
        motivo: "fora-do-limite",
        minutos: 60,
        lidaEm: "9999-12-31 23:30:00",
        cairiaEm: "+010000-01-01 00:30",
      }),
    ).toBe(
      "Nada foi ajustado. Com 1 h para a frente, a foto de 31/12/9999 23:30 cairia em +010000-01-01 00:30, depois de 9999, que é o limite da data de captura.",
    );
  });

  it("dada uma câmera sem ajuste guardado, a recusa de tirar nomeia a câmera", () => {
    expect(textoRecusaAjuste({ motivo: "sem-ajuste", camera: "Marca A Modelo 1" })).toBe(
      "Nada foi ajustado. Marca A Modelo 1 não tem ajuste guardado.",
    );
  });

  it("dada uma prévia velha, a recusa avisa que a de agora está na tela", () => {
    expect(textoRecusaAjuste({ motivo: "previa-velha" })).toBe(
      "Nada foi ajustado. O acervo não está mais como a prévia mostrou. A prévia acima é a de agora.",
    );
  });

  it("dado um erro do banco, a recusa diz o que fazer", () => {
    expect(textoRecusaAjuste({ motivo: "banco" })).toBe(
      "Nada foi ajustado. O banco recusou o pedido. Tente de novo; se o erro voltar, avise quem cuida do painel da Cloudflare.",
    );
  });
});

// Frase fora do Anexo A, necessária para o ajuste de uma câmera que ficou sem
// foto não ficar preso: sem ela, não haveria como tirá-lo.
describe("textoTirarSemFoto", () => {
  it("dada a confirmação de tirar o ajuste de uma câmera sem foto, o texto diz que nada muda e por quê", () => {
    expect(textoTirarSemFoto("Marca A Modelo 1", "antes")).toBe(
      "Ajuste de Marca A Modelo 1 sai. Nenhuma foto muda, porque a câmera não tem foto nesta edição.",
    );
  });

  it("depois de tirar, o texto confirma e repete o fato da câmera sem foto", () => {
    expect(textoTirarSemFoto("Marca A Modelo 1", "depois")).toBe(
      "Pronto: ajuste de Marca A Modelo 1 tirado. A câmera não tem foto nesta edição.",
    );
  });
});

describe("textoPrevia: foto sem data no site pelo limite", () => {
  it("dada uma foto que ganha data de volta, a prévia diz isso", () => {
    expect(textoPrevia(previa({ voltamATerData: 1 }), "Marca A Modelo 1", "antes", false, NOMES)).toContain(
      "1 foto sem data pelo limite volta a ter data.",
    );
  });

  it("dadas duas fotos que ganham data de volta, a frase vai no plural", () => {
    expect(textoPrevia(previa({ voltamATerData: 2 }), "Marca A Modelo 1", "antes", false, NOMES)).toContain(
      "2 fotos sem data pelo limite voltam a ter data.",
    );
  });

  it("dada uma foto que continua sem data, a prévia diz o motivo", () => {
    expect(textoPrevia(previa({ seguemSemData: 1 }), "Marca A Modelo 1", "antes", false, NOMES)).toContain(
      "1 foto continua sem data, porque a hora corrigida fica fora do limite.",
    );
  });

  it("depois de gravar, as duas frases vão no passado", () => {
    const linhas = textoPrevia(
      previa({ voltamATerData: 1, seguemSemData: 2 }),
      "Marca A Modelo 1",
      "depois",
      false,
      NOMES,
    );
    expect(linhas).toContain("1 foto sem data pelo limite voltou a ter data.");
    expect(linhas).toContain(
      "2 fotos continuaram sem data, porque a hora corrigida ficou fora do limite.",
    );
  });
});

// Item 1 da conferência do Pedro (20/12/2026): as linhas de lugar dizem para
// onde as fotos vão, agrupadas por destino, com teto de três nomes por frase.
describe("textoPrevia: para onde as fotos vão", () => {
  const linhas = (
    campos: Parameters<typeof previa>[0],
    quando: "antes" | "depois" = "antes",
  ) => textoPrevia(previa(campos), "Marca A Modelo 1", quando, false, NOMES).slice(2);

  it("dado um destino só na troca, a frase diz para onde as fotos vão", () => {
    expect(linhas({ trocaDeMomento: paraMomentos([1, 2]) })).toEqual([
      "2 fotos trocam de momento e vão para Momento Alfa.",
    ]);
  });

  it("dada uma foto só trocando para um destino, a frase fica no singular", () => {
    expect(linhas({ trocaDeMomento: paraMomentos([1, 1]) })).toEqual([
      "1 foto troca de momento e vai para Momento Alfa.",
    ]);
  });

  it("dados três destinos na troca, a frase lista os três com a contagem de cada um", () => {
    expect(linhas({ trocaDeMomento: paraMomentos([1, 4], [2, 1], [3, 1]) })).toEqual([
      "6 fotos trocam de momento: 4 para Momento Alfa, 1 para Momento Beta e 1 para Momento Gama.",
    ]);
  });

  it("dados cinco destinos na troca, a frase traz os três maiores e junta o resto", () => {
    expect(
      linhas({ trocaDeMomento: paraMomentos([1, 5], [2, 3], [3, 2], [4, 1], [5, 1]) }),
    ).toEqual([
      "12 fotos trocam de momento: 5 para Momento Alfa, 3 para Momento Beta, 2 para Momento Gama e 2 para outros 2 momentos.",
    ]);
  });

  it("dado um resto de um momento só, a frase fica no singular", () => {
    expect(linhas({ trocaDeMomento: paraMomentos([1, 5], [2, 3], [3, 2], [4, 1]) })).toEqual([
      "11 fotos trocam de momento: 5 para Momento Alfa, 3 para Momento Beta, 2 para Momento Gama e 1 para outro momento.",
    ]);
  });

  it("dado um destino só na entrada, a frase nomeia o momento", () => {
    expect(linhas({ entraEmMomento: paraMomentos([1, 2]) })).toEqual([
      "2 fotos entram em Momento Alfa.",
    ]);
  });

  it("dados três destinos na entrada, a frase lista os três", () => {
    expect(linhas({ entraEmMomento: paraMomentos([1, 4], [2, 1], [3, 1]) })).toEqual([
      "6 fotos entram em momentos: 4 em Momento Alfa, 1 em Momento Beta e 1 em Momento Gama.",
    ]);
  });

  it("dado um evento só da Preparação, a frase nomeia o evento", () => {
    expect(linhas({ entraNaPreparacao: paraEventos([1, 2]) })).toEqual([
      "2 fotos entram em Evento Alfa, evento da Preparação.",
    ]);
  });

  it("dados dois eventos da Preparação, a frase lista os dois", () => {
    expect(linhas({ entraNaPreparacao: paraEventos([1, 3], [2, 2]) })).toEqual([
      "5 fotos entram em eventos da Preparação: 3 em Evento Alfa e 2 em Evento Beta.",
    ]);
  });

  it("dados quatro eventos da Preparação, a frase traz os três maiores e junta o resto", () => {
    expect(
      linhas({ entraNaPreparacao: paraEventos([1, 4], [2, 3], [3, 1], [4, 1]) }),
    ).toEqual([
      "9 fotos entram em eventos da Preparação: 4 em Evento Alfa, 3 em Evento Beta, 1 em Evento Gama e 1 em outro evento.",
    ]);
  });

  it("depois de gravar, as frases de destino saem no passado", () => {
    expect(
      linhas(
        {
          trocaDeMomento: paraMomentos([1, 4], [2, 2]),
          entraEmMomento: paraMomentos([3, 2]),
          entraNaPreparacao: paraEventos([1, 1]),
        },
        "depois",
      ),
    ).toEqual([
      "6 fotos trocaram de momento: 4 para Momento Alfa e 2 para Momento Beta.",
      "2 fotos entraram em Momento Gama.",
      "1 foto entrou em Evento Alfa, evento da Preparação.",
    ]);
  });
});

// Achado do CodeRabbit no PR #17: as horas e os lugares não cabem no mesmo
// commit do banco, porque o re-tag precisa ler as horas novas para recalcular.
// Se o re-tag falhar depois da gravação, a tela diz o que ficou pendente e por
// onde sair, em vez de anunciar um "Pronto" que mentiria sobre os lugares.
describe("textoLugaresPendentes", () => {
  it("dado que as horas foram gravadas e os lugares não, o aviso diz o que faltou e manda tirar o ajuste e fazer de novo", () => {
    expect(textoLugaresPendentes("MarcaTeste ModeloTeste", false)).toBe(
      "As horas de MarcaTeste ModeloTeste foram ajustadas, mas os lugares das fotos não mudaram: o site não conseguiu recalcular agora. Tire o ajuste e faça de novo.",
    );
  });

  // Achado do Gemini na conferência: tirado o ajuste, não há ajuste a tirar, o
  // link some da tela e `?acao=tirar` recusa. O aviso tem que apontar um
  // caminho que exista sem ajuste guardado.
  it("dado o ajuste tirado e os lugares pendentes, o aviso diz que as horas voltaram ao arquivo e manda fazer o ajuste de novo e tirar outra vez", () => {
    expect(textoLugaresPendentes("MarcaTeste ModeloTeste", true)).toBe(
      "As horas de MarcaTeste ModeloTeste voltaram à hora do arquivo, mas os lugares das fotos não mudaram: o site não conseguiu recalcular agora. Faça o ajuste de novo e tire outra vez.",
    );
  });
});
