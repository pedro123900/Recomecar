import { describe, expect, it } from "vitest";
import {
  agoraEmBrasilia,
  ajusteDaFoto,
  destinoDepoisDeGravar,
  chaveDaCamera,
  dataDoCalendario,
  diferencaEmMinutos,
  foraDoLimite,
  horaCorrigida,
  montarCameras,
  gravacaoTerminada,
  mostrarResultado,
  passosDaResposta,
  previaDoAjuste,
  resultadoDispensado,
  textoRecusaAjuste,
  assinaturaDoAjuste,
  type AjusteDoBanco,
  type FotoDoAjuste,
  type GrupoDeCamera,
} from "./relogio";
import type { EventoDia, JanelaMomento } from "./motor";

describe("diferencaEmMinutos", () => {
  it("dado que a foto marca 09:54:37 e a pessoa diz 21:54 do dia anterior, a diferença é de -720 minutos", () => {
    expect(
      diferencaEmMinutos("2099-09-27 09:54:37", "2099-09-26 21:54:00"),
    ).toBe(-720);
  });

  it("dado que a foto marca 18:00:10 e a pessoa diz 22:07, a diferença é de 247 minutos", () => {
    expect(
      diferencaEmMinutos("2099-09-25 18:00:10", "2099-09-25 22:07:00"),
    ).toBe(247);
  });

  it("dado que a hora certa é a mesma do minuto da foto, a diferença é zero", () => {
    expect(
      diferencaEmMinutos("2099-09-25 18:00:49", "2099-09-25 18:00:00"),
    ).toBe(0);
  });

  it("dada uma câmera já ajustada, a diferença nova sai da hora lida do arquivo, não da corrigida que a tela mostra", () => {
    // ajuste de -720 já guardado: a tela mostra 21:54, o arquivo tem 09:54:37.
    // A pessoa diz 22:10, e o ajuste novo é contra o arquivo, nunca somado em
    // cima do anterior.
    const doArquivo = "2099-09-27 09:54:37";
    expect(diferencaEmMinutos(doArquivo, "2099-09-26 22:10:00")).toBe(-704);
  });

  // No ajuste pela hora que a câmera mostra agora, a hora certa é a de agora,
  // no servidor, com os segundos que o relógio dele tiver. Esses segundos não
  // podem empurrar a diferença para o minuto seguinte: a pessoa só digitou o
  // minuto, e o ajuste é em minutos cheios dos dois lados.
  it("dado que a hora certa tem segundos, os segundos dela não arredondam o minuto", () => {
    expect(
      diferencaEmMinutos("2099-09-25 09:00:00", "2099-09-25 10:00:45"),
    ).toBe(60);
  });

  it("dado que a hora certa tem segundos e está atrás da lida, a diferença negativa também é em minuto cheio", () => {
    expect(
      diferencaEmMinutos("2099-09-25 10:00:00", "2099-09-25 09:00:45"),
    ).toBe(-60);
  });
});

describe("dataDoCalendario", () => {
  it("dada uma data do calendário, ela passa", () => {
    expect(dataDoCalendario("2099-02-28")).toBe(true);
  });

  it("dado 2099-99-99, que o campo recusa mas o endereço aceita, a data não passa", () => {
    expect(dataDoCalendario("2099-99-99")).toBe(false);
  });

  it("dado 30 de fevereiro, que o JS rolaria em silêncio para março, a data não passa", () => {
    expect(dataDoCalendario("2099-02-30")).toBe(false);
  });

  it("dado o que não tem a forma de data, a data não passa", () => {
    expect(dataDoCalendario("2099-1-2")).toBe(false);
  });
});

describe("horaCorrigida", () => {
  // Os três valores abaixo são os mesmos que o D1 local devolveu em 19/12/2026
  // para strftime(..., '+/- N minutes'): a conta do SQL do UPDATE e a do JS da
  // prévia precisam dar exatamente o mesmo.
  it("dada a diferença de -720 minutos, a hora corrigida preserva os segundos da câmera", () => {
    expect(horaCorrigida("2099-09-27 09:54:37", -720)).toBe(
      "2099-09-26 21:54:37",
    );
  });

  it("dada a virada de fevereiro num ano não bissexto, a hora corrigida cai em 1º de março", () => {
    expect(horaCorrigida("2100-02-28 23:30:00", 60)).toBe("2100-03-01 00:30:00");
  });

  it("dada a virada de fevereiro num ano bissexto, a hora corrigida cai em 29 de fevereiro", () => {
    expect(horaCorrigida("2096-02-28 23:30:00", 60)).toBe("2096-02-29 00:30:00");
  });

  it("dada uma foto sem data, a hora corrigida continua sem data", () => {
    expect(horaCorrigida(null, -720)).toBe(null);
  });

  it("dada a diferença zero, a hora não muda", () => {
    expect(horaCorrigida("2099-09-27 09:54:37", 0)).toBe("2099-09-27 09:54:37");
  });
});

describe("foraDoLimite", () => {
  it("dada uma hora que cairia em 1969, fica fora do limite", () => {
    expect(foraDoLimite(horaCorrigida("1970-01-01 00:30:00", -720)!)).toBe(true);
  });

  it("dada uma hora que fica em 1970, está dentro do limite", () => {
    expect(foraDoLimite(horaCorrigida("1970-01-01 00:30:00", -29)!)).toBe(false);
  });

  it("dada uma hora que passaria do ano 9999, fica fora do limite", () => {
    expect(foraDoLimite(horaCorrigida("9999-12-31 23:30:00", 60)!)).toBe(true);
  });
});

