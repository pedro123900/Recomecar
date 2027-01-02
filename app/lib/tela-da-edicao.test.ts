import { describe, expect, test } from "vitest";
import {
  barraDaEdicao,
  continuaMarcado,
  fraseDaFaixa,
  guardaAsMarcas,
  problemaDaEdicao,
  resultadoDoApagar,
  telaDaEdicao,
  type ResultadoDoApagar,
} from "./tela-da-edicao";

const FRASE: ResultadoDoApagar = {
  tipo: "frase",
  texto: "40 fotos e 3 vídeos apagados.",
  sobraram: [],
};
const PEDIDAS = [
  { id: 1, chave: "k1", tipo: "foto" },
  { id: 2, chave: "k2", tipo: "foto" },
  { id: 3, chave: "k3", tipo: "video" },
] as const;
const DUVIDA: ResultadoDoApagar = { tipo: "duvida", pedidas: [...PEDIDAS] };
const SOBROU: ResultadoDoApagar = {
  tipo: "problema",
  texto: "2 fotos saíram do site, mas 1 arquivo continua no armazenamento.",
  sobraram: ["_teste/99-teste/originais/sintetica1.jpg"],
};

describe("resultadoDoApagar: quando a frase entra, quando sai e quando vira problema", () => {
  const apagou = (
    resposta: Record<string, unknown> | null,
    antes: ResultadoDoApagar = null,
    pedidas = [...PEDIDAS],
  ) => resultadoDoApagar(antes, { tipo: "apagou", resposta, pedidas });

  test("dado o apagar inteiro, então o resultado é a frase no lugar da contagem", () => {
    expect(apagou({ apagadas: 43, texto: FRASE.texto, sobraram: [] })).toEqual(FRASE);
  });

  test("dado um erro do servidor, então é problema, sem lista", () => {
    expect(apagou({ erro: "Nada foi apagado: o banco recusou o pedido." })).toEqual({
      tipo: "problema",
      texto: "Nada foi apagado: o banco recusou o pedido.",
      sobraram: [],
    });
  });

  test("dado que nenhuma das fotos estava mais na edição, então é problema: nada foi apagado", () => {
    const texto = "Nada foi apagado: as fotos escolhidas já não estavam na edição.";
    expect(apagou({ apagadas: 0, texto, sobraram: [] })).toEqual({
      tipo: "problema",
      texto,
      sobraram: [],
    });
  });

  test("dado um arquivo que ficou no armazenamento, então é problema, com a lista", () => {
    expect(apagou({ apagadas: 2, texto: SOBROU.texto, sobraram: SOBROU.sobraram })).toEqual(SOBROU);
  });

  test("dado o site sem resposta, ou com uma resposta que não diz nada, então fica a dúvida, com o que se pediu", () => {
    expect(apagou(null)).toEqual(DUVIDA);
    expect(apagou({})).toEqual(DUVIDA);
  });

  test("dado o login vencido, então a tela sabe que nada saiu; quando a pessoa entra de novo, a frase sai", () => {
    const vencido = apagou({ login: true });
    expect(vencido).toEqual({
      tipo: "problema",
      texto:
        "Seu login venceu, e as fotos selecionadas não foram apagadas. Entre de novo em outra aba e depois tente aqui.",
      sobraram: [],
      login: true,
    });
    const entrou = resultadoDoApagar(vencido, { tipo: "entrou" });
    expect(problemaDaEdicao(entrou, null, false)).toBeNull();
    expect(fraseDaFaixa(0, 0, entrou)).toBe("");
    // a lista nova, que chega logo depois, não tira o que a pessoa vai tentar apagar de novo
    for (const resultado of [vencido, entrou, DUVIDA]) expect(guardaAsMarcas(resultado)).toBe(true);
    for (const resultado of [null, FRASE, SOBROU]) expect(guardaAsMarcas(resultado)).toBe(false);
    expect(resultadoDoApagar(entrou, { tipo: "filtrou" })).toBeNull();
  });

  test("dado um resultado na tela, quando a pessoa marca, filtra, troca de página ou envia, então ele sai", () => {
    for (const tipo of ["marcou", "filtrou", "trocou-de-pagina", "enviou"] as const) {
      expect(resultadoDoApagar(FRASE, { tipo }), tipo).toBeNull();
      expect(resultadoDoApagar(SOBROU, { tipo }), tipo).toBeNull();
    }
  });

  test("dada a resposta do apagar que chegou no meio do envio, quando ele termina, então a frase sai e o problema fica, porque ninguém leu a lista", () => {
    expect(resultadoDoApagar(FRASE, { tipo: "terminou-o-envio" })).toBeNull();
    expect(resultadoDoApagar(null, { tipo: "terminou-o-envio" })).toBeNull();
    expect(resultadoDoApagar(SOBROU, { tipo: "terminou-o-envio" })).toEqual(SOBROU);
  });
});

