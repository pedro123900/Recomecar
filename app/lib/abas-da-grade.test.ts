import { describe, expect, test } from "vitest";
import {
  arranjarAbas,
  FECHADO,
  retiroVazio,
  rolagemAteOMeio,
  verTodas,
  type Aberto,
  type DadosDasAbas,
} from "./abas-da-grade";
import {
  analisarFiltros,
  diasDoRetiro,
  urlDaGrade,
  type FiltrosGrade,
  type MomentoDoFiltro,
} from "./galeria";

// Retiro sintético, em 2099: a sexta só tem foto de noite, o sábado tem os três
// turnos, e o domingo, dois.
const DIAS = diasDoRetiro({
  data_pre: null,
  data_dia1: "2099-09-25",
  data_dia2: "2099-09-26",
  data_dia3: "2099-09-27",
});

const momento = (id: number, nome: string, dia: string, inicio: string): MomentoDoFiltro => ({
  id,
  nome,
  dia,
  inicio,
});

const MOMENTOS = [
  momento(21, "Boas-vindas", "2099-09-25", "2099-09-25 20:00:00"),
  momento(22, "Jogo dos nomes", "2099-09-25", "2099-09-25 21:00:00"),
  momento(31, "Alongamento", "2099-09-26", "2099-09-26 08:00:00"),
  momento(32, "Gincana", "2099-09-26", "2099-09-26 10:00:00"),
  momento(33, "Oficina de cartas", "2099-09-26", "2099-09-26 14:00:00"),
  momento(34, "Fogueira", "2099-09-26", "2099-09-26 20:00:00"),
  // depois da meia-noite, ainda no dia lógico do sábado
  momento(35, "Chá da madrugada", "2099-09-26", "2099-09-27 00:30:00"),
  momento(41, "Trilha curta", "2099-09-27", "2099-09-27 09:00:00"),
  momento(42, "Futebol", "2099-09-27", "2099-09-27 14:00:00"),
];

const DADOS: DadosDasAbas = {
  dias: DIAS,
  momentos: MOMENTOS,
  albuns: [
    { id: 7, nome: "Sorrisos", cor: "#F2C21F" },
    { id: 8, nome: "Paisagens", cor: null },
  ],
  eventos: [
    { id: 5, nome: "Montagem dos kits" },
    { id: 6, nome: "Ensaio do coral" },
  ],
  geral: true,
  vazio: null,
};

const CAMINHO = "/retiros/99-recomecar/fotos";

const SO_EXTRAS: Aberto = { extras: true, grupo: null };
const NOS_ALBUNS: Aberto = { extras: true, grupo: "albuns" };
const NA_PREPARACAO: Aberto = { extras: true, grupo: "preparacao" };

const nomes = (itens: { nome: string }[] | undefined) => itens?.map((i) => i.nome);
const estados = (itens: { nome: string; estado: string }[] | undefined) =>
  Object.fromEntries((itens ?? []).map((i) => [i.nome, i.estado]));

