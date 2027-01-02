import { describe, expect, test } from "vitest";
import {
  MAX_CHAVES_POR_LOTE,
  MAX_FOTOS_POR_PEDIDO,
  chavesParaApagar,
  chavesQueSobraram,
  contouTodas,
  corpoDeleteObjects,
  dividirEmLotes,
  emAlbumNaPergunta,
  lerChavesVistas,
  lerIdsParaApagar,
  separarPorPrefixo,
  textoApagado,
  textoConfirmacaoApagar,
  tituloApagar,
} from "./apagar";

const ORIGINAL = "_teste/99-recomecar/originais/01JABCDEFGHJKMNPQRSTVWXYZ0.jpg";

describe("chavesParaApagar: o original e as três derivadas", () => {
  test("uma foto vira quatro chaves: original, thumb, media e poster", () => {
    expect(chavesParaApagar([ORIGINAL])).toEqual([
      ORIGINAL,
      "_teste/99-recomecar/derivadas/01JABCDEFGHJKMNPQRSTVWXYZ0/thumb",
      "_teste/99-recomecar/derivadas/01JABCDEFGHJKMNPQRSTVWXYZ0/media",
      "_teste/99-recomecar/derivadas/01JABCDEFGHJKMNPQRSTVWXYZ0/poster",
    ]);
  });

  test("chave fora da convenção: só o original sai, sem derrubar o pedido", () => {
    expect(chavesParaApagar(["legado/foto.jpg"])).toEqual(["legado/foto.jpg"]);
  });
});

describe("separarPorPrefixo: só sai do R2 o que é deste ambiente", () => {
  const DE_TESTE = "_teste/99-recomecar/originais/01ARZ3NDEKTSV4RRFFQ69G5FAV.jpg";
  const DE_PRODUCAO = "retiros/77-sintetico/originais/01BX5ZZKBKACTAV9WEVGEMMVRZ.jpg";

  test("chave sob o prefixo do ambiente fica dentro; a de outro ambiente fica fora", () => {
    expect(separarPorPrefixo([DE_TESTE, DE_PRODUCAO], "_teste")).toEqual({
      dentro: [DE_TESTE],
      fora: [DE_PRODUCAO],
    });
    expect(separarPorPrefixo([DE_TESTE, DE_PRODUCAO], "retiros")).toEqual({
      dentro: [DE_PRODUCAO],
      fora: [DE_TESTE],
    });
  });

  test("prefixo parecido não é o prefixo: a barra faz parte da conferência", () => {
    expect(
      separarPorPrefixo(["_teste2/x/originais/A.jpg", "_teste", "legado/foto.jpg"], "_teste"),
    ).toEqual({
      dentro: [],
      fora: ["_teste2/x/originais/A.jpg", "_teste", "legado/foto.jpg"],
    });
  });
});

describe("dividirEmLotes", () => {
  test("2.500 chaves viram três lotes: 1000, 1000 e 500", () => {
    const chaves = Array.from({ length: 2500 }, (_, i) => `k${i}`);
    const lotes = dividirEmLotes(chaves, MAX_CHAVES_POR_LOTE);
    expect(lotes.map((l) => l.length)).toEqual([1000, 1000, 500]);
    expect(lotes.flat()).toEqual(chaves);
  });

  test("lista vazia não gera lote", () => {
    expect(dividirEmLotes([], MAX_CHAVES_POR_LOTE)).toEqual([]);
  });
});

describe("corpoDeleteObjects: o pedido ao endpoint S3 do R2", () => {
  test("uma chave por Object, em modo quieto", () => {
    expect(corpoDeleteObjects(["a/b", "c/d"])).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>' +
        "<Object><Key>a/b</Key></Object><Object><Key>c/d</Key></Object></Delete>",
    );
  });

  test("caractere especial de XML na chave sai escapado", () => {
    expect(corpoDeleteObjects(["a&b<c>d\"e'f"])).toContain(
      "<Key>a&amp;b&lt;c&gt;d&quot;e&apos;f</Key>",
    );
  });
});