describe("agoraEmBrasilia", () => {
  it("dado 21:40 em UTC, a hora de parede de Brasília é 18:40", () => {
    expect(agoraEmBrasilia(new Date("2099-12-19T21:40:00Z"))).toBe(
      "2099-12-19 18:40:00",
    );
  });

  it("dada a virada do dia em UTC, a hora de Brasília ainda é do dia anterior", () => {
    expect(agoraEmBrasilia(new Date("2099-12-20T02:15:30Z"))).toBe(
      "2099-12-19 23:15:30",
    );
  });
});

const grupo = (
  marca: string,
  modelo: string,
  serial: string | null,
  n = 1,
): GrupoDeCamera => ({
  aparelho_marca: marca,
  aparelho_modelo: modelo,
  aparelho_serial: serial,
  n,
  primeira: "2099-09-25 19:30:00",
  ultima: "2099-09-27 16:05:00",
});

const ajuste = (
  marca: string,
  modelo: string,
  serial: string | null,
  minutos: number,
): AjusteDoBanco => ({
  aparelho_marca: marca,
  aparelho_modelo: modelo,
  aparelho_serial: serial,
  minutos,
  origem: "foto",
  referencia_lida: "2099-09-27 09:54:37",
  referencia_certa: "2099-09-26 21:54:00",
  criado_em: "2099-12-19 18:40:00",
});

describe("chaveDaCamera", () => {
  it("dadas duas fotos da mesma marca e modelo, as duas sem número de série, a chave é a mesma", () => {
    expect(chaveDaCamera("Marca A", "Modelo 1", null)).toBe(
      chaveDaCamera("Marca A", "Modelo 1", null),
    );
  });

  it("dado o mesmo modelo, uma com número de série e outra sem, as chaves são diferentes", () => {
    expect(chaveDaCamera("Marca A", "Modelo 1", "S-1")).not.toBe(
      chaveDaCamera("Marca A", "Modelo 1", null),
    );
  });

  it("dado número de série vazio, a chave é a mesma de sem número de série, como no índice único", () => {
    expect(chaveDaCamera("Marca A", "Modelo 1", "")).toBe(
      chaveDaCamera("Marca A", "Modelo 1", null),
    );
  });
});

describe("montarCameras", () => {
  it("dada uma câmera com ajuste guardado, a câmera traz o ajuste junto", () => {
    const cameras = montarCameras(
      [grupo("Marca A", "Modelo 1", null, 38)],
      [ajuste("Marca A", "Modelo 1", null, -720)],
    );
    expect(cameras).toHaveLength(1);
    expect(cameras[0].fotos).toBe(38);
    expect(cameras[0].ajuste?.minutos).toBe(-720);
  });

  it("dado um ajuste guardado para câmera sem número de série, o ajuste é achado (comparação com IS, não =)", () => {
    const cameras = montarCameras(
      [grupo("Marca A", "Modelo 1", null)],
      [ajuste("Marca A", "Modelo 1", null, -720)],
    );
    expect(cameras[0].ajuste).not.toBe(null);
  });

  it("dado um ajuste de câmera com número de série, ele não vale para a câmera sem número de série", () => {
    const cameras = montarCameras(
      [grupo("Marca A", "Modelo 1", null)],
      [ajuste("Marca A", "Modelo 1", "S-1", -720)],
    );
    expect(cameras[0].ajuste).toBe(null);
  });

  it("dado um ajuste guardado e nenhuma foto daquela câmera, ela aparece na lista com zero foto", () => {
    const cameras = montarCameras([], [ajuste("Marca A", "Modelo 1", null, -720)]);
    expect(cameras).toHaveLength(1);
    expect(cameras[0].fotos).toBe(0);
    expect(cameras[0].primeira).toBe(null);
    expect(cameras[0].ultima).toBe(null);
    expect(cameras[0].ajuste?.minutos).toBe(-720);
  });

  it("dadas câmeras de marcas e modelos diferentes, a ordem é por marca e depois modelo", () => {
    const cameras = montarCameras(
      [
        grupo("Marca B", "Modelo 1", null),
        grupo("Marca A", "Modelo 2", null),
        grupo("Marca A", "Modelo 1", null),
      ],
      [],
    );
    expect(cameras.map((c) => `${c.marca} ${c.modelo}`)).toEqual([
      "Marca A Modelo 1",
      "Marca A Modelo 2",
      "Marca B Modelo 1",
    ]);
  });

  it("dada a mesma marca e modelo com e sem número de série, são duas câmeras", () => {
    const cameras = montarCameras(
      [grupo("Marca A", "Modelo 1", null), grupo("Marca A", "Modelo 1", "S-1")],
      [],
    );
    expect(cameras).toHaveLength(2);
  });
});

