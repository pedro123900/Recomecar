import { describe, expect, test } from "vitest";
import { arranjarFiltros, rolagemAteOChip, type DadosDosFiltros } from "./filtros-da-grade";
import { diasDoRetiro } from "./galeria";

// quinta a sábado, com pré-retiro: o nome público sai da data
const DIAS = diasDoRetiro({
  data_pre: "2099-08-29",
  data_dia1: "2099-09-03",
  data_dia2: "2099-09-04",
  data_dia3: "2099-09-05",
});

const dados = (sobrescrever: Partial<DadosDosFiltros> = {}): DadosDosFiltros => ({
  filtros: {},
  dias: DIAS,
  turnos: [],
  momentos: [],
  geral: false,
  albuns: [],
  eventos: [],
  musicas: [],
  ...sobrescrever,
});

const url = (chave: string, valor: string | null) => `${chave}=${valor}`;
const arranjo = (sobrescrever: Partial<DadosDosFiltros> = {}) =>
  arranjarFiltros(dados(sobrescrever), url);

// linha -> "Nome: chip, [chip ligado]"
const escrita = (l: { nome: string; chips: { rotulo: string; ligado: boolean }[] }) =>
  `${l.nome}: ${l.chips.map((c) => (c.ligado ? `[${c.rotulo}]` : c.rotulo)).join(", ")}`;

describe("arranjarFiltros: as linhas sempre à vista", () => {
  test("dado nenhum dia ligado, então há uma linha só: os dias e, no fim, o Geral", () => {
    expect(arranjo({ geral: true }).linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, Sexta, Sábado, Geral",
    ]);
    expect(arranjo({ geral: true, filtros: { momento: "geral" } }).linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, Sexta, Sábado, [Geral]",
    ]);
    expect(arranjo().linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, Sexta, Sábado",
    ]);
  });

  test("dado um momento sem dia lógico ligado, então ele entra na linha dos dias, antes do Geral", () => {
    const { linhas } = arranjo({
      filtros: { momento: 7 },
      momentos: [{ id: 7, nome: "Momento solto" }],
      geral: true,
    });
    expect(linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, Sexta, Sábado, [Momento solto], Geral",
    ]);
  });

  test("dado um dia ligado, então são três linhas: dias, turnos e momentos, com o Geral daquele dia na dos momentos", () => {
    const { linhas } = arranjo({
      filtros: { dia: "dia-2", momento: 7 },
      turnos: ["manha", "noite"],
      momentos: [
        { id: 6, nome: "Momento A" },
        { id: 7, nome: "Momento B" },
      ],
      geral: true,
    });
    expect(linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, [Sexta], Sábado",
      "Turnos: Manhã, Noite",
      "Momentos: Momento A, [Momento B], Geral",
    ]);
  });

  test("dado um dia e um turno ligados, então o turno aparece ligado na linha dele", () => {
    const { linhas } = arranjo({
      filtros: { dia: "dia-2", turno: "noite" },
      turnos: ["manha", "noite"],
      momentos: [{ id: 7, nome: "Momento B" }],
    });
    expect(linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, [Sexta], Sábado",
      "Turnos: Manhã, [Noite]",
      "Momentos: Momento B",
    ]);
  });

  test("dado um dia ligado sem foto nenhuma, então as linhas de turnos e de momentos não aparecem", () => {
    expect(arranjo({ filtros: { dia: "dia-3" } }).linhas.map(escrita)).toEqual([
      "Dias: Pré-retiro, Quinta, Sexta, [Sábado]",
    ]);
  });

  test("dado um chip desligado, então ele liga o filtro; dado o ligado, então ele tira", () => {
    const { linhas } = arranjo({
      filtros: { dia: "dia-2" },
      turnos: ["manha"],
      momentos: [{ id: 6, nome: "Momento A" }],
      geral: true,
    });
    expect(linhas.map((l) => l.chips.map((c) => c.url))).toEqual([
      ["dia=pre", "dia=dia-1", "dia=null", "dia=dia-3"],
      ["turno=manha"],
      ["momento=6", "momento=geral"],
    ]);
  });

  test("dados dois momentos com o mesmo nome no mesmo dia, então são dois chips, cada um com a sua identidade", () => {
    const { linhas } = arranjo({
      filtros: { dia: "dia-2" },
      momentos: [
        { id: 6, nome: "Momento A" },
        { id: 7, nome: "Momento A" },
      ],
    });
    const chips = linhas[1].chips;
    expect(chips.map((c) => c.rotulo)).toEqual(["Momento A", "Momento A"]);
    expect(new Set(chips.map((c) => c.id)).size).toBe(2);
  });

  test("dado outro dia ou outro turno, então a linha de momentos é outra, e recomeça do começo; a dos dias continua a mesma", () => {
    const momentos = [
      { id: 6, nome: "Momento A" },
      { id: 7, nome: "Momento B" },
    ];
    const linhas = (filtros: DadosDosFiltros["filtros"]) => {
      const ids = arranjo({ filtros, momentos }).linhas.map((l) => l.id);
      return { dias: ids[0], momentos: ids[1] };
    };
    const sexta = linhas({ dia: "dia-2" });
    expect(linhas({ dia: "dia-3" }).momentos).not.toBe(sexta.momentos);
    expect(linhas({ dia: "dia-2", turno: "noite" }).momentos).not.toBe(sexta.momentos);
    // ligar um momento deixa a linha onde a pessoa a rolou
    expect(linhas({ dia: "dia-2", momento: 7 }).momentos).toBe(sexta.momentos);
    // e é na linha dos dias que está o foco de quem liga ou tira o dia
    expect(linhas({}).dias).toBe(sexta.dias);
  });
});