describe("chavesQueSobraram: o que o R2 não apagou", () => {
  const lote = ["a/1", "a/2", "a&3"];

  test("resposta 200 sem erro: nada sobrou", () => {
    expect(
      chavesQueSobraram(200, '<?xml version="1.0"?><DeleteResult></DeleteResult>', lote),
    ).toEqual([]);
  });

  test("resposta 200 com erro em duas chaves devolve as duas, sem escape", () => {
    const xml =
      "<DeleteResult><Deleted><Key>a/1</Key></Deleted>" +
      "<Error><Key>a/2</Key><Code>InternalError</Code></Error>" +
      "<Error><Key>a&amp;3</Key><Code>AccessDenied</Code></Error></DeleteResult>";
    expect(chavesQueSobraram(200, xml, lote)).toEqual(["a/2", "a&3"]);
  });

  test("resposta que não é 200 devolve o lote inteiro", () => {
    expect(chavesQueSobraram(403, "<Error><Code>AccessDenied</Code></Error>", lote)).toEqual(lote);
    expect(chavesQueSobraram(500, "", lote)).toEqual(lote);
  });

  test("resposta 200 que não é um DeleteResult devolve o lote inteiro", () => {
    // corpo vazio, cortado no meio ou página de erro de um intermediário
    expect(chavesQueSobraram(200, "", lote)).toEqual(lote);
    expect(chavesQueSobraram(200, "<html><body>Bad gateway</body></html>", lote)).toEqual(lote);
    expect(chavesQueSobraram(200, "<DeleteResult><Deleted><Key>a/1</Key>", lote)).toEqual(lote);
  });

  test("resposta 200 com DeleteResult vazio, na forma curta, é resposta válida", () => {
    expect(
      chavesQueSobraram(200, '<DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"/>', lote),
    ).toEqual([]);
  });

  test("resposta 200 com DeleteResult torto por dentro devolve o lote inteiro", () => {
    // o Error abre e não fecha: sem a conferência, nenhum erro seria lido
    expect(
      chavesQueSobraram(200, "<DeleteResult><Error><Key>a/2</Key></DeleteResult>", lote),
    ).toEqual(lote);
    expect(
      chavesQueSobraram(
        200,
        "<DeleteResult><Deleted><Key>a/1</Key></Deleted><Error><Key>a/2</Key><Code>X</DeleteResult>",
        lote,
      ),
    ).toEqual(lote);
    // tag que fecha sem ter aberto
    expect(
      chavesQueSobraram(200, "<DeleteResult></Error><Key>a/2</Key></DeleteResult>", lote),
    ).toEqual(lote);
  });

  test("resposta 200 em que o DeleteResult não é a raiz única devolve o lote inteiro", () => {
    expect(
      chavesQueSobraram(200, "<html><DeleteResult></DeleteResult></html>", lote),
    ).toEqual(lote);
    expect(
      chavesQueSobraram(200, "<DeleteResult></DeleteResult><DeleteResult><Error>", lote),
    ).toEqual(lote);
    expect(
      chavesQueSobraram(200, "<DeleteResult></DeleteResult>Bad gateway", lote),
    ).toEqual(lote);
  });

  test("resposta 200 na forma que o R2 manda, com declaração e namespace, é lida inteira", () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
      "<Deleted><Key>a/1</Key></Deleted>" +
      "<Error><Key>a/2</Key><Code>InternalError</Code><Message>We encountered an internal error.</Message></Error>" +
      "</DeleteResult>\n";
    expect(chavesQueSobraram(200, xml, lote)).toEqual(["a/2"]);
  });

  test("a resposta do R2 como ela chega, medida em 19/12/2026 com chaves sintéticas, é lida sem sobra", () => {
    // corpo inteiro do DeleteObjects para três chaves que não existiam: a
    // declaração, o xmlns na raiz e um Deleted com Key por chave (o R2 ignora
    // o modo quieto e lista o que apagou)
    const doR2 =
      '<?xml version="1.0" encoding="UTF-8"?><DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
      "<Deleted><Key>_teste/sonda-inexistente/originais/k1.jpg</Key></Deleted>" +
      "<Deleted><Key>_teste/sonda-inexistente/derivadas/k1/thumb</Key></Deleted>" +
      "<Deleted><Key>_teste/sonda-inexistente/a&amp;b&lt;c&gt;.jpg</Key></Deleted></DeleteResult>";
    const pedidas = [
      "_teste/sonda-inexistente/originais/k1.jpg",
      "_teste/sonda-inexistente/derivadas/k1/thumb",
      "_teste/sonda-inexistente/a&b<c>.jpg",
    ];
    expect(chavesQueSobraram(200, doR2, pedidas)).toEqual([]);
  });

  test("a mesma resposta com um Error no lugar de um Deleted devolve só aquela chave", () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?><DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
      "<Deleted><Key>a/1</Key></Deleted>" +
      "<Error><Key>a&amp;3</Key><Code>AccessDenied</Code><Message>Access Denied</Message></Error></DeleteResult>";
    expect(chavesQueSobraram(200, xml, lote)).toEqual(["a&3"]);
  });

  test("resposta 200 com quebra de linha e recuo entre os itens é lida inteira", () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n<DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">\n' +
      "  <Deleted>\n    <Key>a/1</Key>\n  </Deleted>\n" +
      "  <Error>\n    <Key>a/2</Key>\n    <Code>InternalError</Code>\n  </Error>\n</DeleteResult>\n";
    expect(chavesQueSobraram(200, xml, lote)).toEqual(["a/2"]);
  });

  test("resposta de um lote cheio, com 1000 chaves e três erros, devolve só as três", () => {
    const cheio = Array.from({ length: MAX_CHAVES_POR_LOTE }, (_, i) => `_teste/99-recomecar/originais/k${i}.jpg`);
    const comErro = new Set([cheio[0], cheio[499], cheio[999]]);
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?><DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
      cheio
        .map((c) =>
          comErro.has(c)
            ? `<Error><Key>${c}</Key><Code>InternalError</Code><Message>We encountered an internal error. Please try again.</Message></Error>`
            : `<Deleted><Key>${c}</Key></Deleted>`,
        )
        .join("") +
      "</DeleteResult>";
    expect(chavesQueSobraram(200, xml, cheio)).toEqual([...comErro]);
  });

  // O leitor só confia na forma que conhece: raiz DeleteResult, filhos Deleted
  // e Error, e dentro deles só folhas simples. Fora disso, o lote inteiro.
  test.each([
    ["tag com texto depois do nome", "<DeleteResult lixo></DeleteResult lixo>"],
    [
      "Error com atributo",
      '<DeleteResult><Error xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Key>a/2</Key></Error></DeleteResult>',
    ],
    ["Error curto", "<DeleteResult><Error/></DeleteResult>"],
    [
      "Error com espaço na tag que fecha",
      "<DeleteResult><Error><Key>a/2</Key></Error ></DeleteResult>",
    ],
    [
      "Error com prefixo",
      '<DeleteResult xmlns:s3="http://s3.amazonaws.com/doc/2006-03-01/"><s3:Error><s3:Key>a/2</s3:Key></s3:Error></DeleteResult>',
    ],
    ["Error sem Key", "<DeleteResult><Error><Code>InternalError</Code></Error></DeleteResult>"],
    [
      "Error com duas Key",
      "<DeleteResult><Error><Key>a/1</Key><Key>a/2</Key></Error></DeleteResult>",
    ],
    [
      "Error com Key curta",
      "<DeleteResult><Error><Key/><Code>InternalError</Code></Error></DeleteResult>",
    ],
    [
      "Error com Key dentro de outro elemento",
      "<DeleteResult><Error><Item><Key>a/2</Key></Item></Error></DeleteResult>",
    ],
    [
      "filho que não é Deleted nem Error",
      "<DeleteResult><Falha><Key>a/2</Key></Falha></DeleteResult>",
    ],
    [
      "Error com chave que não estava no pedido",
      "<DeleteResult><Error><Key>b/9</Key><Code>InternalError</Code></Error></DeleteResult>",
    ],
    [
      "Error com entidade que o leitor não conhece na chave",
      "<DeleteResult><Error><Key>a&#x2F;2</Key><Code>InternalError</Code></Error></DeleteResult>",
    ],
    [
      "raiz com atributo que não é o xmlns",
      '<DeleteResult versao="2"><Error><Key>a/2</Key></Error></DeleteResult>',
    ],
    ["texto solto entre os itens", "<DeleteResult>erro<Deleted><Key>a/1</Key></Deleted></DeleteResult>"],
  ])("resposta 200 fora da forma conhecida devolve o lote inteiro: %s", (_caso, xml) => {
    expect(chavesQueSobraram(200, xml, lote)).toEqual(lote);
  });

  test("resposta 200 com erro geral, sem chave, devolve o lote inteiro", () => {
    expect(
      chavesQueSobraram(200, "<Error><Code>InternalError</Code></Error>", lote),
    ).toEqual(lote);
  });
});