describe("ajusteDaFoto", () => {
  it("dada uma foto da câmera ajustada, a diferença em minutos é devolvida", () => {
    expect(
      ajusteDaFoto([ajuste("Marca A", "Modelo 1", null, -720)], "Marca A", "Modelo 1", null),
    ).toBe(-720);
  });

  it("dada uma foto sem marca, não há ajuste", () => {
    expect(
      ajusteDaFoto([ajuste("Marca A", "Modelo 1", null, -720)], null, "Modelo 1", null),
    ).toBe(null);
  });

  it("dada uma foto sem modelo, não há ajuste", () => {
    expect(
      ajusteDaFoto([ajuste("Marca A", "Modelo 1", null, -720)], "Marca A", null, null),
    ).toBe(null);
  });

  it("dada uma foto de outra câmera, não há ajuste", () => {
    expect(
      ajusteDaFoto([ajuste("Marca A", "Modelo 1", null, -720)], "Marca B", "Modelo 1", null),
    ).toBe(null);
  });

  it("dada uma foto cuja câmera tem número de série e o ajuste é da mesma câmera, a diferença é devolvida", () => {
    expect(
      ajusteDaFoto([ajuste("Marca A", "Modelo 1", "S-1", 247)], "Marca A", "Modelo 1", "S-1"),
    ).toBe(247);
  });
});

// Cronograma sintético: dois momentos colados na noite do dia 2, e um evento de
// Preparação no dia 10 de setembro.
const MOMENTOS: JanelaMomento[] = [
  { id: 10, inicio: "2099-09-26 20:00:00", fim: "2099-09-26 22:00:00" },
  { id: 11, inicio: "2099-09-26 22:00:00", fim: "2099-09-27 00:00:00" },
];
const EVENTOS: EventoDia[] = [{ id: 20, data: "2099-09-10", horario: null }];

let idFoto = 0;
const foto = (
  arquivo: string | null,
  momentoId: number | null = null,
  eventoId: number | null = null,
  manual = 0,
): FotoDoAjuste => ({
  id: (idFoto += 1),
  capturada_em: arquivo,
  capturada_em_arquivo: arquivo,
  momento_id: momentoId,
  evento_id: eventoId,
  manual,
});

// Foto que entrou pelo modo manual com a hora corrigida fora do limite: tem hora
// no arquivo e nenhuma no site. Sempre à mão, porque é o único caminho dela.
const semDataNoSite = (arquivo: string, momentoId: number | null = null): FotoDoAjuste => ({
  id: (idFoto += 1),
  capturada_em: null,
  capturada_em_arquivo: arquivo,
  momento_id: momentoId,
  evento_id: null,
  manual: 1,
});

const ok = (p: ReturnType<typeof previaDoAjuste>) => {
  if (!p.ok) throw new Error(`prévia recusada: ${p.motivo}`);
  return p;
};