describe("resultadoDoApagar: o Apagar que o login vencido barrou", () => {
  const BARRADO = resultadoDoApagar(null, {
    tipo: "apagou",
    resposta: { login: true },
    pedidas: [...PEDIDAS],
  });
  const ENTROU = resultadoDoApagar(BARRADO, { tipo: "entrou" });

  test("dada alguma ainda selecionada, quando a pessoa marca ou desmarca outra, ou envia um lote, então a frase fica, e a lista nova não desmarca nada", () => {
    for (const tipo of ["marcou", "enviou", "terminou-o-envio"] as const) {
      const depois = resultadoDoApagar(BARRADO, { tipo });
      expect(depois, tipo).toBe(BARRADO);
      expect(guardaAsMarcas(depois), tipo).toBe(true);
    }
  });

  test("dada a pessoa que entrou de novo, então a frase sai, e a lista nova não desmarca nada, também se ela marcar outra antes de a lista chegar", () => {
    for (const tipo of ["marcou", "enviou", "terminou-o-envio"] as const) {
      const depois = resultadoDoApagar(ENTROU, { tipo });
      expect(problemaDaEdicao(depois, null, false), tipo).toBeNull();
      expect(guardaAsMarcas(depois), tipo).toBe(true);
    }
  });

  test("dada a última desmarcada, à mão ou no Limpar seleção, então a frase sai, e a lista seguinte vale como sempre", () => {
    for (const antes of [BARRADO, ENTROU]) {
      expect(resultadoDoApagar(antes, { tipo: "desmarcou-todas" })).toBeNull();
    }
    // o que não fala da seleção não sai por causa dela
    for (const antes of [null, FRASE, SOBROU, DUVIDA]) {
      expect(resultadoDoApagar(antes, { tipo: "desmarcou-todas" })).toBe(antes);
    }
  });

  test("dado o Filtrar, o Anterior ou a Próxima, então a frase sai", () => {
    for (const tipo of ["filtrou", "trocou-de-pagina"] as const) {
      expect(resultadoDoApagar(BARRADO, { tipo }), tipo).toBeNull();
    }
  });

  test("dado o Apagar que terminou logo depois de a pessoa entrar, quando o aviso de que ela entrou chega atrasado, então o fim do apagar fica", () => {
    for (const fim of [FRASE, SOBROU, null]) {
      expect(resultadoDoApagar(fim, { tipo: "entrou" })).toBe(fim);
    }
  });
});