describe("lerIdsParaApagar: o servidor confere o pedido", () => {
  test("ids inteiros positivos, sem repetição", () => {
    expect(lerIdsParaApagar([3, 1, 3, 2])).toEqual({ ok: true, ids: [3, 1, 2] });
  });

  test("pedido que não é lista de inteiros positivos é recusado", () => {
    for (const bruto of [null, "1,2", [1, "2"], [0], [1.5], [-1], {}]) {
      expect(lerIdsParaApagar(bruto).ok).toBe(false);
    }
  });

  test("lista vazia é recusada", () => {
    expect(lerIdsParaApagar([])).toEqual({
      ok: false,
      erro: "Nada foi apagado: nenhuma foto estava selecionada.",
    });
  });

  test("mais de 250 fotos num pedido é recusado", () => {
    const ids = Array.from({ length: MAX_FOTOS_POR_PEDIDO + 1 }, (_, i) => i + 1);
    expect(lerIdsParaApagar(ids)).toEqual({
      ok: false,
      erro: "Nada foi apagado: o pedido tinha 251 fotos, e o limite é 250 por vez. Apague uma página de cada vez.",
    });
    expect(lerIdsParaApagar(ids.slice(0, MAX_FOTOS_POR_PEDIDO)).ok).toBe(true);
  });
});