describe("arranjarAbas: o que aparece", () => {
  test("dado nenhum filtro, então as abas são os dias e Extras, todas soltas, sem faixa e sem linha de baixo", () => {
    const { abas, faixa, fio, linha } = arranjarAbas(DADOS, {}, FECHADO, CAMINHO);
    expect(nomes(abas)).toEqual(["Sexta", "Sábado", "Domingo", "Extras"]);
    expect(abas.map((a) => a.estado)).toEqual(["solta", "solta", "solta", "solta"]);
    expect(faixa).toBeNull();
    expect(fio).toBe(false);
    expect(linha).toBeNull();
  });

  test("dado o sábado ligado, então a aba dele filtra, a faixa tem os turnos com foto e a linha tem os momentos do dia, na ordem", () => {
    const { abas, faixa, fio, linha } = arranjarAbas(DADOS, { dia: "dia-2" }, FECHADO, CAMINHO);
    expect(estados(abas)).toEqual({
      Sexta: "solta",
      Sábado: "filtra",
      Domingo: "solta",
      Extras: "solta",
    });
    // os pés ligam a aba do dia à faixa, que é a dela
    expect(abas.filter((a) => a.pes).map((a) => a.nome)).toEqual(["Sábado"]);
    expect(faixa).toMatchObject({ nome: "Turnos", estado: "filtra" });
    expect(estados(faixa?.opcoes)).toEqual({ Manhã: "solta", Tarde: "solta", Noite: "solta" });
    expect(fio).toBe(false);
    expect(linha?.nome).toBe("Momentos");
    expect(nomes(linha?.itens)).toEqual([
      "Alongamento",
      "Gincana",
      "Oficina de cartas",
      "Fogueira",
      "Chá da madrugada",
    ]);
  });

  test("dados o sábado, a noite e um momento ligados, então os três filtram, e a linha tem só os momentos da noite", () => {
    const { abas, faixa, linha } = arranjarAbas(
      DADOS,
      { dia: "dia-2", turno: "noite", momento: 34 },
      FECHADO,
      CAMINHO,
    );
    expect(estados(abas)).toMatchObject({ Sábado: "filtra" });
    expect(estados(faixa?.opcoes)).toEqual({ Manhã: "solta", Tarde: "solta", Noite: "filtra" });
    expect(estados(linha?.itens)).toEqual({ Fogueira: "filtra", "Chá da madrugada": "solta" });
  });

  test("dado um dia com foto num turno só, então não há faixa, há o fio, e a linha tem os momentos dele", () => {
    const { abas, faixa, fio, linha } = arranjarAbas(DADOS, { dia: "dia-1" }, FECHADO, CAMINHO);
    expect(estados(abas)).toMatchObject({ Sexta: "filtra" });
    expect(faixa).toBeNull();
    expect(fio).toBe(true);
    expect(nomes(linha?.itens)).toEqual(["Boas-vindas", "Jogo dos nomes"]);
  });

  // Sem nenhuma foto, ou só com foto sem momento: nos dois casos nenhum momento
  // dele chega na lista.
  test("dado um dia sem momento com foto, então a aba dele existe e liga, com o fio, sem faixa e sem linha", () => {
    const semDomingo = { ...DADOS, momentos: MOMENTOS.filter((m) => m.dia !== "2099-09-27") };
    expect(nomes(arranjarAbas(semDomingo, {}, FECHADO, CAMINHO).abas)).toContain("Domingo");
    const { abas, faixa, fio, linha } = arranjarAbas(
      semDomingo,
      { dia: "dia-3" },
      FECHADO,
      CAMINHO,
    );
    expect(estados(abas)).toMatchObject({ Domingo: "filtra" });
    expect(faixa).toBeNull();
    expect(fio).toBe(true);
    expect(linha).toBeNull();
  });

  test("dado um turno do endereço que ficou sem foto, num dia com faixa, então ele aparece ligado na faixa, e os outros sem foto não", () => {
    // o domingo só tem foto de manhã e de tarde; o sábado, aqui, só de manhã e de noite
    const semTarde = { ...DADOS, momentos: MOMENTOS.filter((m) => m.id !== 33) };
    const noite = arranjarAbas(semTarde, { dia: "dia-3", turno: "noite" }, FECHADO, CAMINHO);
    expect(estados(noite.faixa?.opcoes)).toEqual({
      Manhã: "solta",
      Tarde: "solta",
      Noite: "filtra",
    });
    expect(noite.linha).toBeNull();
    const manha = arranjarAbas(semTarde, { dia: "dia-2", turno: "manha" }, FECHADO, CAMINHO);
    expect(estados(manha.faixa?.opcoes)).toEqual({ Manhã: "filtra", Noite: "solta" });
  });

  test("dado o sábado ligado, quando abro Extras, então o sábado continua filtrando, sem os pés, e a faixa é a de Extras", () => {
    const { abas, faixa, fio, linha } = arranjarAbas(
      DADOS,
      { dia: "dia-2" },
      SO_EXTRAS,
      CAMINHO,
    );
    expect(estados(abas)).toEqual({
      Sexta: "solta",
      Sábado: "filtra",
      Domingo: "solta",
      Extras: "so-aberta",
    });
    expect(abas.filter((a) => a.pes).map((a) => a.nome)).toEqual(["Extras"]);
    expect(faixa).toMatchObject({ nome: "Extras", estado: "so-aberta" });
    expect(estados(faixa?.opcoes)).toEqual({
      Álbuns: "solta",
      Preparação: "solta",
      Geral: "solta",
    });
    expect(nomes(faixa?.opcoes)).toEqual(["Álbuns", "Preparação", "Geral"]);
    expect(fio).toBe(false);
    expect(linha).toBeNull();
  });

  test("dado um grupo só aberto, então a opção dele está aberta, sem filtrar, e a linha tem os itens com foto", () => {
    const albuns = arranjarAbas(DADOS, {}, NOS_ALBUNS, CAMINHO);
    expect(estados(albuns.faixa?.opcoes)).toEqual({
      Álbuns: "so-aberta",
      Preparação: "solta",
      Geral: "solta",
    });
    expect(albuns.linha?.nome).toBe("Álbuns");
    expect(estados(albuns.linha?.itens)).toEqual({ Sorrisos: "solta", Paisagens: "solta" });

    const preparacao = arranjarAbas(DADOS, {}, NA_PREPARACAO, CAMINHO);
    expect(estados(preparacao.faixa?.opcoes)).toMatchObject({ Preparação: "so-aberta" });
    expect(preparacao.linha?.nome).toBe("Preparação");
    expect(nomes(preparacao.linha?.itens)).toEqual(["Montagem dos kits", "Ensaio do coral"]);
  });

  test("dado um endereço com álbum, evento ou Geral, então Extras e a opção certa já vêm abertas, filtrando", () => {
    const album = arranjarAbas(DADOS, { album: 8 }, FECHADO, CAMINHO);
    expect(estados(album.abas)).toEqual({
      Sexta: "solta",
      Sábado: "solta",
      Domingo: "solta",
      Extras: "filtra",
    });
    expect(album.faixa).toMatchObject({ nome: "Extras", estado: "filtra" });
    expect(estados(album.faixa?.opcoes)).toEqual({
      Álbuns: "filtra",
      Preparação: "solta",
      Geral: "solta",
    });
    expect(estados(album.linha?.itens)).toEqual({ Sorrisos: "solta", Paisagens: "filtra" });

    const evento = arranjarAbas(DADOS, { evento: 6 }, FECHADO, CAMINHO);
    expect(estados(evento.abas)).toMatchObject({ Extras: "filtra" });
    expect(estados(evento.faixa?.opcoes)).toMatchObject({ Preparação: "filtra" });
    expect(estados(evento.linha?.itens)).toEqual({
      "Montagem dos kits": "solta",
      "Ensaio do coral": "filtra",
    });

    const geral = arranjarAbas(DADOS, { momento: "geral" }, FECHADO, CAMINHO);
    expect(estados(geral.abas)).toMatchObject({ Extras: "filtra" });
    expect(estados(geral.faixa?.opcoes)).toEqual({
      Álbuns: "solta",
      Preparação: "solta",
      Geral: "filtra",
    });
    expect(geral.linha).toBeNull();
  });

  test("dado um retiro sem álbum, sem evento e sem foto em Geral, então a aba Extras não existe; com só um deles, a faixa tem só esse", () => {
    const nada = { ...DADOS, albuns: [], eventos: [], geral: false };
    expect(nomes(arranjarAbas(nada, {}, FECHADO, CAMINHO).abas)).toEqual([
      "Sexta",
      "Sábado",
      "Domingo",
    ]);
    const opcoes = (so: Partial<DadosDasAbas>) =>
      nomes(arranjarAbas({ ...nada, ...so }, {}, SO_EXTRAS, CAMINHO).faixa?.opcoes);
    // um álbum ou um evento só já basta
    expect(opcoes({ albuns: DADOS.albuns.slice(0, 1) })).toEqual(["Álbuns"]);
    expect(opcoes({ eventos: DADOS.eventos.slice(0, 1) })).toEqual(["Preparação"]);
    expect(opcoes({ geral: true })).toEqual(["Geral"]);
  });

  test("dado um álbum ou um evento sem foto, então Extras e a opção dele estão ligadas, e o nome dele não está na linha", () => {
    const vazio = { ...DADOS, vazio: { chave: "album" as const, id: 9 } };
    const album = arranjarAbas(vazio, { album: 9 }, FECHADO, CAMINHO);
    expect(estados(album.abas)).toMatchObject({ Extras: "filtra" });
    expect(estados(album.faixa?.opcoes)).toMatchObject({ Álbuns: "filtra" });
    expect(estados(album.linha?.itens)).toEqual({ Sorrisos: "solta", Paisagens: "solta" });

    // mesmo que nenhum outro evento tenha foto
    const semEventos = {
      ...DADOS,
      eventos: [],
      vazio: { chave: "evento" as const, id: 9 },
    };
    const evento = arranjarAbas(semEventos, { evento: 9 }, FECHADO, CAMINHO);
    expect(estados(evento.faixa?.opcoes)).toEqual({
      Álbuns: "solta",
      Preparação: "filtra",
      Geral: "solta",
    });
    expect(evento.linha).toBeNull();
  });

  // a opção dele só existia por causa do endereço
  test("dado o único álbum do retiro, sem foto, quando tiro o filtro pela opção dele, então a aba Extras some, e não sobra uma faixa vazia", () => {
    const soEle = {
      ...DADOS,
      albuns: [],
      eventos: [],
      geral: false,
      vazio: { chave: "album" as const, id: 9 },
    };
    const antes = arranjarAbas(soEle, { album: 9 }, FECHADO, CAMINHO);
    expect(estados(antes.faixa?.opcoes)).toEqual({ Álbuns: "filtra" });

    const { toque } = antes.faixa!.opcoes[0];
    expect(toque.url).toBe(CAMINHO);
    const { abas, faixa, fio, linha } = arranjarAbas(soEle, {}, toque.aberto, CAMINHO);
    expect(estados(abas)).toEqual({ Sexta: "solta", Sábado: "solta", Domingo: "solta" });
    expect({ faixa, fio, linha }).toEqual({ faixa: null, fio: false, linha: null });
  });

  test("dado um álbum ou um evento que não existe mais no retiro, então nenhuma aba está ligada, e não há faixa nem linha", () => {
    for (const filtros of [{ album: 404 }, { evento: 404 }]) {
      const { abas, faixa, fio, linha } = arranjarAbas(DADOS, filtros, FECHADO, CAMINHO);
      expect(abas.map((a) => a.estado)).toEqual(["solta", "solta", "solta", "solta"]);
      expect(faixa).toBeNull();
      expect(fio).toBe(false);
      expect(linha).toBeNull();
    }
    // o que ficou sem foto é o álbum 9: um evento com o mesmo número não é ele
    const vazio = { ...DADOS, vazio: { chave: "album" as const, id: 9 } };
    expect(arranjarAbas(vazio, { evento: 9 }, FECHADO, CAMINHO).faixa).toBeNull();
  });

  test("dado o Geral no endereço, num retiro sem foto em Geral, então Extras e Geral estão ligadas", () => {
    const { abas, faixa } = arranjarAbas(
      { ...DADOS, albuns: [], eventos: [], geral: false },
      { momento: "geral" },
      FECHADO,
      CAMINHO,
    );
    expect(estados(abas)).toMatchObject({ Extras: "filtra" });
    expect(estados(faixa?.opcoes)).toEqual({ Geral: "filtra" });
  });

  // o dia dele deixou de existir porque as datas do retiro mudaram
  test("dado um momento cujo dia não existe mais, então nenhuma aba está ligada e a linha tem só ele", () => {
    const comSolto = {
      ...DADOS,
      momentos: [...MOMENTOS, momento(99, "Momento solto", "2099-10-10", "2099-10-10 10:00:00")],
    };
    const { abas, faixa, fio, linha } = arranjarAbas(
      comSolto,
      { momento: 99 },
      FECHADO,
      CAMINHO,
    );
    expect(abas.map((a) => a.estado)).toEqual(["solta", "solta", "solta", "solta"]);
    expect(faixa).toBeNull();
    expect(fio).toBe(false);
    expect(estados(linha?.itens)).toEqual({ "Momento solto": "filtra" });

    // com Extras aberta, a faixa é a dela, e o nome dele volta quando ela fecha
    const comExtras = arranjarAbas(comSolto, { momento: 99 }, SO_EXTRAS, CAMINHO);
    expect(estados(comExtras.abas)).toMatchObject({ Extras: "so-aberta" });
    expect(comExtras.faixa?.nome).toBe("Extras");
    expect(comExtras.linha).toBeNull();
  });

  test("dado um retiro com pré-retiro, então a primeira aba é Pré-retiro, e a última, Extras", () => {
    const comPre = {
      ...DADOS,
      dias: diasDoRetiro({
        data_pre: "2099-09-19",
        data_dia1: "2099-09-25",
        data_dia2: "2099-09-26",
        data_dia3: "2099-09-27",
      }),
    };
    expect(nomes(arranjarAbas(comPre, {}, FECHADO, CAMINHO).abas)).toEqual([
      "Pré-retiro",
      "Sexta",
      "Sábado",
      "Domingo",
      "Extras",
    ]);
  });

  test("dados dois momentos com o mesmo nome no mesmo dia, então aparecem os dois, cada um com a sua identidade, e só o ligado filtra", () => {
    const repetido = {
      ...DADOS,
      momentos: [...MOMENTOS, momento(36, "Fogueira", "2099-09-26", "2099-09-26 23:00:00")],
    };
    const { linha } = arranjarAbas(
      repetido,
      { dia: "dia-2", turno: "noite", momento: 36 },
      FECHADO,
      CAMINHO,
    );
    expect(linha?.itens.map((i) => [i.nome, i.estado])).toEqual([
      ["Fogueira", "solta"],
      ["Fogueira", "filtra"],
      ["Chá da madrugada", "solta"],
    ]);
    expect(new Set(linha?.itens.map((i) => i.id)).size).toBe(3);
  });

  test("dado um álbum com cor e outro sem, então cada item leva a sua, para o coração; os outros itens não têm coração", () => {
    const albuns = arranjarAbas(DADOS, {}, NOS_ALBUNS, CAMINHO).linha?.itens;
    expect(albuns?.map((i) => i.coracao)).toEqual([{ cor: "#F2C21F" }, { cor: null }]);
    const momentos = arranjarAbas(DADOS, { dia: "dia-1" }, FECHADO, CAMINHO).linha?.itens;
    expect(momentos?.map((i) => i.coracao)).toEqual([undefined, undefined]);
  });

  // Extras, Álbuns e Preparação são sempre botões, filtrando ou não: um controle
  // que troca de botão para link no toque perde o foco do teclado. O resto é link.
  test("dado qualquer estado, então só Extras, Álbuns e Preparação são botões, e cada um diz se está aberto", () => {
    const botoes = (filtros: FiltrosGrade, aberto: Aberto) => {
      const { abas, faixa, linha } = arranjarAbas(DADOS, filtros, aberto, CAMINHO);
      return Object.fromEntries(
        [...abas, ...(faixa?.opcoes ?? []), ...(linha?.itens ?? [])]
          .filter((i) => i.expandido !== null)
          .map((i) => [i.nome, i.expandido]),
      );
    };
    expect(botoes({ dia: "dia-2", turno: "noite", momento: 34 }, FECHADO)).toEqual({
      Extras: false,
    });
    expect(botoes({ dia: "dia-2" }, SO_EXTRAS)).toEqual({
      Extras: true,
      Álbuns: false,
      Preparação: false,
    });
    expect(botoes({}, NA_PREPARACAO)).toEqual({
      Extras: true,
      Álbuns: false,
      Preparação: true,
    });
    expect(botoes({ album: 7 }, FECHADO)).toEqual({
      Extras: true,
      Álbuns: true,
      Preparação: false,
    });
    expect(botoes({ momento: "geral" }, FECHADO)).toEqual({
      Extras: true,
      Álbuns: false,
      Preparação: false,
    });
  });

  test("dado um retiro sem foto nenhuma, com ou sem filtro no endereço, então não há abas", () => {
    const vazio: DadosDasAbas = {
      dias: DIAS,
      momentos: [],
      albuns: [],
      eventos: [],
      geral: false,
      vazio: null,
    };
    expect(retiroVazio(vazio)).toBe(true);
    const semAbas = { abas: [], faixa: null, fio: false, linha: null };
    expect(arranjarAbas(vazio, {}, FECHADO, CAMINHO)).toEqual(semAbas);
    expect(arranjarAbas(vazio, { dia: "dia-2" }, FECHADO, CAMINHO)).toEqual(semAbas);
    expect(arranjarAbas(vazio, { momento: "geral" }, FECHADO, CAMINHO)).toEqual(semAbas);
    const comAlbum = { ...vazio, vazio: { chave: "album" as const, id: 9 } };
    expect(arranjarAbas(comAlbum, { album: 9 }, FECHADO, CAMINHO)).toEqual(semAbas);

    // basta uma coisa com foto para o retiro não estar vazio
    expect(retiroVazio({ ...vazio, momentos: MOMENTOS })).toBe(false);
    expect(retiroVazio({ ...vazio, albuns: DADOS.albuns })).toBe(false);
    expect(retiroVazio({ ...vazio, eventos: DADOS.eventos })).toBe(false);
    expect(retiroVazio({ ...vazio, geral: true })).toBe(false);
  });
});