describe("resultadoDoApagar: a dúvida, até o site dizer quais ainda existem", () => {
  const conferiu = (restam: string[], antes: ResultadoDoApagar = DUVIDA) =>
    resultadoDoApagar(antes, { tipo: "conferiu", restam });

  test("nada do que a pessoa faz tira a dúvida da tela", () => {
    for (const tipo of [
      "marcou",
      "filtrou",
      "trocou-de-pagina",
      "enviou",
      "terminou-o-envio",
    ] as const) {
      expect(resultadoDoApagar(DUVIDA, { tipo }), tipo).toBe(DUVIDA);
    }
  });

  test("dado que nenhuma existe mais, então é a frase de sempre", () => {
    expect(conferiu([])).toEqual({
      tipo: "frase",
      texto: "2 fotos e 1 vídeo apagados.",
      sobraram: [],
    });
  });

  test("dado que alguma ainda existe, então a tela diz que não foi e manda tentar de novo", () => {
    expect(conferiu(["k2"])).toEqual({
      tipo: "problema",
      texto: "O site não respondeu, e as fotos selecionadas não foram apagadas. Tente de novo.",
      sobraram: [],
    });
  });

  test("dada a resposta que chega depois de a dúvida acabar, então ela não muda nada", () => {
    expect(conferiu(["k1"], FRASE)).toBe(FRASE);
    expect(conferiu(["k1"], null)).toBeNull();
  });

  test("dado o login vencido no segundo Apagar, então continua a dúvida do primeiro", () => {
    expect(
      resultadoDoApagar(DUVIDA, {
        tipo: "apagou",
        resposta: { login: true },
        pedidas: PEDIDAS.slice(0, 1),
      }),
    ).toBe(DUVIDA);
  });

  test("dado o segundo Apagar, também sem resposta, então a dúvida é sobre as duas vezes, sem repetir", () => {
    const antes = resultadoDoApagar(null, {
      tipo: "apagou",
      resposta: null,
      pedidas: PEDIDAS.slice(0, 2),
    });
    const depois = resultadoDoApagar(antes, {
      tipo: "apagou",
      resposta: null,
      pedidas: PEDIDAS.slice(1),
    });
    expect(depois).toEqual(DUVIDA);
  });

  test("dada a foto nova com o número da que saiu, quando o Apagar dela também fica sem resposta, então a dúvida é das duas", () => {
    const nova = { id: 1, chave: "nova", tipo: "foto" } as const;
    const antes = resultadoDoApagar(null, {
      tipo: "apagou",
      resposta: null,
      pedidas: [PEDIDAS[0]],
    });
    const depois = resultadoDoApagar(antes, { tipo: "apagou", resposta: null, pedidas: [nova] });
    expect(depois).toEqual({ tipo: "duvida", pedidas: [PEDIDAS[0], nova] });
    expect(conferiu(["nova"], depois)?.tipo).toBe("problema");
  });

  test("dado o segundo Apagar que não achou nada, então o primeiro tinha dado certo, e é isso que a tela diz", () => {
    const resposta = {
      apagadas: 0,
      texto: "Nada foi apagado: as fotos escolhidas já não estavam na edição.",
      sobraram: [],
    };
    expect(
      resultadoDoApagar(DUVIDA, { tipo: "apagou", resposta, pedidas: PEDIDAS.slice(0, 1) }),
    ).toEqual({ tipo: "frase", texto: "1 foto apagada.", sobraram: [] });
  });
});

describe("continuaMarcado: a seleção depois da dúvida", () => {
  test("dado o que o site respondeu, então só sai quem se pediu para apagar e já não existe", () => {
    // a última é outra foto, que a pessoa marcou depois
    const marcadas = new Set(["k1", "k2", "nova"]);
    expect(continuaMarcado(marcadas, [...PEDIDAS], ["k2"])).toEqual(new Set(["k2", "nova"]));
    expect(continuaMarcado(marcadas, [...PEDIDAS], [])).toEqual(new Set(["nova"]));
  });
});