describe("lerChavesVistas: cada foto pedida vai com o arquivo que a grade mostrou", () => {
  const A = "_teste/99-recomecar/originais/01ARZ3NDEKTSV4RRFFQ69G5FAV.jpg";
  const B = "_teste/99-recomecar/originais/01BX5ZZKBKACTAV9WEVGEMMVRZ.mp4";

  test("um par (id, chave) por foto pedida, na ordem do pedido", () => {
    expect(lerChavesVistas({ 7: A, 3: B }, [7, 3])).toEqual({
      ok: true,
      pares: [
        [7, A],
        [3, B],
      ],
    });
  });

  test("chave de foto que não foi pedida não entra", () => {
    expect(lerChavesVistas({ 7: A, 3: B }, [7])).toEqual({ ok: true, pares: [[7, A]] });
  });

  test("foto pedida sem a chave que a grade mostrou: nada é apagado", () => {
    const erro =
      "Nada foi apagado: o pedido não trouxe o arquivo de cada foto. Recarregue a página e selecione de novo.";
    expect(lerChavesVistas({ 7: A }, [7, 3])).toEqual({ ok: false, erro });
    for (const bruto of [undefined, null, "x", [A], { 7: "" }, { 7: 12 }, { 7: null }]) {
      expect(lerChavesVistas(bruto, [7])).toEqual({ ok: false, erro });
    }
  });
});

describe("textos do apagar", () => {
  test("título da confirmação", () => {
    expect(tituloApagar(12, 2)).toBe("Apagar 12 fotos e 2 vídeos?");
    expect(tituloApagar(1, 0)).toBe("Apagar 1 foto?");
  });

  test("confirmação: o que some, sem repetir o título", () => {
    expect(textoConfirmacaoApagar(3)).toBe(
      "O original e as miniaturas saem do armazenamento e do site. 3 estão em álbuns e saem deles. Para voltar, só enviando de novo.",
    );
    expect(textoConfirmacaoApagar(1)).toBe(
      "O original e as miniaturas saem do armazenamento e do site. 1 está em álbum e sai dele. Para voltar, só enviando de novo.",
    );
    expect(textoConfirmacaoApagar(0)).toBe(
      "O original e as miniaturas saem do armazenamento e do site. Para voltar, só enviando de novo.",
    );
  });

  test("as que a pergunta conta: as que a lista mostrou em álbum", () => {
    const marcadas = [{ chave: "a", emAlbum: true }, { chave: "b", emAlbum: false }];
    expect(emAlbumNaPergunta(marcadas, null)).toEqual(["a"]);
  });

  test("dada a pergunta que voltou, então ela conta só as de agora, sem a que já saiu do álbum", () => {
    const marcadas = [{ chave: "a", emAlbum: true }, { chave: "b", emAlbum: false }];
    expect(emAlbumNaPergunta(marcadas, ["b"])).toEqual(["b"]);
  });

  test("a pergunta vale enquanto toda foto em álbum estava na conta dela", () => {
    expect(contouTodas([], [])).toBe(true);
    expect(contouTodas(["a"], ["a", "b"])).toBe(true);
    expect(contouTodas(["a", "c"], ["a", "b"])).toBe(false);
    // de uma tela de antes
    expect(contouTodas(["a"], 1)).toBe(false);
    expect(contouTodas([], undefined)).toBe(true);
  });

  test("resultado sem sobra, com a concordância de cada caso", () => {
    expect(textoApagado(12, 2, 0)).toBe("12 fotos e 2 vídeos apagados.");
    expect(textoApagado(12, 0, 0)).toBe("12 fotos apagadas.");
    expect(textoApagado(1, 0, 0)).toBe("1 foto apagada.");
    expect(textoApagado(0, 1, 0)).toBe("1 vídeo apagado.");
  });

  test("resultado com arquivos que não saíram", () => {
    expect(textoApagado(12, 2, 5)).toBe(
      "12 fotos e 2 vídeos saíram do site, mas 5 arquivos continuam no armazenamento. Mande esta lista a quem cuida do painel da Cloudflare:",
    );
    expect(textoApagado(1, 0, 1)).toBe(
      "1 foto saiu do site, mas 1 arquivo continua no armazenamento. Mande esta lista a quem cuida do painel da Cloudflare:",
    );
  });

  test("nenhuma das fotos pedidas existia mais", () => {
    expect(textoApagado(0, 0, 0)).toBe(
      "Nada foi apagado: as fotos escolhidas já não estavam na edição.",
    );
  });
});