// Um teste por linha da tabela "O que cada toque faz" (decisão do Pedro em
// 24/12/2026). A regra por trás: o X desliga aquele nível e o que está dentro dele.
describe("arranjarAbas: o que cada toque faz", () => {
  const tocar = (nome: string, filtros: FiltrosGrade, aberto = FECHADO, dados = DADOS) => {
    const { abas, faixa, linha } = arranjarAbas(dados, filtros, aberto, CAMINHO);
    const item = [...abas, ...(faixa?.opcoes ?? []), ...(linha?.itens ?? [])].find(
      (i) => i.nome === nome,
    );
    if (!item) throw new Error(`"${nome}" não está na tela`);
    return item.toque;
  };
  const TUDO_DO_SABADO: FiltrosGrade = { dia: "dia-2", turno: "noite", momento: 34 };

  test("dia solto: liga o dia, tira o resto e fecha Extras", () => {
    const domingo = { url: `${CAMINHO}?dia=dia-3`, aberto: FECHADO };
    expect(tocar("Domingo", {})).toEqual(domingo);
    expect(tocar("Domingo", TUDO_DO_SABADO)).toEqual(domingo);
    expect(tocar("Domingo", { dia: "dia-2" }, NOS_ALBUNS)).toEqual(domingo);
    expect(tocar("Domingo", { album: 7 }, NOS_ALBUNS)).toEqual(domingo);
    expect(tocar("Domingo", { momento: "geral" })).toEqual(domingo);
  });

  test("dia ligado: tira tudo e fecha Extras", () => {
    const limpo = { url: CAMINHO, aberto: FECHADO };
    expect(tocar("Sábado", TUDO_DO_SABADO)).toEqual(limpo);
    expect(tocar("Sábado", { dia: "dia-2" }, NOS_ALBUNS)).toEqual(limpo);
  });

  test("turno solto, com um momento desse turno ligado: liga o turno, e o momento fica", () => {
    expect(tocar("Noite", { dia: "dia-2", momento: 34 })).toEqual({
      url: `${CAMINHO}?dia=dia-2&turno=noite&momento=34`,
      aberto: FECHADO,
    });
  });

  test("turno solto, com um momento de outro turno ligado: liga o turno, e o momento sai", () => {
    expect(tocar("Manhã", TUDO_DO_SABADO)).toEqual({
      url: `${CAMINHO}?dia=dia-2&turno=manha`,
      aberto: FECHADO,
    });
  });

  test("turno ligado: tira o turno e o momento, e o dia fica", () => {
    expect(tocar("Noite", TUDO_DO_SABADO)).toEqual({
      url: `${CAMINHO}?dia=dia-2`,
      aberto: FECHADO,
    });
  });

  test("momento solto liga só ele, e momento ligado tira só ele", () => {
    expect(tocar("Chá da madrugada", TUDO_DO_SABADO)).toEqual({
      url: `${CAMINHO}?dia=dia-2&turno=noite&momento=35`,
      aberto: FECHADO,
    });
    expect(tocar("Fogueira", TUDO_DO_SABADO)).toEqual({
      url: `${CAMINHO}?dia=dia-2&turno=noite`,
      aberto: FECHADO,
    });
    const solto = momento(99, "Momento solto", "2099-10-10", "2099-10-10 10:00:00");
    const comSolto = { ...DADOS, momentos: [...MOMENTOS, solto] };
    expect(tocar("Momento solto", { momento: 99 }, FECHADO, comSolto)).toEqual({
      url: CAMINHO,
      aberto: FECHADO,
    });
  });

  test("Extras solta: só abre, e o endereço não muda, com e sem dia ligado", () => {
    const soAbre = { url: null, aberto: SO_EXTRAS };
    expect(tocar("Extras", {})).toEqual(soAbre);
    expect(tocar("Extras", TUDO_DO_SABADO)).toEqual(soAbre);
  });

  test("Extras só aberta: fecha, e a faixa do dia volta", () => {
    const fecha = { url: null, aberto: FECHADO };
    expect(tocar("Extras", { dia: "dia-2" }, SO_EXTRAS)).toEqual(fecha);
    expect(tocar("Extras", { dia: "dia-2" }, NOS_ALBUNS)).toEqual(fecha);
    expect(arranjarAbas(DADOS, { dia: "dia-2" }, fecha.aberto, CAMINHO).faixa?.nome).toBe(
      "Turnos",
    );
  });

  test("Extras filtrando: tira tudo e fecha", () => {
    const limpo = { url: CAMINHO, aberto: FECHADO };
    expect(tocar("Extras", { album: 7 }, NOS_ALBUNS)).toEqual(limpo);
    expect(tocar("Extras", { evento: 5 })).toEqual(limpo);
    expect(tocar("Extras", { momento: "geral" }, SO_EXTRAS)).toEqual(limpo);
  });

  test("Álbuns ou Preparação, com nada escolhido em Extras: abre, no segundo toque fecha, e o endereço não muda", () => {
    expect(tocar("Álbuns", { dia: "dia-2" }, SO_EXTRAS)).toEqual({
      url: null,
      aberto: NOS_ALBUNS,
    });
    expect(tocar("Álbuns", { dia: "dia-2" }, NOS_ALBUNS)).toEqual({
      url: null,
      aberto: SO_EXTRAS,
    });
    expect(tocar("Preparação", {}, NOS_ALBUNS)).toEqual({ url: null, aberto: NA_PREPARACAO });
    expect(tocar("Preparação", {}, NA_PREPARACAO)).toEqual({ url: null, aberto: SO_EXTRAS });
  });

  test("Álbuns ou Preparação, com algo escolhido em outra opção: abre as opções e tira o que estava escolhido", () => {
    expect(tocar("Álbuns", { evento: 5 }, NA_PREPARACAO)).toEqual({
      url: CAMINHO,
      aberto: NOS_ALBUNS,
    });
    expect(tocar("Preparação", { album: 7 })).toEqual({ url: CAMINHO, aberto: NA_PREPARACAO });
    expect(tocar("Álbuns", { momento: "geral" })).toEqual({ url: CAMINHO, aberto: NOS_ALBUNS });
  });

  test("Álbuns ou Preparação filtrando: tira o filtro e volta a Extras só aberta", () => {
    expect(tocar("Álbuns", { album: 7 }, NOS_ALBUNS)).toEqual({
      url: CAMINHO,
      aberto: SO_EXTRAS,
    });
    expect(tocar("Preparação", { evento: 5 })).toEqual({ url: CAMINHO, aberto: SO_EXTRAS });
  });

  test("Geral solta: já filtra o retiro inteiro, e o dia sai", () => {
    const geral = { url: `${CAMINHO}?momento=geral`, aberto: SO_EXTRAS };
    expect(tocar("Geral", TUDO_DO_SABADO, SO_EXTRAS)).toEqual(geral);
    expect(tocar("Geral", { album: 7 }, NOS_ALBUNS)).toEqual(geral);
  });

  test("Geral ligada: tira o filtro e volta a Extras só aberta", () => {
    expect(tocar("Geral", { momento: "geral" })).toEqual({ url: CAMINHO, aberto: SO_EXTRAS });
  });

  test("álbum ou evento solto: filtra por ele, e o dia sai", () => {
    expect(tocar("Sorrisos", TUDO_DO_SABADO, NOS_ALBUNS)).toEqual({
      url: `${CAMINHO}?album=7`,
      aberto: NOS_ALBUNS,
    });
    expect(tocar("Paisagens", { album: 7 })).toEqual({
      url: `${CAMINHO}?album=8`,
      aberto: NOS_ALBUNS,
    });
    expect(tocar("Ensaio do coral", { dia: "dia-2" }, NA_PREPARACAO)).toEqual({
      url: `${CAMINHO}?evento=6`,
      aberto: NA_PREPARACAO,
    });
  });

  test("álbum ou evento ligado: tira o filtro, e o grupo continua aberto", () => {
    expect(tocar("Sorrisos", { album: 7 })).toEqual({ url: CAMINHO, aberto: NOS_ALBUNS });
    expect(tocar("Ensaio do coral", { evento: 6 })).toEqual({
      url: CAMINHO,
      aberto: NA_PREPARACAO,
    });
  });

  test('"Ver todas as fotos": tira os filtros e fecha Extras', () => {
    expect(verTodas(CAMINHO)).toEqual({ url: CAMINHO, aberto: FECHADO });
  });

  // O que fica aberto é guardado pelo endereço do toque, e procurado pelo endereço que
  // a página monta ao ler esse: se os dois diferissem, Extras fecharia sozinha.
  test("dado qualquer toque, a partir de qualquer estado, então o endereço dele é o que a página monta ao abrir", () => {
    const lidos = (url: string) =>
      analisarFiltros(
        Object.fromEntries(new URL(url, "https://exemplo.test").searchParams),
        DIAS,
        MOMENTOS,
      );
    const visitados = new Set<string>();
    const aVisitar: { url: string; aberto: Aberto }[] = [{ url: CAMINHO, aberto: FECHADO }];
    for (let estado = aVisitar.pop(); estado; estado = aVisitar.pop()) {
      const chave = JSON.stringify(estado);
      if (visitados.has(chave)) continue;
      visitados.add(chave);
      const { url, aberto } = estado;
      const filtros = lidos(url);
      expect(urlDaGrade(CAMINHO, filtros, {}, {})).toBe(url);
      const { abas, faixa, linha } = arranjarAbas(DADOS, filtros, aberto, CAMINHO);
      for (const { toque } of [...abas, ...(faixa?.opcoes ?? []), ...(linha?.itens ?? [])])
        aVisitar.push({ url: toque.url ?? url, aberto: toque.aberto });
    }
    // sem isto, um passeio que não saísse do lugar passaria
    expect(visitados.size).toBeGreaterThan(40);
  });
});

describe("rolagemAteOMeio (a linha que rola de lado)", () => {
  // uma linha de 390px na tela, com 1000px de conteúdo
  const linha = { largura: 390, conteudo: 1000 };

  test("dado o escolhido no meio, então ele vai para o centro da linha", () => {
    // o item vai de 500 a 600: o meio dele, 550, cai no meio da tela, 195
    expect(rolagemAteOMeio({ inicio: 500, largura: 100 }, linha)).toBe(355);
  });

  test("dado o primeiro ou o último, então a linha para no começo ou no fim", () => {
    expect(rolagemAteOMeio({ inicio: 12, largura: 100 }, linha)).toBe(0);
    expect(rolagemAteOMeio({ inicio: 900, largura: 100 }, linha)).toBe(610);
  });

  test("dada uma linha que cabe inteira, então ela não rola", () => {
    expect(rolagemAteOMeio({ inicio: 200, largura: 100 }, { largura: 390, conteudo: 390 })).toBe(
      0,
    );
  });
});