describe("problemaDaEdicao: uma linha só, e a que mais importa", () => {
  const atraso = (falta: "envio" | "apagar" | null, troca = false, login = false) => ({
    falta,
    troca,
    login,
    vez: 1,
  });
  type Args = Parameters<typeof problemaDaEdicao>;
  const texto = (resultado: Args[0], atraso: Args[1], esperando = false) =>
    problemaDaEdicao(resultado, atraso, esperando)?.texto ?? null;

  test("com a lista em dia, só há o problema do apagar", () => {
    expect(problemaDaEdicao(null, null, false)).toBeNull();
    expect(problemaDaEdicao(FRASE, null, false)).toBeNull();
    expect(problemaDaEdicao(SOBROU, null, false)).toEqual({
      texto: SOBROU.texto,
      sobraram: SOBROU.sobraram,
      acao: null,
    });
  });

  test("dado o login vencido, então cada frase diz a causa e manda entrar de novo, com o caminho do login", () => {
    const casos: [Args[0], Args[1], string][] = [
      [
        null,
        atraso("envio", false, true),
        "O último envio ainda não aparece aqui: seu login venceu. Entre de novo em outra aba, e a lista se atualiza sozinha.",
      ],
      [
        null,
        atraso("apagar", false, true),
        "As fotos apagadas ainda aparecem aqui: seu login venceu. Entre de novo em outra aba, e a lista se atualiza sozinha.",
      ],
      [
        null,
        atraso(null, true, true),
        "Seu login venceu, e a lista continua como estava. Entre de novo em outra aba e depois tente aqui.",
      ],
      [
        DUVIDA,
        atraso(null, false, true),
        "Seu login venceu, e não dá para saber se as fotos foram apagadas. Entre de novo em outra aba, e a lista se atualiza sozinha.",
      ],
    ];
    for (const [resultado, atraso, frase] of casos) {
      expect(problemaDaEdicao(resultado, atraso, false), frase).toEqual({
        texto: frase,
        sobraram: [],
        acao: "login",
      });
    }
    const noApagar = resultadoDoApagar(null, {
      tipo: "apagou",
      resposta: { login: true },
      pedidas: [...PEDIDAS],
    });
    expect(problemaDaEdicao(noApagar, null, false)?.acao).toBe("login");
    // o problema do apagar que não é do login não leva o caminho dele
    expect(problemaDaEdicao(SOBROU, atraso("envio", false, true), false)?.acao).toBeNull();
  });

  test("dada a lista de antes, então a linha diz o que falta nela", () => {
    expect(texto(null, atraso("envio"))).toBe(
      "O último envio ainda não aparece aqui: o site não respondeu. A lista se atualiza sozinha quando a conexão voltar.",
    );
    expect(texto(FRASE, atraso("apagar"))).toBe(
      "As fotos apagadas ainda aparecem aqui: o site não respondeu. A lista se atualiza sozinha quando a conexão voltar.",
    );
    // a leitura falhou, e nenhum arquivo tinha entrado: não há o que contar
    expect(texto(null, atraso(null))).toBeNull();
  });

  test("dado o filtro, ou a página, que não chegou a valer, então a lista continua como estava", () => {
    expect(texto(null, atraso(null, true))).toBe(
      "O site não respondeu, e a lista continua como estava. Confira a internet e tente de novo.",
    );
  });

  test("dada a edição que sumiu do endereço, então a linha não promete que a lista se atualiza", () => {
    expect(problemaDaEdicao(null, { ...atraso("envio"), sumiu: true }, false)).toEqual({
      texto:
        "A lista não se atualiza mais: outra pessoa excluiu esta edição ou trocou o endereço dela.",
      sobraram: [],
      acao: "retiros",
    });
  });

  test("dada a edição que sumiu no Apagar, ou na dúvida dele, então a saída é a lista de retiros", () => {
    const resposta = { erro: "Nada foi apagado: outra pessoa excluiu esta edição.", edicaoSumiu: true } as const;
    const noApagar = resultadoDoApagar(null, { tipo: "apagou", resposta, pedidas: [...PEDIDAS] });
    expect(problemaDaEdicao(noApagar, null, false)).toEqual({
      texto: resposta.erro, sobraram: [], acao: "retiros",
    });
    // a lista não vai se atualizar mais, e a dúvida não pode prometer isso
    expect(problemaDaEdicao(DUVIDA, { ...atraso("apagar"), sumiu: true }, false)).toMatchObject({
      texto: expect.stringMatching(/^A lista não se atualiza mais/), acao: "retiros",
    });
  });

  test("dada outra tentativa no meio, então a frase da que falhou sai até a resposta", () => {
    expect(texto(null, atraso(null, true), true)).toBeNull();
    // o que falta na lista continua faltando
    expect(texto(null, atraso("envio", true), true)).toMatch(/^O último envio ainda não aparece/);
  });

  test("dado o apagar sem resposta, então a linha diz que não dá para saber, com a lista em dia ou não", () => {
    const naoDaParaSaber =
      "O site não respondeu, e não dá para saber se as fotos foram apagadas. A lista se atualiza sozinha quando a conexão voltar.";
    expect(texto(DUVIDA, null)).toBe(naoDaParaSaber);
    expect(texto(DUVIDA, atraso("apagar", true))).toBe(naoDaParaSaber);
  });

  test("dada a dúvida com a lista em dia, quando o login vence na espera, então a frase é a do login, com o caminho dele", () => {
    expect(problemaDaEdicao(DUVIDA, null, false, true)).toEqual({
      texto:
        "Seu login venceu, e não dá para saber se as fotos foram apagadas. Entre de novo em outra aba, e a lista se atualiza sozinha.",
      sobraram: [],
      acao: "login",
    });
  });

  test("dada uma causa mais nova que a do atraso, então vale a mais nova", () => {
    const comLogin = atraso("envio", false, true);
    const semLogin = atraso("envio");
    expect(problemaDaEdicao(null, comLogin, false, false)?.texto).toMatch(/o site não respondeu/);
    expect(problemaDaEdicao(null, semLogin, false, true)?.texto).toMatch(/seu login venceu/);
    expect(problemaDaEdicao(null, comLogin, false, undefined)?.acao).toBe("login");
  });

  test("dados vários ao mesmo tempo, então vale o do apagar, depois a troca, depois a lista de antes", () => {
    expect(texto(SOBROU, atraso("envio", true))).toBe(SOBROU.texto);
    expect(texto(null, atraso("envio", true))).toMatch(/a lista continua como estava/);
  });
});