describe("previaDoAjuste", () => {
  it("dadas 3 fotos num momento e um ajuste que as tira de todas as janelas, 3 andam e 3 vão para Geral", () => {
    const fotos = [
      foto("2099-09-26 20:30:00", 10),
      foto("2099-09-26 21:00:00", 10),
      foto("2099-09-26 21:30:00", 10),
    ];
    const p = ok(previaDoAjuste(fotos, -720, 0, MOMENTOS, EVENTOS));
    expect(p.fotos).toBe(3);
    expect(p.vaiParaGeral).toBe(3);
    expect(p.trocaDeMomento).toEqual([]);
    expect(p.entraEmMomento).toEqual([]);
    expect(p.entraNaPreparacao).toEqual([]);
  });

  it("dada uma foto que passa de um momento para outro, ela conta em troca de momento e em mais nada", () => {
    const p = ok(previaDoAjuste([foto("2099-09-26 21:30:00", 10)], 60, 0, MOMENTOS, EVENTOS));
    expect(p.trocaDeMomento).toEqual([{ momentoId: 11, fotos: 1 }]);
    expect(p.vaiParaGeral).toBe(0);
    expect(p.entraEmMomento).toEqual([]);
  });

  it("dada uma foto que estava em Geral e cai dentro de um momento, ela conta em entra em momento", () => {
    const p = ok(previaDoAjuste([foto("2099-09-26 19:30:00", null)], 60, 0, MOMENTOS, EVENTOS));
    expect(p.entraEmMomento).toEqual([{ momentoId: 10, fotos: 1 }]);
    expect(p.trocaDeMomento).toEqual([]);
  });

  it("dada uma foto que cai na data de um evento e fora de todo momento, ela conta em entra na Preparação", () => {
    const p = ok(previaDoAjuste([foto("2099-09-11 10:00:00", null)], -1440, 0, MOMENTOS, EVENTOS));
    expect(p.entraNaPreparacao).toEqual([{ eventoId: 20, fotos: 1 }]);
    expect(p.entraEmMomento).toEqual([]);
  });

  it("dada uma foto colocada à mão, ela conta como foto à mão e não entra em nenhuma categoria de mudança", () => {
    const p = ok(previaDoAjuste([foto("2099-09-26 20:30:00", 10, null, 1)], -720, 0, MOMENTOS, EVENTOS));
    expect(p.aMao).toBe(1);
    expect(p.fotos).toBe(1);
    expect(p.vaiParaGeral).toBe(0);
    expect(p.trocaDeMomento).toEqual([]);
  });

  it("dada uma foto sem hora no arquivo, ela não é contada nem entre as que andam nem nas categorias", () => {
    const p = ok(
      previaDoAjuste(
        [foto("2099-09-26 20:30:00", 10), foto(null, null)],
        -720,
        0,
        MOMENTOS,
        EVENTOS,
      ),
    );
    expect(p.fotos).toBe(1);
    expect(p.vaiParaGeral).toBe(1);
  });

  it("dado o intervalo da câmera e um ajuste de -720 minutos, a prévia diz o intervalo novo", () => {
    const p = ok(
      previaDoAjuste(
        [foto("2099-09-25 19:30:00"), foto("2099-09-27 16:05:00")],
        -720,
        0,
        MOMENTOS,
        EVENTOS,
      ),
    );
    expect(p.de).toBe("2099-09-25 07:30:00");
    expect(p.ate).toBe("2099-09-27 04:05:00");
  });

  it("dado um ajuste que levaria uma foto para antes de 1970, a prévia é recusada com a data que cairia fora", () => {
    const p = previaDoAjuste([foto("1970-01-01 00:30:00")], -720, 0, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("fora-do-limite");
    if (p.motivo !== "fora-do-limite") return;
    expect(p.lidaEm).toBe("1970-01-01 00:30:00");
    expect(p.cairiaEm).toBe("1969-12-31 12:30:00");
    expect(p.minutos).toBe(-720);
  });

  it("dada nenhuma foto na câmera, a prévia é recusada porque não há o que andar", () => {
    const p = previaDoAjuste([], -720, 0, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("sem-foto");
  });

  it("dadas só fotos sem hora no arquivo, a prévia é recusada porque não há o que andar", () => {
    const p = previaDoAjuste([foto(null)], -720, 0, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("sem-foto");
  });
});

describe("assinaturaDoAjuste", () => {
  it("dadas duas prévias iguais, a assinatura é a mesma", () => {
    const fotos = () => [foto("2099-09-26 20:30:00", 10)];
    expect(assinaturaDoAjuste(ok(previaDoAjuste(fotos(), -720, 0, MOMENTOS, EVENTOS)))).toBe(
      assinaturaDoAjuste(ok(previaDoAjuste(fotos(), -720, 0, MOMENTOS, EVENTOS))),
    );
  });

  it("dado que uma foto trocou de momento entre uma prévia e a outra, a assinatura muda", () => {
    const antes = ok(previaDoAjuste([foto("2099-09-26 21:30:00", 10)], 60, 0, MOMENTOS, EVENTOS));
    const depois = ok(previaDoAjuste([foto("2099-09-26 21:30:00", 11)], 60, 0, MOMENTOS, EVENTOS));
    expect(assinaturaDoAjuste(antes)).not.toBe(assinaturaDoAjuste(depois));
  });

  // A gravação só acontece se a assinatura bater, então um destino trocado em
  // outra aba, com a mesma contagem, tem que mudar a assinatura: as duas prévias
  // abaixo têm a mesma foto, o mesmo ajuste, o mesmo intervalo e o mesmo total,
  // e só o momento de destino difere (achado do Gemini, 20/12/2026).
  it("dado que a mesma foto passa a cair em outro momento, a assinatura muda", () => {
    const comA: JanelaMomento[] = [
      { id: 80, inicio: "2099-09-26 20:00:00", fim: "2099-09-26 21:00:00" },
    ];
    const comB: JanelaMomento[] = [
      { id: 81, inicio: "2099-09-26 20:00:00", fim: "2099-09-26 21:00:00" },
    ];
    const antes = ok(previaDoAjuste([foto("2099-09-26 19:10:00", null)], 60, 0, comA, []));
    const depois = ok(previaDoAjuste([foto("2099-09-26 19:10:00", null)], 60, 0, comB, []));
    expect(antes.entraEmMomento).toEqual([{ momentoId: 80, fotos: 1 }]);
    expect(depois.entraEmMomento).toEqual([{ momentoId: 81, fotos: 1 }]);
    expect(assinaturaDoAjuste(antes)).not.toBe(assinaturaDoAjuste(depois));
  });

  it("dado que uma foto foi apagada entre uma prévia e a outra, a assinatura muda", () => {
    const antes = ok(
      previaDoAjuste(
        [foto("2099-09-26 20:30:00", 10), foto("2099-09-26 20:40:00", 10)],
        -720,
        0,
        MOMENTOS,
        EVENTOS,
      ),
    );
    const depois = ok(previaDoAjuste([foto("2099-09-26 20:30:00", 10)], -720, 0, MOMENTOS, EVENTOS));
    expect(assinaturaDoAjuste(antes)).not.toBe(assinaturaDoAjuste(depois));
  });
});

describe("previaDoAjuste sobre uma câmera que já tem ajuste", () => {
  it("dado o ajuste atual de -720 e um ajuste novo de -704, as fotos andam 16 minutos para a frente", () => {
    const p = ok(
      previaDoAjuste([foto("2099-09-27 09:54:37", null)], -704, -720, MOMENTOS, EVENTOS),
    );
    // o que vai para o banco é o ajuste novo; o que a pessoa vê é o movimento
    expect(p.novoAjuste).toBe(-704);
    expect(p.minutos).toBe(16);
  });

  it("dado tirar o ajuste de -720, o ajuste novo é zero e as fotos voltam 720 minutos para a frente", () => {
    const p = ok(
      previaDoAjuste([foto("2099-09-27 09:54:37", null)], 0, -720, MOMENTOS, EVENTOS),
    );
    expect(p.novoAjuste).toBe(0);
    expect(p.minutos).toBe(720);
    expect(p.de).toBe("2099-09-27 09:54:37");
  });

  it("dado o ajuste novo igual ao atual, a prévia é recusada porque nada se move", () => {
    const p = previaDoAjuste([foto("2099-09-27 09:54:37")], -720, -720, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("diferenca-zero");
    if (p.motivo !== "diferenca-zero") return;
    expect(p.temAjuste).toBe(true);
  });

  it("dada uma câmera sem ajuste e a hora que a foto já tem, a prévia é recusada e diz que não há ajuste guardado", () => {
    const p = previaDoAjuste([foto("2099-09-27 09:54:37")], 0, 0, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("diferenca-zero");
    if (p.motivo !== "diferenca-zero") return;
    expect(p.temAjuste).toBe(false);
  });

  // Teste pelo caminho inteiro: a hora que a trava do limite vê é a que
  // somarMinutos devolve, e passado o ano 9999 ela não tem a forma de sempre
  // ('+010009-03-31 05:50'). O teste antigo montava a string à mão e não via
  // isso (achado do Gemini, 19/12/2026).
  it("dado um ajuste que passa do ano 9999, a recusa sai da hora que a conta devolve e diz o limite de cima", () => {
    const p = previaDoAjuste([foto("2099-09-26 08:30:00", null)], 4160000000, 0, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("fora-do-limite");
    if (p.motivo !== "fora-do-limite") return;
    expect(p.cairiaEm).toBe("+010009-03-31 05:50");
    expect(textoRecusaAjuste(p)).toContain("depois de 9999");
    expect(textoRecusaAjuste(p)).toContain("+010009-03-31 05:50");
  });

  it("dado um ajuste que passa para antes do ano zero, a recusa diz o limite de baixo sem embaralhar a data", () => {
    const p = previaDoAjuste([foto("2099-09-26 08:30:00", null)], -1200000000, 0, MOMENTOS, EVENTOS);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.motivo).toBe("fora-do-limite");
    if (p.motivo !== "fora-do-limite") return;
    expect(textoRecusaAjuste(p)).toContain("antes de 1970");
    expect(textoRecusaAjuste(p)).toContain(p.cairiaEm);
  });

  it("dado o ajuste atual, o lugar novo das fotos sai da hora do arquivo, não da hora corrigida de agora", () => {
    // arquivo 08:30, ajuste atual -720 (a foto está em 20:30, dentro do momento
    // 10). O ajuste novo de 0 a devolve para 08:30, fora de todo momento. Com o
    // ajuste somado em cima do anterior, a hora nova seria 25/09 20:30, e tanto
    // `de` quanto a contagem sairiam outras (achado do Gemini, 19/12/2026).
    const p = ok(previaDoAjuste([foto("2099-09-26 08:30:00", 10)], 0, -720, MOMENTOS, EVENTOS));
    expect(p.minutos).toBe(720);
    expect(p.vaiParaGeral).toBe(1);
    expect(p.de).toBe("2099-09-26 08:30:00");
  });
});

describe("foto sem data no site pelo limite, na prévia do ajuste", () => {
  const DA_CAMERA = "2099-09-26 20:30:00";

  it("dada uma foto sem data no site, ela não decide a trava do limite: o ajuste sai", () => {
    const p = previaDoAjuste(
      [foto(DA_CAMERA, 10), semDataNoSite("1970-01-01 00:30:00", 10)],
      -720,
      0,
      MOMENTOS,
      EVENTOS,
    );
    expect(p.ok).toBe(true);
  });

  it("dada uma foto com data cuja hora corrigida sairia do limite, a trava continua recusando o ajuste inteiro", () => {
    const p = previaDoAjuste(
      [foto(DA_CAMERA, 10), foto("1970-01-01 00:30:00", null)],
      -720,
      0,
      MOMENTOS,
      EVENTOS,
    );
    expect(p.ok).toBe(false);
    if (p.ok) throw new Error("tinha que recusar");
    expect(p.motivo).toBe("fora-do-limite");
  });

  it("dada uma foto sem data no site, a prévia conta que ela volta a ter data quando a hora corrigida cabe no limite", () => {
    const p = previaDoAjuste(
      [foto(DA_CAMERA, 10), semDataNoSite("1970-01-01 00:30:00", 10)],
      60,
      0,
      MOMENTOS,
      EVENTOS,
    );
    if (!p.ok) throw new Error("a prévia tinha que sair");
    expect(p.voltamATerData).toBe(1);
    expect(p.seguemSemData).toBe(0);
  });

  it("dada uma foto sem data no site, a prévia conta que ela continua sem data quando a hora corrigida fica fora", () => {
    const p = previaDoAjuste(
      [foto(DA_CAMERA, 10), semDataNoSite("1970-01-01 00:30:00", 10)],
      -720,
      0,
      MOMENTOS,
      EVENTOS,
    );
    if (!p.ok) throw new Error("a prévia tinha que sair");
    expect(p.seguemSemData).toBe(1);
    expect(p.voltamATerData).toBe(0);
  });

  it("dada uma câmera só com foto sem data no site e um ajuste que a mantém fora, não há intervalo a mostrar e o ajuste é recusado", () => {
    const p = previaDoAjuste(
      [semDataNoSite("1970-01-01 00:30:00", 10)],
      -720,
      0,
      MOMENTOS,
      EVENTOS,
    );
    expect(p.ok).toBe(false);
    if (p.ok) throw new Error("tinha que recusar");
    expect(p.motivo).toBe("fora-do-limite");
  });

  it("dada uma foto sem data no site, o intervalo da prévia sai só das fotos que têm data depois do ajuste", () => {
    const p = previaDoAjuste(
      [foto(DA_CAMERA, 10), semDataNoSite("1970-01-01 00:30:00", 10)],
      -720,
      0,
      MOMENTOS,
      EVENTOS,
    );
    if (!p.ok) throw new Error("a prévia tinha que sair");
    expect(p.de).toBe("2099-09-26 08:30:00");
    expect(p.ate).toBe("2099-09-26 08:30:00");
  });

});

// Item 1 da conferência do Pedro (20/12/2026): a prévia não diz só quantas
// fotos mudam de lugar, diz para onde elas vão, agrupadas pelo momento ou pelo
// evento de destino. Nomes de momento e de evento nos testes são sintéticos e
// conferidos contra o cronograma do banco local.
describe("previaDoAjuste: para onde as fotos vão", () => {
  // Três momentos colados do mesmo dia: dá para contar por destino e conferir a
  // ordem sem depender do cronograma dos outros testes.
  const TRES: JanelaMomento[] = [
    { id: 30, inicio: "2099-09-26 20:00:00", fim: "2099-09-26 21:00:00" },
    { id: 31, inicio: "2099-09-26 21:00:00", fim: "2099-09-26 22:00:00" },
    { id: 32, inicio: "2099-09-26 22:00:00", fim: "2099-09-26 23:00:00" },
  ];

  it("dado um ajuste em que duas fotos entram no mesmo momento, a prévia traz esse momento com duas fotos", () => {
    const p = ok(
      previaDoAjuste(
        [foto("2099-09-26 19:10:00", null), foto("2099-09-26 19:30:00", null)],
        60,
        0,
        TRES,
        [],
      ),
    );
    expect(p.entraEmMomento).toEqual([{ momentoId: 30, fotos: 2 }]);
    expect(p.trocaDeMomento).toEqual([]);
  });

  it("dado um ajuste em que fotos de um momento se espalham por dois outros, a troca vem agrupada por destino", () => {
    const p = ok(
      previaDoAjuste(
        [
          foto("2099-09-26 20:10:00", 32),
          foto("2099-09-26 20:20:00", 32),
          foto("2099-09-26 21:10:00", 30),
        ],
        60,
        0,
        TRES,
        [],
      ),
    );
    expect(p.trocaDeMomento).toEqual([
      { momentoId: 31, fotos: 2 },
      { momentoId: 32, fotos: 1 },
    ]);
  });

  // O id maior é o do momento que começa mais cedo, e a foto do momento mais
  // tarde entra primeiro na lista: assim nem a ordem de id nem a de chegada
  // explicam o resultado, só o início do momento (achado do Gemini, 20/12/2026).
  it("dado empate de contagem entre dois destinos, o momento que começa mais cedo vem primeiro", () => {
    const invertidos: JanelaMomento[] = [
      { id: 52, inicio: "2099-09-26 20:00:00", fim: "2099-09-26 21:00:00" },
      { id: 51, inicio: "2099-09-26 22:00:00", fim: "2099-09-26 23:00:00" },
    ];
    const p = ok(
      previaDoAjuste(
        [foto("2099-09-26 21:10:00", null), foto("2099-09-26 19:10:00", null)],
        60,
        0,
        invertidos,
        [],
      ),
    );
    expect(p.entraEmMomento).toEqual([
      { momentoId: 52, fotos: 1 },
      { momentoId: 51, fotos: 1 },
    ]);
  });

  it("dado empate entre dois eventos de datas diferentes, o de data mais antiga vem primeiro", () => {
    const invertidos: EventoDia[] = [
      { id: 62, data: "2099-09-10", horario: null },
      { id: 61, data: "2099-09-11", horario: null },
    ];
    const p = ok(
      previaDoAjuste(
        [foto("2099-09-12 10:00:00", null), foto("2099-09-11 10:00:00", null)],
        -1440,
        0,
        TRES,
        invertidos,
      ),
    );
    expect(p.entraNaPreparacao).toEqual([
      { eventoId: 62, fotos: 1 },
      { eventoId: 61, fotos: 1 },
    ]);
  });

  it("dado empate entre dois eventos da mesma data, o de horário mais cedo vem primeiro", () => {
    const mesmaData: EventoDia[] = [
      { id: 72, data: "2099-09-10", horario: "08:00:00" },
      { id: 71, data: "2099-09-10", horario: "14:00:00" },
    ];
    const p = ok(
      previaDoAjuste(
        [foto("2099-09-11 15:00:00", null), foto("2099-09-11 09:00:00", null)],
        -1440,
        0,
        TRES,
        mesmaData,
      ),
    );
    expect(p.entraNaPreparacao).toEqual([
      { eventoId: 72, fotos: 1 },
      { eventoId: 71, fotos: 1 },
    ]);
  });

  it("dado um ajuste que leva fotos a dois eventos da Preparação, a prévia traz os dois com a contagem", () => {
    const eventos: EventoDia[] = [
      { id: 40, data: "2099-09-10", horario: null },
      { id: 41, data: "2099-09-11", horario: null },
    ];
    const p = ok(
      previaDoAjuste(
        [
          foto("2099-09-11 10:00:00", null),
          foto("2099-09-12 10:00:00", null),
          foto("2099-09-12 11:00:00", null),
        ],
        -1440,
        0,
        TRES,
        eventos,
      ),
    );
    expect(p.entraNaPreparacao).toEqual([
      { eventoId: 41, fotos: 2 },
      { eventoId: 40, fotos: 1 },
    ]);
  });
});

// Itens 2 e 4 da conferência do Pedro (20/12/2026): o resultado da ação anterior
// não fica na tela quando outra prévia abre, e a câmera que some da lista não
// deixa a pessoa numa página de câmera que não existe mais.
// Achado do Gemini na conferência: com as horas gravadas e o re-tag falhando, a
// resposta não traz `ok`, mas a gravação aconteceu. Sem contar esse caso como
// terminada, a tela não limpa o endereço, a prévia é recalculada sobre o banco já
// mudado e aparece um "Nada foi ajustado" logo abaixo do aviso de lugares
// pendentes, dizendo o contrário dele.
describe("gravacaoTerminada", () => {
  it("dada a resposta de sucesso, a gravação terminou", () => {
    expect(gravacaoTerminada({ ocioso: true, ok: true })).toBe(true);
  });

  it("dada a resposta que gravou as horas e não recalculou os lugares, a gravação terminou", () => {
    expect(gravacaoTerminada({ ocioso: true, horasGravadas: true })).toBe(true);
  });

  it("dada uma recusa que não gravou nada, a gravação não terminou", () => {
    expect(gravacaoTerminada({ ocioso: true })).toBe(false);
  });

  it("dada a resposta ainda carregando, a gravação não terminou", () => {
    expect(gravacaoTerminada({ ocioso: false, ok: true })).toBe(false);
  });
});

describe("mostrarResultado", () => {
  const estado = (campos: Partial<Parameters<typeof mostrarResultado>[0]> = {}) =>
    mostrarResultado({
      temResultado: true,
      dispensado: false,
      previaAberta: false,
      mesmaNavegacaoDoEnvio: false,
      mesmaNavegacaoDaGravacao: false,
      ...campos,
    });

  it("dado que não houve ação nenhuma, não há resultado a mostrar", () => {
    expect(estado({ temResultado: false })).toBe(false);
  });

  it("dado o resultado de uma ação e nenhuma prévia aberta, o resultado aparece", () => {
    expect(estado()).toBe(true);
  });

  it("dado que outra prévia abriu depois de gravar, o resultado sai da tela", () => {
    expect(estado({ previaAberta: true })).toBe(false);
  });

  it("dado o render em que a resposta da gravação chega, com a prévia do envio ainda no endereço, o resultado aparece", () => {
    expect(estado({ previaAberta: true, mesmaNavegacaoDoEnvio: true })).toBe(true);
  });

  it("dado o instante entre gravar e a tela limpar o endereço, o resultado continua à vista", () => {
    expect(estado({ previaAberta: true, mesmaNavegacaoDaGravacao: true })).toBe(true);
  });

  it("dada a mesma prévia reaberta depois de gravar, o resultado sai da tela", () => {
    // o endereço é o mesmo da prévia já gravada, mas a navegação é outra: foi a
    // pessoa clicando de novo em "Ver o que muda" com os campos preenchidos
    expect(
      estado({ previaAberta: true, mesmaNavegacaoDoEnvio: false, mesmaNavegacaoDaGravacao: false }),
    ).toBe(false);
  });

  // Achado do CodeRabbit no PR #17: se a pessoa abre outra prévia antes de a
  // resposta chegar, a resposta chega com essa prévia nova no endereço. O
  // resultado não pode aparecer junto dela.
  it("dada outra prévia aberta antes de a resposta chegar, o resultado não aparece junto dela", () => {
    expect(
      estado({ previaAberta: true, mesmaNavegacaoDoEnvio: false, mesmaNavegacaoDaGravacao: false }),
    ).toBe(false);
  });

  it("dado um resultado já dispensado por uma prévia que abriu, ele não volta quando a prévia é cancelada", () => {
    expect(estado({ dispensado: true })).toBe(false);
  });
});

describe("destinoDepoisDeGravar", () => {
  const destino = (campos: Partial<Parameters<typeof destinoDepoisDeGravar>[0]> = {}) =>
    destinoDepoisDeGravar({
      temFoto: true,
      ajusteSaiuSemFoto: false,
      pagina: "?marca=Marca+A&modelo=Modelo+1",
      lista: "/admin/retiros/99-recomecar/relogio",
      ...campos,
    });

  it("dado um ajuste gravado numa câmera que tem foto, a tela volta para a página da câmera", () => {
    expect(destino()).toBe("?marca=Marca+A&modelo=Modelo+1");
  });

  it("dado o ajuste tirado de uma câmera sem foto, a tela volta para a lista de câmeras", () => {
    expect(destino({ temFoto: false, ajusteSaiuSemFoto: true })).toBe(
      "/admin/retiros/99-recomecar/relogio",
    );
  });

  it("dada uma câmera sem foto cujo ajuste continua guardado, a tela fica na página dela", () => {
    expect(destino({ temFoto: false })).toBe("?marca=Marca+A&modelo=Modelo+1");
  });
});

describe("passosDaResposta", () => {
  // Achado do Gemini na conferência de 20/12/2026: os links de sair ficam
  // clicáveis durante o envio, e a resposta que chega fora da prévia precisa ser
  // marcada assim mesmo. Sem a marca, a prévia seguinte nasce herdando o
  // resultado velho na tela e ainda é fechada na hora pela limpeza do endereço.
  it("dado que a pessoa saiu da prévia antes de a resposta chegar, a resposta é marcada como vista e nada é limpo", () => {
    expect(
      passosDaResposta({
        gravado: true,
        respostaJaVista: false,
        previaAberta: false,
        temEnderecoLimpo: true,
        mesmaNavegacaoDoEnvio: true,
        navegacaoPendente: false,
      }),
    ).toEqual({ marcarVista: true, limparEndereco: false });
  });

  it("dada a resposta chegando com a prévia do envio ainda aberta, a resposta é marcada como vista e o endereço é limpo", () => {
    expect(
      passosDaResposta({
        gravado: true,
        respostaJaVista: false,
        previaAberta: true,
        temEnderecoLimpo: true,
        mesmaNavegacaoDoEnvio: true,
        navegacaoPendente: false,
      }),
    ).toEqual({ marcarVista: true, limparEndereco: true });
  });

  // Achado do CodeRabbit no PR #17: limpar aqui apagaria a prévia que a pessoa
  // abriu depois de confirmar, com os valores que ela digitou.
  it("dada outra prévia aberta antes de a resposta chegar, o endereço dela não é limpo", () => {
    expect(
      passosDaResposta({
        gravado: true,
        respostaJaVista: false,
        previaAberta: true,
        temEnderecoLimpo: true,
        mesmaNavegacaoDoEnvio: false,
        navegacaoPendente: false,
      }),
    ).toEqual({ marcarVista: true, limparEndereco: false });
  });

  it("dada a resposta chegando na lista de câmeras, sem endereço para limpar, a resposta é marcada como vista e nada é limpo", () => {
    expect(
      passosDaResposta({
        gravado: true,
        respostaJaVista: false,
        previaAberta: true,
        temEnderecoLimpo: false,
        mesmaNavegacaoDoEnvio: true,
        navegacaoPendente: false,
      }),
    ).toEqual({ marcarVista: true, limparEndereco: false });
  });

  // Achado do CodeRabbit no PR #17, terceiro ciclo: a chave de `useLocation` só
  // troca quando a navegação termina. Agindo com a navegação em curso, a tela
  // limparia o endereço pela chave antiga e cancelaria a prévia que está
  // carregando. Com a navegação parada, o efeito roda de novo e decide com a
  // chave de agora.
  it("dada uma navegação ainda em curso, nada acontece até ela terminar", () => {
    expect(
      passosDaResposta({
        gravado: true,
        respostaJaVista: false,
        previaAberta: true,
        temEnderecoLimpo: true,
        mesmaNavegacaoDoEnvio: true,
        navegacaoPendente: true,
      }),
    ).toEqual({ marcarVista: false, limparEndereco: false });
  });

  it("dada a resposta já vista, nada acontece de novo", () => {
    expect(
      passosDaResposta({
        gravado: true,
        respostaJaVista: true,
        previaAberta: true,
        temEnderecoLimpo: true,
        mesmaNavegacaoDoEnvio: true,
        navegacaoPendente: false,
      }),
    ).toEqual({ marcarVista: false, limparEndereco: false });
  });

  it("dada a gravação ainda em andamento, nada acontece", () => {
    expect(
      passosDaResposta({
        gravado: false,
        respostaJaVista: false,
        previaAberta: true,
        temEnderecoLimpo: true,
        mesmaNavegacaoDoEnvio: true,
        navegacaoPendente: false,
      }),
    ).toEqual({ marcarVista: false, limparEndereco: false });
  });
});

// Medido no navegador em 20/12/2026: depois de confirmar, o fetcher passa por um
// estado de carregamento com a resposta já preenchida. Dispensar o resultado
// nesse momento o apaga antes de ele chegar à tela.
describe("resultadoDispensado", () => {
  it("dada a resposta ainda carregando, o resultado não é dispensado", () => {
    expect(
      resultadoDispensado({ gravado: false, previaAberta: true, visivel: false }),
    ).toBe(false);
  });

  it("dado o resultado escondido por uma prévia aberta, ele é dispensado", () => {
    expect(
      resultadoDispensado({ gravado: true, previaAberta: true, visivel: false }),
    ).toBe(true);
  });

  it("dado o resultado à vista, ele não é dispensado", () => {
    expect(
      resultadoDispensado({ gravado: true, previaAberta: true, visivel: true }),
    ).toBe(false);
  });

  it("dada nenhuma prévia aberta, o resultado não é dispensado", () => {
    expect(
      resultadoDispensado({ gravado: true, previaAberta: false, visivel: true }),
    ).toBe(false);
  });
});