describe("arranjarFiltros: os grupos que abrem por botão", () => {
  const ACERVO = {
    albuns: [
      { id: 8, nome: "Álbum A", cor: "#7f2639" },
      { id: 9, nome: "Álbum B", cor: null },
    ],
    eventos: [{ id: 5, nome: "Evento A" }],
    musicas: ["Canção A"],
  };

  test("dados álbuns, eventos e músicas com foto, então os botões saem na ordem Álbuns, Preparação, Música", () => {
    const { grupos } = arranjo(ACERVO);
    expect(grupos.map(escrita)).toEqual([
      "Álbuns: Álbum A, Álbum B",
      "Preparação: Evento A",
      "Música: Canção A",
    ]);
    expect(grupos.map((g) => g.id)).toEqual(["albuns", "preparacao", "musica"]);
    expect(grupos.map((g) => g.chips[0].url)).toEqual(["album=8", "evento=5", "musica=Canção A"]);
  });

  test("dado um grupo sem chips, então ele não vira botão", () => {
    expect(arranjo({ musicas: ["Canção A"] }).grupos.map((g) => g.id)).toEqual(["musica"]);
    expect(arranjo().grupos).toEqual([]);
  });

  test("dado um chip de álbum, então ele leva o coração na cor do álbum, também quando é sem cor; os outros chips não levam", () => {
    const { linhas, grupos } = arranjo(ACERVO);
    expect(grupos[0].chips.map((c) => c.coracao)).toEqual([{ cor: "#7f2639" }, { cor: null }]);
    const outros = [...linhas, ...grupos.slice(1)].flatMap((g) => g.chips);
    expect(outros.every((c) => c.coracao === undefined)).toBe(true);
  });

  test("dado um filtro de álbum, de evento ou de música ligado, então o grupo dele já vem aberto; sem nenhum deles, os três vêm fechados", () => {
    expect(arranjo({ ...ACERVO, filtros: { album: 9 } }).aberto).toBe("albuns");
    expect(arranjo({ ...ACERVO, filtros: { evento: 5 } }).aberto).toBe("preparacao");
    expect(arranjo({ ...ACERVO, filtros: { musica: "Canção A" } }).aberto).toBe("musica");
    expect(arranjo({ ...ACERVO, filtros: { dia: "dia-2" } }).aberto).toBeNull();
    expect(arranjo(ACERVO).aberto).toBeNull();
  });

  test("dado um álbum na URL que não existe, então nenhum grupo vem aberto", () => {
    expect(arranjo({ ...ACERVO, filtros: { album: 404 } }).aberto).toBeNull();
  });
});

describe("rolagemAteOChip: o chip ligado entra na vista", () => {
  // linha de 390px de largura, com 16px de folga de cada lado
  const ate = (inicio: number, fim: number, rolagem: number) =>
    rolagemAteOChip({ inicio, fim }, { rolagem, largura: 390 }, 16);

  test("dado o chip já à vista, então a linha não rola", () => {
    expect(ate(16, 120, 0)).toBe(0);
    expect(ate(300, 374, 0)).toBe(0);
    expect(ate(500, 600, 300)).toBe(300);
  });

  test("dado o chip depois da borda direita, então a linha rola só até ele caber, com a folga", () => {
    expect(ate(500, 600, 0)).toBe(226);
    expect(ate(320, 400, 0)).toBe(26);
  });

  test("dado o chip antes da borda esquerda, então a linha volta só até ele aparecer, com a folga", () => {
    expect(ate(200, 300, 400)).toBe(184);
    expect(ate(16, 120, 400)).toBe(0);
  });

  test("dado o chip mais largo que a linha, então vale o começo dele", () => {
    expect(ate(500, 1000, 0)).toBe(484);
  });
});