describe("fraseDaFaixa: o lugar da contagem", () => {
  test("com algo marcado, a contagem do que está na seleção", () => {
    expect(fraseDaFaixa(2, 1, null)).toBe("2 fotos e 1 vídeo na seleção");
    expect(fraseDaFaixa(0, 2, null)).toBe("2 vídeos na seleção");
  });

  test("sem nada marcado, a frase do apagar; sem ela, ou com problema, nada", () => {
    expect(fraseDaFaixa(0, 0, FRASE)).toBe("40 fotos e 3 vídeos apagados.");
    expect(fraseDaFaixa(0, 0, null)).toBe("");
    expect(fraseDaFaixa(0, 0, SOBROU)).toBe("");
    expect(fraseDaFaixa(0, 0, DUVIDA)).toBe("");
  });
});

describe("barraDaEdicao: o pé no celular", () => {
  test("só existe com algo marcado, que traz os botões, ou com algo para contar", () => {
    expect(barraDaEdicao(true, 0, false)).toBeNull();
    expect(barraDaEdicao(true, 3, false)).toBe("botoes");
    expect(barraDaEdicao(true, 3, true)).toBe("botoes");
    expect(barraDaEdicao(true, 0, true)).toBe("resultado");
  });

  test("dada a grade vazia, então não há barra: o que há para contar vai para cima da frase de vazio", () => {
    expect(barraDaEdicao(false, 0, true)).toBeNull();
    expect(barraDaEdicao(false, 0, false)).toBeNull();
  });
});

describe("telaDaEdicao: o que aparece com e sem foto", () => {
  test("dada a edição vazia, então só há a frase, mesmo com um filtro no endereço", () => {
    const vazia = {
      filtros: false,
      noFiltro: null,
      grade: false,
      vazio: "Esta edição ainda não tem foto nem vídeo.",
    };
    expect(telaDaEdicao(0, 0, false, false)).toEqual(vazia);
    expect(telaDaEdicao(0, 0, true, false)).toEqual(vazia);
  });

  test("dada a edição que estava vazia e um envio que a lista ainda não mostra, então a tela não diz que ela não tem foto", () => {
    expect(telaDaEdicao(0, 0, false, true)).toEqual({
      filtros: false,
      noFiltro: null,
      grade: false,
      vazio: null,
    });
  });

  test("dado um filtro sem foto, então os filtros ficam, com a frase e sem a contagem ao lado do botão", () => {
    expect(telaDaEdicao(191, 0, true, true)).toEqual({
      filtros: true,
      noFiltro: null,
      grade: false,
      vazio: "Nenhuma foto neste filtro.",
    });
  });

  test("dado um filtro com fotos, então a contagem dele aparece; sem filtro, não", () => {
    expect(telaDaEdicao(1234, 1023, true, false)).toEqual({
      filtros: true,
      noFiltro: "1.023 neste filtro",
      grade: true,
      vazio: null,
    });
    expect(telaDaEdicao(191, 191, false, true)).toEqual({
      filtros: true,
      noFiltro: null,
      grade: true,
      vazio: null,
    });
  });
});
