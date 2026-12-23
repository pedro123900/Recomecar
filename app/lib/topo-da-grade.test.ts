import { describe, expect, test } from "vitest";
import { diasDoRetiro } from "./galeria";
import { tituloDaAba, topoDaGrade, type DadosDoTopo } from "./topo-da-grade";

const DIAS = diasDoRetiro({
  data_pre: "2099-09-19",
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
});

const dados = (sobrescrever: Partial<DadosDoTopo> = {}): DadosDoTopo => ({
  filtros: {},
  dias: DIAS,
  momento: null,
  musicas: ["Canção A", "Canção B"],
  eventos: [{ id: 5, nome: "Ação social", data: "2099-08-23" }],
  albuns: [
    { id: 8, nome: "Anjos", grupo: "Equipes", cor: "#7f2639" },
    { id: 9, nome: "Instagramáveis", grupo: null, cor: null },
  ],
  fotos: 0,
  videos: 0,
  pagina: 1,
  paginas: 1,
  ...sobrescrever,
});

// Cada linha da tabela vale com e sem vídeo, com uma e com várias páginas, e
// sem foto: a contagem fecha a linha, e linha vazia não aparece.
function esperarTopo(entrada: Partial<DadosDoTopo>, titulo: string, antes: string) {
  const com = antes ? `${antes} · ` : "";
  const contagens: [Partial<DadosDoTopo>, string][] = [
    [{ fotos: 12, videos: 2 }, `${com}12 fotos e 2 vídeos`],
    [{ fotos: 1 }, `${com}1 foto`],
    [{ videos: 3 }, `${com}3 vídeos`],
    [
      { fotos: 1340, videos: 9, pagina: 2, paginas: 12 },
      `${com}1.340 fotos e 9 vídeos · página 2 de 12`,
    ],
    [{ fotos: 0, videos: 0 }, antes],
  ];
  for (const [contagem, linha] of contagens) {
    const topo = topoDaGrade(dados({ ...entrada, ...contagem }));
    expect({ titulo: topo.titulo, linha: topo.linha }).toEqual({ titulo, linha });
  }
}

describe("topoDaGrade: o que a pessoa está vendo", () => {
  test("dado nenhum filtro, então Todas as fotos e só a contagem", () => {
    esperarTopo({}, "Todas as fotos", "");
  });

  test("dado um dia, então o nome público dele", () => {
    esperarTopo({ filtros: { dia: "dia-2" } }, "Sábado", "");
    esperarTopo({ filtros: { dia: "pre" } }, "Pré-retiro", "");
  });

  test("dado um dia com turno, então o turno por extenso, também no pré-retiro", () => {
    esperarTopo({ filtros: { dia: "dia-2", turno: "manha" } }, "Sábado de manhã", "");
    esperarTopo({ filtros: { dia: "dia-2", turno: "tarde" } }, "Sábado à tarde", "");
    esperarTopo({ filtros: { dia: "dia-2", turno: "noite" } }, "Sábado à noite", "");
    esperarTopo({ filtros: { dia: "pre", turno: "tarde" } }, "Pré-retiro à tarde", "");
  });

  test("dado um momento, então o nome dele e, embaixo, o dia com o turno do próprio momento, com o filtro de turno ligado ou não", () => {
    const momento = { nome: "Momento A", turno: "noite" as const };
    esperarTopo({ filtros: { dia: "dia-2", momento: 7 }, momento }, "Momento A", "Sábado à noite");
    esperarTopo(
      { filtros: { dia: "dia-2", turno: "noite", momento: 7 }, momento },
      "Momento A",
      "Sábado à noite",
    );
  });

  test("dado um momento sem dia lógico, então só o nome dele", () => {
    esperarTopo({ filtros: { momento: 7 }, momento: { nome: "Momento solto", turno: null } }, "Momento solto", "");
  });

  test("dado o Geral, então Geral e, embaixo, o dia, se houver", () => {
    esperarTopo({ filtros: { momento: "geral" } }, "Geral", "");
    esperarTopo({ filtros: { dia: "dia-2", momento: "geral" } }, "Geral", "Sábado");
  });

  test("dada uma música, então o nome dela e, embaixo, Música com o dia e o turno, se houver", () => {
    esperarTopo({ filtros: { musica: "Canção A" } }, "Canção A", "Música");
    esperarTopo({ filtros: { dia: "dia-2", musica: "Canção A" } }, "Canção A", "Música · Sábado");
    esperarTopo(
      { filtros: { dia: "dia-2", turno: "noite", musica: "Canção A" } },
      "Canção A",
      "Música · Sábado à noite",
    );
  });

  test("dado um momento ou o Geral com música, então a linha acrescenta Música: e o nome dela", () => {
    esperarTopo(
      {
        filtros: { dia: "dia-2", momento: 7, musica: "Canção A" },
        momento: { nome: "Momento A", turno: "noite" },
      },
      "Momento A",
      "Sábado à noite · Música: Canção A",
    );
    esperarTopo(
      { filtros: { momento: "geral", musica: "Canção B" } },
      "Geral",
      "Música: Canção B",
    );
  });

  test("dada uma música que nenhuma foto pública tem, então Fotos, e o texto da URL não aparece", () => {
    esperarTopo({ filtros: { musica: "texto posto no link" } }, "Fotos", "");
    esperarTopo({ filtros: { dia: "dia-2", musica: "texto posto no link" } }, "Fotos", "");
    esperarTopo(
      {
        filtros: { dia: "dia-2", momento: 7, musica: "texto posto no link" },
        momento: { nome: "Momento A", turno: "noite" },
      },
      "Momento A",
      "Sábado à noite",
    );
  });

  test("dado um evento, então o nome dele e, embaixo, Preparação e a data; evento que não existe é Fotos", () => {
    esperarTopo({ filtros: { evento: 5 } }, "Ação social", "Preparação · 23 de agosto de 2099");
    esperarTopo({ filtros: { evento: 404 } }, "Fotos", "");
  });

  test("dado um álbum, então o nome dele e, embaixo, o grupo, se houver; álbum que não existe é Fotos", () => {
    esperarTopo({ filtros: { album: 8 } }, "Anjos", "Equipes");
    esperarTopo({ filtros: { album: 9 } }, "Instagramáveis", "");
    esperarTopo({ filtros: { album: 404 } }, "Fotos", "");
  });

  test("dado um álbum, então o título leva o coração na cor dele, também quando é sem cor; os outros filtros não levam", () => {
    expect(topoDaGrade(dados({ filtros: { album: 8 } })).coracao).toEqual({ cor: "#7f2639" });
    expect(topoDaGrade(dados({ filtros: { album: 9 } })).coracao).toEqual({ cor: null });
    expect(topoDaGrade(dados({ filtros: { album: 404 } })).coracao).toBeNull();
    expect(topoDaGrade(dados({ filtros: { dia: "dia-2" } })).coracao).toBeNull();
  });

  test("dado o h1 de qualquer linha da tabela, então o título da aba é ele, o retiro e o grupo, separados por barra", () => {
    const { titulo } = topoDaGrade(
      dados({
        filtros: { dia: "dia-2", momento: 7 },
        momento: { nome: "Momento A", turno: "noite" },
      }),
    );
    expect(tituloDaAba(titulo, "99º Recomeçar")).toBe(
      "Momento A | 99º Recomeçar | Grupo Recomeçar",
    );
  });
});
