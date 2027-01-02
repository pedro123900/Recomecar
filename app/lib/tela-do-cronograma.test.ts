import { describe, expect, test } from "vitest";
import {
  assinaturaDaExclusao,
  assinaturaDaOrdem,
  ERRO_CONFIRMACAO_VELHA,
  ERRO_ORDEM_VELHA,
  type FotosAMao,
  type MomentoGravado,
  type Ordem,
  ordenarDoDia,
  planejarEdicao,
  planejarExclusao,
  planejarOrdem,
  registrarDesfazer,
} from "./corrente";
import type { Campos, Quem } from "./dia-do-cronograma";
import { exclusaoNoDia, insercaoNoDia, textosDoChoque } from "./plano-do-dia";
import {
  DIA_DOMINGO,
  DIA_SABADO,
  DIAS,
  DOMINGO,
  momento,
  pebolim,
  retiro,
  SABADO,
} from "./retiro-de-teste";
import { SEM_RESPOSTA } from "./resposta-do-site";
import {
  acontecer,
  aJanela,
  type Cena,
  type Evento,
  FECHADA,
  momentosNaTela,
  oPe,
  type Passo,
  type Resposta,
  setasLigadas,
  temLugarNaOrdem,
  type Tela,
} from "./tela-do-cronograma";

const cena = (outra: Partial<Cena> = {}): Cena => ({
  dias: DIAS,
  dia: DIA_SABADO,
  momentos: retiro(),
  aMao: {},
  cel: false,
  ...outra,
});

// A tela passa pelos gestos, um atrás do outro. Volta o último passo.
const depoisDe = (eventos: Evento[], onde: Cena = cena()): Passo =>
  eventos.reduce<Passo>((passo, evento) => acontecer(passo.tela, evento, onde), {
    tela: FECHADA,
  });

// O pé numa lista curta: a frase, se houver, e os botões, com o desligado entre parênteses.
const pe = (eventos: Evento[], onde: Cena = cena()): string[] => {
  const { recado, desfazer, botoes } = oPe(depoisDe(eventos, onde).tela, onde);
  const nomes = (desfazer === null ? botoes : [desfazer, ...botoes]).map((b) =>
    b.ligado ? b.rotulo : `(${b.rotulo})`,
  );
  return recado === null ? nomes : [recado.texto, ...nomes];
};

const ORIGAMI = 26;
const clicou = (id: number): Evento => ({ tipo: "clicou", destino: { tipo: "momento", id } });
const digitou = (campo: keyof Campos, valor: string): Evento => ({
  tipo: "digitou",
  campo,
  valor,
});
const SAIU: Evento = { tipo: "saiu" };
const SALVOU: Evento = { tipo: "salvou" };
const CONFIRMOU: Evento = { tipo: "confirmou" };
const escolheu = (valor: string): Evento => ({ tipo: "escolheu", valor });
const VOLTOU: Evento = { tipo: "voltou" };
const FECHOU_JANELA: Evento = { tipo: "fechou-janela" };
const EXCLUIR: Evento = { tipo: "pediu-exclusao" };
const DESFEZ: Evento = { tipo: "desfez" };
const NOVO: Evento = { tipo: "clicou", destino: { tipo: "novo" } };
// o das 16:05 às 16:30, entre Cabo de guerra e Pintura em tecido
const VAGO: Evento = { tipo: "clicou", destino: { tipo: "vago", antes: 32, depois: 33 } };
const HORTA = 29;
const PEBOLIM = 60;
const SEGURANDO = [clicou(ORIGAMI), digitou("fim", "11:35"), clicou(HORTA)];

// O sábado depois de Origami terminar 11:35: quem vem depois anda 10 min.
const origamiAte1135 = (): MomentoGravado[] => {
  const plano = planejarEdicao(retiro(), {
    id: ORIGAMI,
    horaInicio: "11:05",
    horaFim: "11:35",
  });
  if (!plano.ok) throw new Error(plano.erro);
  const horas = [{ id: ORIGAMI, inicio: plano.inicio, fim: plano.fim }, ...plano.mudancas];
  return retiro().map((m) => {
    const { inicio, fim } = horas.find((x) => x.id === m.id) ?? m;
    return { ...m, inicio, fim };
  });
};
const respondeu = (resposta: Resposta): Evento => ({ tipo: "respondeu", resposta });
const gravou = (
  aviso: string | null,
  momentos: MomentoGravado[] = retiro(),
  adicionado: number | null = null,
): Evento =>
  respondeu({
    tipo: "gravou",
    aviso,
    desfazer: aviso === null ? null : "o retrato",
    adicionado,
    momentos,
    aMao: {},
  });
const ANDARAM = gravou("17 momentos andaram 10 min.", origamiAte1135());

describe("abrir e fechar", () => {
  test("dado nada aberto, quando a pessoa clica em Origami, então os campos trazem Origami", () => {
    const { tela } = depoisDe([clicou(ORIGAMI)]);
    expect(tela.aberto?.quem).toBe(ORIGAMI);
    expect(tela.aberto?.campos).toEqual({
      nome: "Origami",
      inicio: "11:05",
      fim: "11:25",
      musica: "",
      recebe: "1",
    });
  });

  test("o pé tem Novo momento e, com um momento aberto e sem mudança, Fechar e Salvar desligado", () => {
    expect(pe([])).toEqual(["Novo momento"]);
    expect(pe([clicou(ORIGAMI)])).toEqual(["Fechar", "(Salvar)"]);
  });

  test("clicar no que já está aberto fecha, e o botão Fechar também", () => {
    expect(depoisDe([clicou(ORIGAMI), clicou(ORIGAMI)]).tela.aberto).toBeNull();
    expect(depoisDe([clicou(ORIGAMI), SAIU]).tela.aberto).toBeNull();
  });
});

describe("mudança sem salvar", () => {
  test("dado Origami com o fim mudado, então o pé traz o efeito, Cancelar e Salvar", () => {
    expect(pe([clicou(ORIGAMI), digitou("fim", "11:35")])).toEqual([
      "Caça ao tesouro vai para 11:35, e os 16 momentos seguintes andam 10 min.",
      "Cancelar",
      "Salvar",
    ]);
  });

  test("dado um campo devolvido ao valor de antes, então não há mudança", () => {
    const voltou = [clicou(ORIGAMI), digitou("fim", "11:35"), digitou("fim", "11:25")];
    expect(pe(voltou)).toEqual(["Fechar", "(Salvar)"]);
  });

  test("dado Origami mudado, quando a pessoa clica em Horta, então nada troca, e o pé pergunta", () => {
    const { tela } = depoisDe(SEGURANDO);
    expect(tela.aberto?.quem).toBe(ORIGAMI);
    expect(tela.aberto?.campos.fim).toBe("11:35");
    expect(pe(SEGURANDO)).toEqual([
      "Origami tem mudança sem salvar.",
      "Descartar",
      "Salvar",
    ]);
  });

  test("Descartar abre o que a pessoa tinha clicado, e o último clique é o que vale", () => {
    const { tela } = depoisDe([...SEGURANDO, SAIU]);
    expect(tela.aberto?.quem).toBe(HORTA);
    expect(tela.aberto?.campos.inicio).toBe("13:40");
    expect(depoisDe([...SEGURANDO, clicou(31), SAIU]).tela.aberto?.quem).toBe(31);
  });

  test("clicar de novo no que tem mudança também segura, e Descartar fecha", () => {
    const deNovo = [clicou(ORIGAMI), digitou("fim", "11:35"), clicou(ORIGAMI)];
    expect(pe(deNovo)).toEqual(["Origami tem mudança sem salvar.", "Descartar", "Salvar"]);
    expect(depoisDe([...deNovo, SAIU]).tela.aberto).toBeNull();
    expect(pe([...deNovo, SAIU])).toEqual(["Novo momento"]);
  });

  test("voltar a digitar tira a pergunta, e a frase traz o nome que está no banco", () => {
    expect(pe([...SEGURANDO, digitou("fim", "11:30")])).toEqual([
      "Caça ao tesouro vai para 11:30, e os 16 momentos seguintes andam 5 min.",
      "Cancelar",
      "Salvar",
    ]);
    const outroNome = [clicou(ORIGAMI), digitou("nome", "Dobradura"), clicou(HORTA)];
    expect(pe(outroNome)[0]).toBe("Origami tem mudança sem salvar.");
  });

  test("a quebra de linha colada no nome vira espaço", () => {
    const colando = (texto: string) =>
      depoisDe([clicou(ORIGAMI), digitou("nome", texto)]).tela.aberto?.campos.nome;
    expect(colando("Horta\r\ngrande")).toBe("Horta grande");
    expect(colando("Horta\ngrande\n")).toBe("Horta grande ");
  });
});

describe("o momento novo", () => {
  test("abre vazio, e Adicionar só liga com nome, início e fim", () => {
    expect(depoisDe([NOVO]).tela.aberto).toMatchObject({
      quem: "novo",
      campos: { nome: "", inicio: "", fim: "", musica: "" },
    });
    expect(pe([NOVO])).toEqual(["Fechar", "(Adicionar)"]);
    const digitando = [NOVO, digitou("nome", "Ciranda"), digitou("inicio", "16:10")];
    expect(pe(digitando)).toEqual(["Cancelar", "(Adicionar)"]);
    expect(pe([...digitando, digitou("fim", "16:25")])).toEqual(["Cancelar", "Adicionar"]);
    const soEspaco = [NOVO, digitou("nome", " "), digitou("inicio", "16:10")];
    expect(pe([...soEspaco, digitou("fim", "16:25")])).toEqual(["Cancelar", "(Adicionar)"]);
  });

  test("dado um horário vago aberto sem nada digitado, então não é mudança: Horta abre", () => {
    expect(depoisDe([VAGO]).tela.aberto?.campos).toMatchObject({
      nome: "",
      inicio: "16:05",
      fim: "16:30",
    });
    expect(pe([VAGO])).toEqual(["Fechar", "(Adicionar)"]);
    expect(depoisDe([VAGO, clicou(HORTA)]).tela.aberto?.quem).toBe(HORTA);
  });

  test("com uma letra no nome, a tela segura, e Descartar abre Horta", () => {
    const segurando = [VAGO, digitou("nome", "C"), clicou(HORTA)];
    expect(pe(segurando)).toEqual([
      "O momento novo tem mudança sem salvar.",
      "Descartar",
      "Adicionar",
    ]);
    expect(depoisDe([...segurando, SAIU]).tela.aberto?.quem).toBe(HORTA);
  });

  test("o horário vago é achado pelos vizinhos, também com o momento novo no meio", () => {
    const noMeio = [
      NOVO,
      digitou("nome", "Ciranda"),
      digitou("inicio", "16:10"),
      digitou("fim", "16:25"),
    ];
    const aoDescartar = (antes: Quem, depois: Quem) => {
      const vago: Evento = { tipo: "clicou", destino: { tipo: "vago", antes, depois } };
      return depoisDe([...noMeio, vago, SAIU]).tela.aberto?.campos;
    };
    const inteiro = { nome: "", inicio: "16:05", fim: "16:30", musica: "", recebe: "1" };
    expect(aoDescartar(32, "novo")).toEqual(inteiro);
    expect(aoDescartar("novo", 33)).toEqual(inteiro);
  });

  test("dado um horário vago que não existe mais, então abre Novo momento vazio", () => {
    const semVago = retiro().map((m) =>
      m.id === 33 ? { ...m, inicio: `${SABADO} 16:05:00` } : m,
    );
    expect(depoisDe([VAGO], cena({ momentos: semVago })).tela.aberto).toMatchObject({
      quem: "novo",
      campos: { inicio: "", fim: "" },
    });
  });
});

describe("trocar de dia", () => {
  const dia = (data: string): Evento => ({ tipo: "clicou", destino: { tipo: "dia", data } });

  test("sem mudança, troca e fecha o que estava aberto", () => {
    const passo = depoisDe([clicou(ORIGAMI), dia(DOMINGO)]);
    expect(passo.irPara).toBe(DOMINGO);
    expect(passo.tela.aberto).toBeNull();
  });

  test("com mudança, segura, e só Descartar troca", () => {
    const segurando = [clicou(ORIGAMI), digitou("fim", "11:35"), dia(DOMINGO)];
    expect(depoisDe(segurando).irPara).toBeUndefined();
    expect(pe(segurando)[0]).toBe("Origami tem mudança sem salvar.");
    const passo = depoisDe([...segurando, SAIU]);
    expect(passo.irPara).toBe(DOMINGO);
    expect(passo.tela.aberto).toBeNull();
  });

  test("clicar no dia que já está aberto não faz nada", () => {
    const passo = depoisDe([clicou(ORIGAMI), dia(SABADO)]);
    expect(passo.irPara).toBeUndefined();
    expect(passo.tela.aberto?.quem).toBe(ORIGAMI);
    // nem à espera do site: guardado, ele fecharia Horta depois de gravar
    const salvando = [...SEGURANDO, SALVOU, dia(SABADO), ANDARAM];
    expect(depoisDe(salvando).tela.aberto?.quem).toBe(HORTA);
  });

  test("à espera do Desfazer, com nada aberto, a troca é na hora", () => {
    const desfazendo = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, ANDARAM, DESFEZ];
    const passo = depoisDe([...desfazendo, dia(DOMINGO)]);
    expect(passo.irPara).toBe(DOMINGO);
    const domingo = cena({ dia: DIA_DOMINGO });
    // o pedido continua no ar, e a resposta chega ao pé do dia novo
    expect(oPe(passo.tela, domingo).botoes.map((b) => b.ligado)).toEqual([false]);
    const { tela } = acontecer(passo.tela, gravou("17 momentos voltaram 10 min."), domingo);
    expect(oPe(tela, domingo).recado?.texto).toBe("17 momentos voltaram 10 min.");
    expect(tela.espera).toBeNull();
  });

  test("dado Horta clicada à espera do Desfazer, quando a pessoa troca de dia, então Horta não abre no dia novo", () => {
    const desfazendo = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, ANDARAM, DESFEZ];
    const { tela } = depoisDe([...desfazendo, clicou(HORTA), dia(DOMINGO)]);
    const domingo = cena({ dia: DIA_DOMINGO });
    const depois = acontecer(tela, gravou("17 momentos voltaram 10 min."), domingo).tela;
    expect(depois.aberto).toBeNull();
    expect(oPe(depois, domingo).recado?.texto).toBe("17 momentos voltaram 10 min.");
  });
});

describe("os botões de 5 minutos", () => {
  const andou = (minutos: 5 | -5): Evento => ({ tipo: "andou", campo: "fim", minutos });
  const fimDepois = (valor: string, minutos: 5 | -5) =>
    depoisDe([clicou(ORIGAMI), digitou("fim", valor), andou(minutos)]).tela.aberto?.campos.fim;

  test("andam 5 minutos, passam da meia-noite e, com a hora vazia, não fazem nada", () => {
    expect(fimDepois("11:25", 5)).toBe("11:30");
    expect(fimDepois("11:25", -5)).toBe("11:20");
    expect(fimDepois("23:58", 5)).toBe("00:03");
    expect(fimDepois("00:02", -5)).toBe("23:57");
    expect(fimDepois("", 5)).toBe("");
  });

  test("com a hora vazia, a pergunta do pé também fica", () => {
    const segurando = [clicou(ORIGAMI), digitou("fim", ""), clicou(HORTA), andou(5)];
    expect(pe(segurando)[0]).toBe("Origami tem mudança sem salvar.");
  });
});

const CIRANDA = [
  NOVO,
  digitou("nome", "Ciranda"),
  digitou("inicio", "16:10"),
  digitou("fim", "16:25"),
];

describe("salvar", () => {
  test("o pedido da edição leva só o campo em que a pessoa mexeu, com o que a tela mostrava nele", () => {
    const mexendo = (...digitados: Evento[]) =>
      depoisDe([clicou(HORTA), ...digitados, SALVOU]).pedido;
    expect(mexendo(digitou("nome", "Horta grande"))).toEqual({
      intent: "editar",
      id: "29",
      era_nome: "Horta",
      nome: "Horta grande",
    });
    expect(mexendo(digitou("fim", "14:20"), digitou("musica", "Outra"))).toEqual({
      intent: "editar",
      id: "29",
      era_hora_fim: "14:10",
      hora_fim: "14:20",
      era_musica: "",
      musica: "Outra",
    });
    expect(mexendo(digitou("inicio", "13:45"))).toEqual({
      intent: "editar",
      id: "29",
      era_hora_inicio: "13:40",
      hora_inicio: "13:45",
    });
  });

  test("o do momento novo leva o dia e os quatro campos", () => {
    expect(depoisDe([...CIRANDA, SALVOU]).pedido).toEqual({
      intent: "adicionar",
      dia: SABADO,
      nome: "Ciranda",
      hora_inicio: "16:10",
      hora_fim: "16:25",
      musica: "",
    });
  });

  test("com o botão desligado, Enter não manda nada", () => {
    expect(depoisDe([clicou(HORTA), SALVOU]).pedido).toBeUndefined();
    expect(depoisDe([VAGO, SALVOU]).pedido).toBeUndefined();
    expect(depoisDe([SALVOU]).pedido).toBeUndefined();
  });

  test("à espera do site, a frase fica, os botões desligam e nada mais entra", () => {
    const salvando = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU];
    expect(pe(salvando)).toEqual([
      "Caça ao tesouro vai para 11:35, e os 16 momentos seguintes andam 10 min.",
      "(Cancelar)",
      "(Salvando)",
    ]);
    expect(pe([...CIRANDA, SALVOU])).toEqual(["(Cancelar)", "(Adicionando)"]);
    // o segundo clique do duplo clique
    expect(depoisDe([...salvando, SALVOU]).pedido).toBeUndefined();
    const { tela } = depoisDe([...salvando, digitou("fim", "11:45"), SAIU]);
    expect(tela.aberto?.campos.fim).toBe("11:35");
  });
});

describe("o site gravou", () => {
  const SALVANDO = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU];

  test("a coluna fecha, e o pé traz o aviso com o Desfazer", () => {
    const passo = depoisDe([...SALVANDO, ANDARAM]);
    expect(passo.tela.aberto).toBeNull();
    expect(oPe(passo.tela, cena()).recado?.tipo).toBe("aviso");
    expect(pe([...SALVANDO, ANDARAM])).toEqual([
      "17 momentos andaram 10 min.",
      "Desfazer",
      "Novo momento",
    ]);
    expect(pe([...SALVANDO, gravou(null)])).toEqual(["Novo momento"]);
  });

  test("dado o clique segurado, então Salvar também abre Horta, com a hora nova e o aviso", () => {
    const eventos = [...SEGURANDO, SALVOU, ANDARAM];
    expect(depoisDe(eventos).tela.aberto).toMatchObject({
      quem: HORTA,
      campos: { inicio: "13:50", fim: "14:20" },
    });
    expect(pe(eventos)).toEqual([
      "17 momentos andaram 10 min.",
      "Desfazer",
      "Fechar",
      "(Salvar)",
    ]);
  });

  test("dado um clique à espera do site, então ele fica guardado e abre quando grava", () => {
    const clicando = [...SALVANDO, clicou(31), clicou(HORTA)];
    expect(depoisDe(clicando).tela.aberto?.quem).toBe(ORIGAMI);
    expect(depoisDe([...clicando, ANDARAM]).tela.aberto?.quem).toBe(HORTA);
    // o clique da espera é mais novo que o que estava segurado
    const segurado = [...SEGURANDO, SALVOU, clicou(31), ANDARAM];
    expect(depoisDe(segurado).tela.aberto?.quem).toBe(31);
    // clicar no que está sendo salvo é pedir para fechar
    const noMesmo = [...SEGURANDO, SALVOU, clicou(ORIGAMI), ANDARAM];
    expect(depoisDe(noMesmo).tela.aberto).toBeNull();
  });

  test("o dia segurado abre depois de gravar, com o aviso no pé", () => {
    const outroDia: Evento = { tipo: "clicou", destino: { tipo: "dia", data: DOMINGO } };
    const passo = depoisDe([clicou(ORIGAMI), digitou("fim", "11:35"), outroDia, SALVOU, ANDARAM]);
    expect(passo.irPara).toBe(DOMINGO);
    expect(passo.tela.recado?.texto).toBe("17 momentos andaram 10 min.");
  });

  test("o aviso some ao abrir outro, mudar algo ou trocar de dia, e fechar não o tira", () => {
    const comAviso = [...SEGURANDO, SALVOU, ANDARAM];
    const outroDia: Evento = { tipo: "clicou", destino: { tipo: "dia", data: DOMINGO } };
    const recado = (...eventos: Evento[]) => depoisDe([...comAviso, ...eventos]).tela.recado;
    expect(recado(clicou(31))).toBeNull();
    expect(recado(digitou("nome", "Horta grande"))).toBeNull();
    expect(recado(outroDia)).toBeNull();
    expect(recado(SAIU)?.texto).toBe("17 momentos andaram 10 min.");
    expect(recado(clicou(HORTA))?.texto).toBe("17 momentos andaram 10 min.");
  });
});

describe("o site gravou um momento novo", () => {
  const ENTROU = gravou("Ciranda entrou no cronograma.", retiro(), 60);
  const vazios = { nome: "", inicio: "", fim: "", musica: "", recebe: "1" };

  test("no computador, os campos continuam abertos e vazios, para o próximo", () => {
    const eventos = [...CIRANDA, SALVOU, ENTROU];
    expect(depoisDe(eventos).tela.aberto).toEqual({
      quem: "novo",
      campos: vazios,
      eram: vazios,
    });
    expect(pe(eventos)).toEqual([
      "Ciranda entrou no cronograma.",
      "Desfazer",
      "Fechar",
      "(Adicionar)",
    ]);
  });

  test("no celular os campos fecham", () => {
    const noCelular = cena({ cel: true });
    const eventos = [...CIRANDA, SALVOU, ENTROU];
    expect(depoisDe(eventos, noCelular).tela.aberto).toBeNull();
    expect(pe(eventos, noCelular)).toEqual([
      "Ciranda entrou no cronograma.",
      "Desfazer",
      "Novo momento",
    ]);
  });

  test("com um clique segurado, abre o que a pessoa clicou", () => {
    const eventos = [...CIRANDA, clicou(HORTA), SALVOU, ENTROU];
    expect(depoisDe(eventos).tela.aberto?.quem).toBe(HORTA);
  });
});

describe("o site recusou", () => {
  const RECUSA =
    "Nada foi salvo. Origami não pode começar às 10:00: Oficina de pipas, o momento anterior, começa às 10:30.";
  const recusou = respondeu({ tipo: "recusa", erro: RECUSA, momentos: retiro(), aMao: {} });
  const mexido = [clicou(ORIGAMI), digitou("inicio", "10:00")];

  test("a recusa vai para o pé, e o que foi digitado fica nos campos", () => {
    const eventos = [...mexido, SALVOU, recusou];
    expect(depoisDe(eventos).tela.aberto?.campos.inicio).toBe("10:00");
    expect(pe(eventos)).toEqual([RECUSA, "Cancelar", "Salvar"]);
    expect(oPe(depoisDe(eventos).tela, cena()).recado?.tipo).toBe("problema");
  });

  test("dado um clique segurado ou guardado, então nada abre, e o pé volta a Cancelar", () => {
    const segurado = [...mexido, clicou(HORTA), SALVOU, recusou];
    const guardado = [...mexido, SALVOU, clicou(HORTA), recusou];
    for (const eventos of [segurado, guardado]) {
      expect(depoisDe(eventos).tela.aberto?.quem).toBe(ORIGAMI);
      expect(pe(eventos)).toEqual([RECUSA, "Cancelar", "Salvar"]);
      expect(depoisDe([...eventos, SAIU]).tela.aberto).toBeNull();
    }
  });
});

describe("o site não respondeu", () => {
  const NAO_RESPONDEU = respondeu({ tipo: "sem-resposta" });

  test("a frase vai para o pé, os campos ficam, e dá para tentar de novo", () => {
    const eventos = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, NAO_RESPONDEU];
    expect(pe(eventos)).toEqual([SEM_RESPOSTA, "Cancelar", "Salvar"]);
    expect(depoisDe(eventos).tela.aberto?.campos.fim).toBe("11:35");
    expect(depoisDe([...eventos, SALVOU]).pedido).toEqual({
      intent: "editar",
      id: "26",
      era_hora_fim: "11:25",
      hora_fim: "11:35",
    });
    const novo = [...CIRANDA, SALVOU, NAO_RESPONDEU];
    expect(pe(novo)).toEqual([SEM_RESPOSTA, "Cancelar", "Adicionar"]);
    expect(depoisDe(novo).tela.aberto?.campos.nome).toBe("Ciranda");
  });

  test("dado o clique segurado, então ele continua: Salvar de novo abre Horta", () => {
    const eventos = [...SEGURANDO, SALVOU, NAO_RESPONDEU];
    expect(pe(eventos)).toEqual([SEM_RESPOSTA, "Descartar", "Salvar"]);
    expect(depoisDe([...eventos, SALVOU, ANDARAM]).tela.aberto?.quem).toBe(HORTA);
  });
});

describe("o momento novo cai no horário de outro", () => {
  const doSite = () => {
    const novo = { dia: SABADO, nome: "Ciranda", horaInicio: "15:50", horaFim: "16:20" };
    const plano = insercaoNoDia(retiro(), DIAS.map((d) => d.data), novo);
    if (!plano.ok) throw new Error(plano.erro);
    return textosDoChoque(plano.previa!, plano.junto, retiro(), SABADO);
  };
  const CHOQUE = respondeu({
    tipo: "choque",
    choque: { textos: doSite(), previa: "a marca" },
    momentos: retiro(),
    aMao: {},
  });
  const naJanela = (eventos: Evento[]) => aJanela(depoisDe(eventos).tela.janela!);
  const NO_HORARIO = [
    NOVO,
    digitou("nome", "Ciranda"),
    digitou("inicio", "15:50"),
    digitou("fim", "16:20"),
  ];

  const PERGUNTOU = [...NO_HORARIO, SALVOU, CHOQUE];
  const NAS_FOTOS = [...PERGUNTOU, escolheu("ao-mesmo-tempo"), CONFIRMOU];

  test("a janela abre com as duas respostas, nada marcado e Confirmar desligado", () => {
    expect(naJanela(PERGUNTOU)).toEqual({
      titulo: "Ciranda (15:50 a 16:20) cai no horário de Cabo de guerra (15:45 a 16:05).",
      linhas: [],
      pergunta: {
        texto: null,
        marcada: null,
        opcoes: [
          {
            valor: "ao-mesmo-tempo",
            partes: [
              {
                nome: "Ao mesmo tempo",
                linhas: [
                  "Cabo de guerra continua de 15:45 a 16:05. Na próxima tela você escolhe qual dos dois recebe as fotos tiradas entre 15:50 e 16:05.",
                ],
              },
            ],
          },
          {
            valor: "sequencia",
            partes: [
              {
                nome: "Um depois do outro",
                linhas: [
                  "Cabo de guerra passa a terminar 15:50 e fica com 5 min.",
                  "Das 16:20 às 16:30 fica sem momento.",
                ],
              },
            ],
          },
        ],
        efeito: null,
      },
      sair: { faz: "fechou-janela", rotulo: "Cancelar" },
      confirmar: { rotulo: "Confirmar", ligado: false },
    });
    const passo = depoisDe([...PERGUNTOU, CONFIRMOU]);
    expect(passo.pedido).toBeUndefined();
    expect(passo.tela).toEqual(depoisDe(PERGUNTOU).tela);
    expect(naJanela([...PERGUNTOU, escolheu("sequencia")])).toMatchObject({
      pergunta: { marcada: "sequencia" },
      confirmar: { ligado: true },
    });
  });

  test("Cancelar volta para os campos com o que foi digitado", () => {
    const eventos = PERGUNTOU;
    const { tela } = depoisDe([...eventos, FECHOU_JANELA]);
    expect(tela.janela).toBeNull();
    expect(tela.aberto?.campos).toMatchObject({ nome: "Ciranda", inicio: "15:50" });
    expect(pe([...eventos, FECHOU_JANELA])).toEqual(["Cancelar", "Adicionar"]);
  });

  test("Um depois do outro manda os campos com a resposta e a marca, e fecha a janela", () => {
    const passo = depoisDe([...PERGUNTOU, escolheu("sequencia"), CONFIRMOU]);
    expect(passo.pedido).toEqual({
      intent: "adicionar",
      dia: SABADO,
      nome: "Ciranda",
      hora_inicio: "15:50",
      hora_fim: "16:20",
      musica: "",
      resposta: "sequencia",
      previa: "a marca",
    });
    expect(passo.tela.janela).toBeNull();
    expect(oPe(passo.tela, cena()).botoes.map((b) => b.rotulo)).toEqual([
      "Cancelar",
      "Adicionando",
    ]);
  });

  test("Ao mesmo tempo leva à pergunta das fotos, na mesma janela, sem mandar nada", () => {
    expect(depoisDe(NAS_FOTOS).pedido).toBeUndefined();
    expect(naJanela(NAS_FOTOS)).toEqual({
      titulo: "Ciranda ao mesmo tempo que Cabo de guerra",
      linhas: [],
      pergunta: {
        texto: "Quem recebe as fotos tiradas entre 15:50 e 16:05?",
        marcada: null,
        opcoes: [
          { valor: "0", partes: [{ nome: "Cabo de guerra", linhas: ["15:45 a 16:05"] }] },
          { valor: "1", partes: [{ nome: "Ciranda", linhas: ["15:50 a 16:20"] }] },
        ],
        efeito: "",
      },
      sair: { faz: "voltou", rotulo: "Voltar" },
      confirmar: { rotulo: "Adicionar", ligado: false },
    });
    expect(depoisDe([...NAS_FOTOS, CONFIRMOU]).tela).toEqual(depoisDe(NAS_FOTOS).tela);
  });

  test("cada escolha diz quem só recebe foto à mão, e Adicionar manda a resposta, a escolha e a marca", () => {
    const efeito = (valor: string) => naJanela([...NAS_FOTOS, escolheu(valor)]).pergunta?.efeito;
    expect(efeito("0")).toBe("Ciranda só recebe foto pelo Organizar manualmente.");
    expect(efeito("1")).toBe(
      "Nesse horário, Cabo de guerra só recebe foto pelo Organizar manualmente.",
    );
    const passo = depoisDe([...NAS_FOTOS, escolheu("0"), escolheu("1"), CONFIRMOU]);
    expect(passo.pedido).toEqual({
      intent: "adicionar",
      dia: SABADO,
      nome: "Ciranda",
      hora_inicio: "15:50",
      hora_fim: "16:20",
      musica: "",
      resposta: "ao-mesmo-tempo",
      recebe_fotos: "1",
      previa: "a marca",
    });
    expect(passo.tela.janela).toBeNull();
  });

  test("Voltar mantém a primeira resposta, e a pergunta das fotos recomeça", () => {
    const voltou = [...NAS_FOTOS, escolheu("1"), VOLTOU];
    expect(naJanela(voltou)).toEqual(naJanela([...PERGUNTOU, escolheu("ao-mesmo-tempo")]));
    expect(naJanela([...voltou, CONFIRMOU])).toEqual(naJanela(NAS_FOTOS));
    // quem muda de ideia não leva a escolha das fotos junto
    const pedido = depoisDe([...voltou, escolheu("sequencia"), CONFIRMOU]).pedido;
    expect(pedido).toMatchObject({ resposta: "sequencia" });
    expect(pedido).not.toHaveProperty("recebe_fotos");
  });

  test("Esc fecha a janela inteira, também na pergunta das fotos, e o digitado fica", () => {
    for (const fechar of [FECHOU_JANELA, SAIU]) {
      const { tela } = depoisDe([...NAS_FOTOS, escolheu("1"), fechar]);
      expect(tela.janela).toBeNull();
      expect(tela.aberto?.campos.nome).toBe("Ciranda");
    }
  });

  test("dado o cronograma mudado no meio, então a janela reabre na primeira pergunta", () => {
    const respondendo = [...NAS_FOTOS, escolheu("1"), CONFIRMOU];
    expect(naJanela([...respondendo, CHOQUE])).toEqual(naJanela(PERGUNTOU));
  });

  test("dado um clique segurado ou guardado, então ele continua até gravar", () => {
    const segurado = [...NO_HORARIO, clicou(HORTA), SALVOU, CHOQUE];
    const guardado = [...NO_HORARIO, SALVOU, clicou(HORTA), CHOQUE];
    for (const eventos of [segurado, guardado]) {
      expect(pe([...eventos, FECHOU_JANELA])).toEqual([
        "O momento novo tem mudança sem salvar.",
        "Descartar",
        "Adicionar",
      ]);
      const respondido = [...eventos, escolheu("sequencia"), CONFIRMOU];
      const gravado = [...respondido, gravou("Ciranda entrou no cronograma.")];
      expect(depoisDe(gravado).tela.aberto?.quem).toBe(HORTA);
    }
  });
});

describe("excluir", () => {
  const aMao: Record<number, FotosAMao> = {
    [ORIGAMI]: { fotos: 2, videos: 0, dias: ["Dia 2"] },
  };
  const marca = (fotos: FotosAMao | null) => {
    const plano = planejarExclusao(retiro(), ORIGAMI);
    return plano.ok ? assinaturaDaExclusao(plano, fotos) : "";
  };
  const janelaDe = (id: number, onde: Cena) => {
    const { janela } = depoisDe([clicou(id), EXCLUIR], onde).tela;
    if (janela?.tipo !== "excluir") throw new Error("a janela de excluir não abriu");
    return janela;
  };

  test("a janela diz o que muda e, se houver, o que acontece com as fotos à mão", () => {
    expect(depoisDe([clicou(ORIGAMI), EXCLUIR]).tela.janela).toEqual({
      tipo: "excluir",
      titulo: "Excluir Origami (11:05 a 11:25)?",
      linhas: [
        "Os 17 momentos seguintes voltam 20 min. Caça ao tesouro passa a começar 11:05.",
      ],
      previa: marca(null),
    });
    expect(aJanela(janelaDe(ORIGAMI, cena()))).toMatchObject({
      pergunta: null,
      sair: { faz: "fechou-janela", rotulo: "Cancelar" },
      confirmar: { rotulo: "Excluir", ligado: true },
    });
    const comFotos = janelaDe(ORIGAMI, cena({ aMao }));
    expect(comFotos.linhas[1]).toBe(
      "As 2 fotos colocadas à mão em Origami passam para o Dia 2, sem momento. Desfazer a exclusão traz Origami de volta, mas não essas fotos: elas continuam no Dia 2.",
    );
    expect(comFotos.previa).toBe(marca(aMao[ORIGAMI]));
  });

  test("com Pebolim do lado: quem anda junto, ou só quem continua, e a marca inclui Pebolim", () => {
    const momentos = [...retiro(), pebolim()];
    const daFila = janelaDe(35, cena({ momentos }));
    expect(daFila.linhas).toEqual([
      "Os 8 momentos seguintes voltam 45 min. Karaokê passa a começar 17:50.",
      "Pebolim vai para 18:05, junto com Karaokê.",
    ]);
    expect(daFila.previa).not.toBe(janelaDe(35, cena()).previa);
    const fotos = { [PEBOLIM]: { fotos: 1, videos: 0, dias: ["Dia 2"] } };
    const doLado = janelaDe(PEBOLIM, cena({ momentos, aMao: fotos }));
    expect(doLado.titulo).toBe("Excluir Pebolim (18:50 a 19:30)?");
    expect(doLado.linhas).toEqual([
      "Karaokê e Fantoches continuam nos horários deles.",
      "A foto colocada à mão em Pebolim passa para o Dia 2, sem momento. Desfazer a exclusão traz Pebolim de volta, mas não essa foto: ela continua no Dia 2.",
    ]);
    const plano = exclusaoNoDia(momentos, PEBOLIM);
    expect(doLado.previa).toBe(plano.ok && assinaturaDaExclusao(plano, fotos[PEBOLIM]));
  });

  test("dada mudança digitada, quando a pessoa cancela a janela, então o digitado fica", () => {
    const comJanela = [clicou(ORIGAMI), digitou("fim", "11:35"), EXCLUIR];
    // com a janela aberta, Esc é dela, e não dos campos
    for (const cancelar of [FECHOU_JANELA, SAIU]) {
      const { tela } = depoisDe([...comJanela, cancelar]);
      expect(tela.aberto?.campos.fim).toBe("11:35");
      expect(tela.janela).toBeNull();
    }
  });

  test("confirmar fecha a janela e manda a marca, e a coluna fecha quando o site grava", () => {
    const passo = depoisDe([clicou(ORIGAMI), EXCLUIR, CONFIRMOU]);
    expect(passo.pedido).toEqual({ intent: "excluir", id: "26", previa: marca(null) });
    expect(passo.tela.janela).toBeNull();
    expect(pe([clicou(ORIGAMI), EXCLUIR, CONFIRMOU])).toEqual(["(Fechar)", "(Salvar)"]);
    const saiu = gravou("Origami saiu do cronograma. 17 momentos voltaram 20 min.");
    expect(pe([clicou(ORIGAMI), EXCLUIR, CONFIRMOU, saiu])).toEqual([
      "Origami saiu do cronograma. 17 momentos voltaram 20 min.",
      "Desfazer",
      "Novo momento",
    ]);
  });

  test("a exclusão que o site recusaria vai sem janela, e a recusa vem de lá", () => {
    // Horta começa dentro de Origami: voltar 11 h a levaria para a sexta
    const comprido = retiro().map((m) =>
      m.id === ORIGAMI ? { ...m, inicio: `${SABADO} 01:00:00`, fim: `${SABADO} 12:00:00` } : m,
    );
    const horta = { ...comprido.find((m) => m.id === HORTA)!, inicio: `${SABADO} 01:30:00` };
    const momentos = comprido.map((m) => (m.id === HORTA ? horta : m));
    const passo = depoisDe([clicou(ORIGAMI), EXCLUIR], cena({ momentos }));
    expect(passo.tela.janela).toBeNull();
    expect(passo.pedido).toEqual({ intent: "excluir", id: "26" });
  });
});

describe("desfazer", () => {
  const COM_AVISO = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, ANDARAM];
  const VOLTOU = respondeu({
    tipo: "gravou",
    aviso: "17 momentos voltaram 10 min.",
    desfazer: null,
    adicionado: null,
    momentos: retiro(),
    aMao: {},
  });

  test("manda de volta o retrato, e à espera a frase fica com os botões desligados", () => {
    expect(depoisDe([...COM_AVISO, DESFEZ]).pedido).toEqual({
      intent: "desfazer",
      desfazer: "o retrato",
    });
    expect(pe([...COM_AVISO, DESFEZ])).toEqual([
      "17 momentos andaram 10 min.",
      "(Desfazer)",
      "(Novo momento)",
    ]);
    expect(depoisDe([...COM_AVISO, DESFEZ, DESFEZ]).pedido).toBeUndefined();
    expect(depoisDe([DESFEZ]).pedido).toBeUndefined();
  });

  test("desfeito, o pé traz a frase da volta, sem outro Desfazer", () => {
    expect(pe([...COM_AVISO, DESFEZ, VOLTOU])).toEqual([
      "17 momentos voltaram 10 min.",
      "Novo momento",
    ]);
  });

  test("dado um clique à espera do Desfazer, então ele abre depois, com a hora de volta", () => {
    const { tela } = depoisDe([...COM_AVISO, DESFEZ, clicou(HORTA), VOLTOU]);
    expect(tela.aberto).toMatchObject({ quem: HORTA, campos: { inicio: "13:40" } });
    expect(tela.recado?.texto).toBe("17 momentos voltaram 10 min.");
  });

  test("dado o site sem responder, então o Desfazer continua ao lado da frase, e dá para clicar de novo", () => {
    const eventos = [...COM_AVISO, DESFEZ, respondeu({ tipo: "sem-resposta" })];
    expect(pe(eventos)).toEqual([SEM_RESPOSTA, "Desfazer", "Novo momento"]);
    expect(depoisDe([...eventos, DESFEZ]).pedido).toEqual({
      intent: "desfazer",
      desfazer: "o retrato",
    });
  });

  test("fechar os campos não tira a frase do Desfazer: nem a que ficou sem resposta, com o botão, nem a da volta", () => {
    const comHorta = [...SEGURANDO, SALVOU, ANDARAM, DESFEZ];
    const perdeu = [...comHorta, respondeu({ tipo: "sem-resposta" })];
    expect(pe(perdeu)).toEqual([SEM_RESPOSTA, "Desfazer", "Fechar", "(Salvar)"]);
    expect(pe([...perdeu, SAIU])).toEqual([SEM_RESPOSTA, "Desfazer", "Novo momento"]);
    expect(pe([...comHorta, VOLTOU, SAIU])).toEqual([
      "17 momentos voltaram 10 min.",
      "Novo momento",
    ]);
  });

  test("dado o desfazer que não vale mais, então a recusa fica sozinha no pé", () => {
    const erro = "Nada foi desfeito. O cronograma mudou depois desse aviso.";
    const recusou = respondeu({ tipo: "recusa", erro, momentos: retiro(), aMao: {} });
    expect(pe([...COM_AVISO, DESFEZ, recusou])).toEqual([erro, "Novo momento"]);
  });
});

describe("o cronograma mudou sem ser pelos campos", () => {
  // o dia andou 10 min em outra aba, e esta leu a lista de novo
  const leuDepois = (eventos: Evento[], momentos = origamiAte1135()): Passo =>
    acontecer(depoisDe(eventos).tela, { tipo: "leu" }, cena({ momentos }));

  test("dada Horta com só o nome mexido, então as horas mostram a nova, e o pedido não leva hora", () => {
    const { tela } = leuDepois([clicou(HORTA), digitou("nome", "Horta grande")]);
    expect(tela.aberto?.campos).toEqual({
      nome: "Horta grande",
      inicio: "13:50",
      fim: "14:20",
      musica: "",
      recebe: "1",
    });
    const passo = acontecer(tela, SALVOU, cena({ momentos: origamiAte1135() }));
    expect(passo.pedido).toEqual({
      intent: "editar",
      id: "29",
      era_nome: "Horta",
      nome: "Horta grande",
    });
  });

  test("o campo mexido fica como foi digitado, e os outros mostram o de agora", () => {
    const { tela } = leuDepois([clicou(HORTA), digitou("fim", "14:45")]);
    expect(tela.aberto?.campos).toMatchObject({ inicio: "13:50", fim: "14:45" });
  });

  // o fim de Horta era 14:10, a pessoa pôs 14:45, e o dia andou 10 min
  const MEXIDA = [clicou(HORTA), digitou("fim", "14:45")];
  const eraNoPedido = (tela: Tela) =>
    acontecer(tela, SALVOU, cena({ momentos: origamiAte1135() })).pedido?.era_hora_fim;

  test("dada a lista lida de novo sem a tela dizer o que mudou, então o pedido leva o que ela mostrava antes, e o site pergunta", () => {
    expect(eraNoPedido(leuDepois(MEXIDA).tela)).toBe("14:10");
    const perdeu = leuDepois([...MEXIDA, SALVOU, respondeu({ tipo: "sem-resposta" })]);
    expect(eraNoPedido(perdeu.tela)).toBe("14:10");
  });

  test("dado o site que disse o que mudou, então o digitado fica, e salvar de novo confirma", () => {
    const erro = "Nada foi salvo. Enquanto isso, o fim de Horta passou para 14:20.";
    const momentos = origamiAte1135();
    const recusa = { tipo: "recusa", erro, momentos, aMao: {} } as const;
    const perguntou = [...MEXIDA, SALVOU, respondeu({ ...recusa, disseOQueMudou: true })];
    expect(pe(perguntou)).toEqual([erro, "Cancelar", "Salvar"]);
    expect(depoisDe(perguntou).tela.aberto?.campos).toMatchObject({ inicio: "13:50", fim: "14:45" });
    expect(eraNoPedido(depoisDe(perguntou).tela)).toBe("14:20");
    // a recusa por outro motivo não disse nada do fim
    expect(eraNoPedido(depoisDe([...MEXIDA, SALVOU, respondeu(recusa)]).tela)).toBe("14:10");
  });

  test("dado o momento que não existe mais, então a coluna volta ao resumo, e a frase fica", () => {
    const semOrigami = retiro().filter((m) => m.id !== ORIGAMI);
    const erro = "Nada foi salvo. Esse momento não está mais no cronograma.";
    const recusou = respondeu({ tipo: "recusa", erro, momentos: semOrigami, aMao: {} });
    expect(pe([clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, recusou])).toEqual([
      erro,
      "Novo momento",
    ]);
    expect(leuDepois([clicou(ORIGAMI)], semOrigami).tela.aberto).toBeNull();
  });

  test("dada a pergunta no pé, quando não há mais mudança, então ela sai: outra aba salvou o mesmo, ou o momento sumiu", () => {
    expect(leuDepois(SEGURANDO).tela).toMatchObject({ recado: null, preso: null });
    const semOrigami = retiro().filter((m) => m.id !== ORIGAMI);
    expect(leuDepois(SEGURANDO, semOrigami).tela).toEqual(FECHADA);
  });

  test("dada a edição que gravou com a resposta perdida, quando a leitura já mostra a mudança, então a frase sai", () => {
    // também com Horta segurada: não há mais o que descartar
    for (const mudando of [[clicou(ORIGAMI), digitou("fim", "11:35")], SEGURANDO]) {
      const { tela } = leuDepois([...mudando, SALVOU, respondeu({ tipo: "sem-resposta" })]);
      const { recado, botoes } = oPe(tela, cena({ momentos: origamiAte1135() }));
      expect(recado).toBeNull();
      expect(botoes.map((b) => b.rotulo)).toEqual(["Fechar", "Salvar"]);
    }
  });

  test("e a exclusão que gravou com a resposta perdida também não deixa a frase", () => {
    const { tela } = leuDepois(
      [clicou(ORIGAMI), EXCLUIR, CONFIRMOU, respondeu({ tipo: "sem-resposta" })],
      retiro().filter((m) => m.id !== ORIGAMI),
    );
    expect(tela.aberto).toBeNull();
    expect(tela.recado).toBeNull();
  });

  // Outra aba tirou Origami do cronograma, e o site não respondeu: não há mais o que
  // tentar de novo, seja qual for o pedido e o que chegar primeiro.
  const SEM_ORIGAMI = cena({ momentos: retiro().filter((m) => m.id !== ORIGAMI) });
  const PERDEU = respondeu({ tipo: "sem-resposta" });
  const PEDIDOS: [string, Evento[]][] = [
    ["dada a exclusão de Origami", [clicou(ORIGAMI), EXCLUIR, CONFIRMOU]],
    ["dada a edição de Origami", [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU]],
    ["dada a ordem nova de Origami", [{ tipo: "moveu", id: ORIGAMI, para: 1 }]],
  ];

  test.each(PEDIDOS)("%s sem resposta, quando a leitura já vem sem Origami, então a frase sai", (_, pediu) => {
    expect(depoisDe([...pediu, PERDEU]).tela.recado?.texto).toBe(SEM_RESPOSTA);
    expect(leuDepois([...pediu, PERDEU], SEM_ORIGAMI.momentos).tela).toEqual(FECHADA);
  });

  test.each(PEDIDOS)("%s ainda no ar, quando a leitura já vem sem Origami e a resposta se perde, então o pé não pede para tentar de novo", (_, pediu) => {
    const { tela } = leuDepois(pediu, SEM_ORIGAMI.momentos);
    expect(acontecer(tela, PERDEU, SEM_ORIGAMI).tela).toEqual(FECHADA);
  });

  test.each(PEDIDOS)("%s que se perdeu assim, quando a tela lê a lista mais uma vez, então o pé continua sem a frase", (_, pediu) => {
    const { tela } = leuDepois(pediu, SEM_ORIGAMI.momentos);
    const perdeu = acontecer(tela, PERDEU, SEM_ORIGAMI);
    expect(acontecer(perdeu.tela, { tipo: "leu" }, SEM_ORIGAMI).tela).toEqual(FECHADA);
  });

  test("dado o Desfazer sem resposta, quando Horta, que está aberta, some em outra aba, então a frase fica, com o Desfazer", () => {
    // o que não teve resposta foi desfazer a mudança de Origami
    const semResposta = respondeu({ tipo: "sem-resposta" });
    const semHorta = origamiAte1135().filter((m) => m.id !== HORTA);
    const { tela } = leuDepois([...SEGURANDO, SALVOU, ANDARAM, DESFEZ, semResposta], semHorta);
    expect(tela.aberto).toBeNull();
    expect(tela.recado).toMatchObject({ texto: SEM_RESPOSTA, desfazer: "o retrato" });
  });

  test("dado o Desfazer ainda no ar, quando Horta, que está aberta, some em outra aba, então a tela continua à espera da resposta", () => {
    const agora = cena({ momentos: origamiAte1135().filter((m) => m.id !== HORTA) });
    const { tela } = leuDepois([...SEGURANDO, SALVOU, ANDARAM, DESFEZ], agora.momentos);
    expect(tela.aberto).toBeNull();
    expect(oPe(tela, agora).botoes).toMatchObject([{ rotulo: "Novo momento", ligado: false }]);
    // se ela se perder, o botão continua à mão
    const perdeu = acontecer(tela, respondeu({ tipo: "sem-resposta" }), agora);
    expect(perdeu.tela.recado).toMatchObject({ texto: SEM_RESPOSTA, desfazer: "o retrato" });
  });

  test("dado o Salvar ainda no ar, quando a leitura já mostra a mudança, então Horta, que estava segurada, abre com a resposta", () => {
    const { tela } = leuDepois([...SEGURANDO, SALVOU]);
    const agora = cena({ momentos: origamiAte1135() });
    expect(acontecer(tela, ANDARAM, agora).tela.aberto?.quem).toBe(HORTA);
  });

  test("dada a exclusão ainda no ar, quando a leitura já vem sem Origami, então Horta, que estava segurada, abre com a resposta", () => {
    const agora = cena({ momentos: retiro().filter((m) => m.id !== ORIGAMI) });
    const { tela } = leuDepois([...SEGURANDO, EXCLUIR, CONFIRMOU], agora.momentos);
    const saiu = gravou("Origami saiu do cronograma.", agora.momentos);
    expect(acontecer(tela, saiu, agora).tela.aberto?.quem).toBe(HORTA);
  });

  test("dada a exclusão recusada, com o digitado já no cronograma, então a recusa fica no pé", () => {
    // outra aba salvou o mesmo fim com a janela de excluir aberta
    const recusou = respondeu({
      tipo: "recusa",
      erro: ERRO_CONFIRMACAO_VELHA,
      momentos: origamiAte1135(),
      aMao: {},
    });
    const mexido = [clicou(ORIGAMI), digitou("fim", "11:35")];
    const eventos = [...mexido, EXCLUIR, CONFIRMOU, recusou];
    expect(pe(eventos)).toEqual([ERRO_CONFIRMACAO_VELHA, "Fechar", "(Salvar)"]);
    // e a leitura que vem logo depois não a tira
    expect(leuDepois(eventos).tela.recado?.texto).toBe(ERRO_CONFIRMACAO_VELHA);
  });

  test("dada a edição que gravou e falhou em seguida, quando a leitura já mostra a mudança, então o erro fica no pé", () => {
    const erro = "Erro do banco: sem banco";
    const falhou = respondeu({ tipo: "recusa", erro, momentos: null, aMao: null });
    const { tela } = leuDepois([clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, falhou]);
    expect(tela.recado?.texto).toBe(erro);
    // nos campos não há mais o que salvar
    const { botoes } = oPe(tela, cena({ momentos: origamiAte1135() }));
    expect(botoes.map((b) => b.rotulo)).toEqual(["Fechar", "Salvar"]);
  });

  test("dada a exclusão sem resposta, quando a leitura só traz a mudança dos campos, então a frase fica: o momento ainda está lá", () => {
    // a edição de antes gravou com a resposta perdida, e a pessoa tentou excluir
    const mexido = [clicou(ORIGAMI), digitou("fim", "11:35")];
    for (const mudando of [mexido, SEGURANDO]) {
      const { tela } = leuDepois([
        ...mudando,
        EXCLUIR,
        CONFIRMOU,
        respondeu({ tipo: "sem-resposta" }),
      ]);
      expect(tela.recado?.texto).toBe(SEM_RESPOSTA);
      expect(tela.aberto?.quem).toBe(ORIGAMI);
    }
  });

  test("dada Horta aberta com o aviso no pé, quando a pessoa desfaz, então Horta continua aberta, com a hora de volta", () => {
    const eventos = [...SEGURANDO, SALVOU, ANDARAM, DESFEZ, gravou("17 momentos voltaram 10 min.")];
    expect(depoisDe(eventos).tela.aberto).toMatchObject({
      quem: HORTA,
      campos: { inicio: "13:40", fim: "14:10" },
    });
  });

  test("uma leitura igual à de antes não mexe em nada", () => {
    // Horta aberta, com o aviso de Origami no pé
    const comAviso = depoisDe([...SEGURANDO, SALVOU, ANDARAM]).tela;
    const agora = cena({ momentos: origamiAte1135() });
    expect(acontecer(comAviso, { tipo: "leu" }, agora).tela).toEqual(comAviso);
    const segurando = depoisDe(SEGURANDO).tela;
    expect(acontecer(segurando, { tipo: "leu" }, cena()).tela).toEqual(segurando);
  });
});

describe("a rolagem e o foco", () => {
  const CEL = cena({ cel: true });
  const vaiPara = (eventos: Evento[], onde: Cena = cena()) => {
    const { foco, mostrar } = depoisDe(eventos, onde);
    return { foco, mostrar };
  };

  test("abrir leva o foco ao nome, e a página só rola se a linha estiver fora da vista", () => {
    expect(vaiPara([clicou(ORIGAMI)])).toEqual({
      foco: "nome",
      mostrar: { quem: ORIGAMI, onde: "se-precisar" },
    });
    expect(vaiPara([VAGO])).toEqual({
      foco: "nome",
      mostrar: { quem: "novo", onde: "se-precisar" },
    });
    // vazio, o momento novo ainda não tem linha
    expect(vaiPara([NOVO])).toEqual({ foco: "nome", mostrar: undefined });
  });

  test("no celular, a linha vai para o alto, e o foco para o título, sem subir o teclado", () => {
    expect(vaiPara([clicou(ORIGAMI)], CEL)).toEqual({
      foco: "titulo",
      mostrar: { quem: ORIGAMI, onde: "alto" },
    });
    expect(vaiPara([NOVO], CEL).foco).toBe("titulo");
  });

  test("fechar devolve o foco ao momento e, no momento novo, ao botão", () => {
    expect(vaiPara([clicou(ORIGAMI), SAIU])).toEqual({ foco: ORIGAMI, mostrar: undefined });
    expect(vaiPara([clicou(ORIGAMI), clicou(ORIGAMI)]).foco).toBe(ORIGAMI);
    expect(vaiPara([NOVO, SAIU]).foco).toBe("novo");
  });

  test("a aba clicada fica com o foco, e quem descarta para ir a outro dia vai para o botão", () => {
    const domingo: Evento = { tipo: "clicou", destino: { tipo: "dia", data: DOMINGO } };
    expect(vaiPara([clicou(ORIGAMI), domingo]).foco).toBeUndefined();
    const mexido = [clicou(ORIGAMI), digitou("fim", "11:35")];
    expect(vaiPara([...mexido, domingo, SAIU]).foco).toBe("novo");
    expect(vaiPara([...mexido, SALVOU, domingo, ANDARAM]).foco).toBeUndefined();
  });

  test("com nada aberto, Esc não tira a frase do pé nem o foco de onde está", () => {
    const eventos = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, ANDARAM, DESFEZ];
    const semResposta = [...eventos, respondeu({ tipo: "sem-resposta" })];
    expect(pe([...semResposta, SAIU])).toEqual(pe(semResposta));
    expect(vaiPara([...semResposta, SAIU]).foco).toBeUndefined();
  });

  test("salvar leva ao momento salvo ou, se outro abriu, ao que abriu", () => {
    const salvando = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, ANDARAM];
    const salvo = { foco: ORIGAMI, mostrar: { quem: ORIGAMI, onde: "se-precisar" } };
    expect(vaiPara(salvando)).toEqual(salvo);
    expect(vaiPara(salvando, CEL)).toEqual(salvo);
    expect(vaiPara([...SEGURANDO, SALVOU, ANDARAM])).toEqual({
      foco: "nome",
      mostrar: { quem: HORTA, onde: "se-precisar" },
    });
  });

  test("adicionar mostra quem entrou, com o foco no nome do próximo ou, no celular, no botão", () => {
    const eventos = [...CIRANDA, SALVOU, gravou("Ciranda entrou no cronograma.", retiro(), 60)];
    const mostrar = { quem: 60, onde: "se-precisar" };
    expect(vaiPara(eventos)).toEqual({ foco: "nome", mostrar });
    expect(vaiPara(eventos, CEL)).toEqual({ foco: "novo", mostrar });
  });

  test("o botão que sumiu entrega o foco: depois de excluir, de desfazer e da recusa que fecha", () => {
    const semOrigami = retiro().filter((m) => m.id !== ORIGAMI);
    const excluiu = [clicou(ORIGAMI), EXCLUIR, CONFIRMOU, gravou("Origami saiu.", semOrigami)];
    expect(vaiPara(excluiu)).toEqual({ foco: "novo", mostrar: undefined });
    const erro = "Nada foi salvo. Esse momento não está mais no cronograma.";
    const recusou = respondeu({ tipo: "recusa", erro, momentos: semOrigami, aMao: {} });
    const salvando = [clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU];
    expect(vaiPara([...salvando, recusou]).foco).toBe("novo");
    // a recusa que deixa os campos abertos não tira o foco de onde está
    const outra = respondeu({ tipo: "recusa", erro, momentos: retiro(), aMao: {} });
    expect(vaiPara([...salvando, outra]).foco).toBeUndefined();

    const voltou = gravou("17 momentos voltaram 10 min.");
    expect(vaiPara([...salvando, ANDARAM, DESFEZ, voltou]).foco).toBe("novo");
    expect(vaiPara([...salvando, ANDARAM, DESFEZ, outra]).foco).toBe("novo");
    const comHorta = [...SEGURANDO, SALVOU, ANDARAM, DESFEZ];
    expect(vaiPara([...comHorta, voltou]).foco).toBe("nome");
    expect(vaiPara([...comHorta, voltou], CEL).foco).toBe("titulo");
    expect(vaiPara([...comHorta, outra]).foco).toBe("nome");
  });

  test("a leitura só mexe no foco quando o momento aberto sumiu", () => {
    const { tela } = depoisDe([clicou(ORIGAMI)]);
    const semOrigami = retiro().filter((m) => m.id !== ORIGAMI);
    const leu = (momentos: MomentoGravado[]) =>
      acontecer(tela, { tipo: "leu" }, cena({ momentos })).foco;
    expect(leu(origamiAte1135())).toBeUndefined();
    expect(leu(semOrigami)).toBe("novo");
  });

  test("digitando o momento novo, a linha fica à vista assim que as duas horas valem", () => {
    const digitando = [NOVO, digitou("nome", "Ciranda"), digitou("inicio", "16:10")];
    expect(vaiPara(digitando).mostrar).toBeUndefined();
    const linha = { quem: "novo", onde: "se-precisar" };
    expect(vaiPara([...digitando, digitou("fim", "16:25")]).mostrar).toEqual(linha);
    expect(vaiPara([...digitando, digitou("fim", "16:25")], CEL).mostrar).toEqual(linha);
    expect(vaiPara([clicou(ORIGAMI), digitou("fim", "11:35")]).mostrar).toBeUndefined();
  });
});

// A ordem: Piquenique, Horta, Oficina de cartas e Futebol (15:05 a 15:45).
const PIQUENIQUE = 28;
const CARTAS = 30;
const FUTEBOL = 31;
const pegou = (id: number): Evento => ({ tipo: "pegou", id });
const levou = (depoisDe: number | null): Evento => ({ tipo: "levou", depoisDe });
const SOLTOU: Evento = { tipo: "soltou" };
const SOLTANDO = [pegou(FUTEBOL), levou(PIQUENIQUE), SOLTOU];
// o sábado com cada ordem aplicada, uma depois da outra
const naOrdem = (...ordens: Ordem[]) =>
  ordens.reduce((momentos, ordem) => {
    const plano = planejarOrdem(momentos, ordem);
    if (!plano.ok) throw new Error(plano.erro);
    return momentos.map((m) => {
      const { inicio, fim } = plano.mudancas.find((x) => x.id === m.id) ?? m;
      return { ...m, inicio, fim };
    });
  }, retiro());
const AVISO = "Futebol ficou das 13:40 às 14:20. 2 momentos andaram 40 min.";
const FICOU = gravou(AVISO, naOrdem({ id: FUTEBOL, depoisDe: PIQUENIQUE }));
// a hora em que cada um começa, na lista que a pessoa está vendo
const comecam = (
  { tela }: Passo,
  ids: number[],
  momentos: MomentoGravado[] = retiro(),
): string[] => {
  const naTela = momentosNaTela(tela, momentos);
  return ids.map((id) => naTela.find((m) => m.id === id)!.inicio.slice(11, 16));
};

describe("arrastar", () => {
  test("dado nada mudado, quando a pessoa pega Futebol, então o cartão sai do lugar em que está", () => {
    expect(depoisDe([pegou(FUTEBOL)]).tela.levando).toEqual({ id: FUTEBOL, depoisDe: CARTAS });
  });

  test("soltar noutro lugar manda o momento, o vizinho e a marca do dia, nunca as horas", () => {
    const passo = depoisDe([pegou(FUTEBOL), levou(HORTA), levou(PIQUENIQUE), SOLTOU]);
    expect(passo.pedido).toEqual({
      intent: "ordenar",
      id: "31",
      depois_de: "28",
      previa: assinaturaDaOrdem(retiro(), FUTEBOL),
    });
    expect(passo.tela.levando).toBeNull();
    const noComeco = depoisDe([pegou(FUTEBOL), levou(null), SOLTOU]);
    expect(noComeco.pedido).toMatchObject({ id: "31", depois_de: "" });
  });

  test("soltar no mesmo lugar não manda nada, também depois de passear", () => {
    for (const passeio of [[], [levou(PIQUENIQUE), levou(CARTAS)]]) {
      const passo = depoisDe([pegou(FUTEBOL), ...passeio, SOLTOU]);
      expect(passo.pedido).toBeUndefined();
      expect(passo.tela).toEqual(FECHADA);
    }
  });

  test("Esc no meio cancela só o arraste: o que estava aberto e a frase do pé ficam", () => {
    const comAviso = [...SEGURANDO, SALVOU, ANDARAM];
    const { tela } = depoisDe([...comAviso, pegou(FUTEBOL), levou(PIQUENIQUE), SAIU]);
    expect(tela).toEqual(depoisDe(comAviso).tela);
    expect(tela.aberto?.quem).toBe(HORTA);
    expect(tela.recado?.texto).toBe("17 momentos andaram 10 min.");
  });

  test("dada mudança sem salvar, então a tela segura, o arraste não começa, e Descartar fecha", () => {
    const pegando = [clicou(ORIGAMI), digitou("fim", "11:35"), pegou(FUTEBOL)];
    expect(depoisDe(pegando).tela.levando).toBeNull();
    expect(pe(pegando)).toEqual([
      "Origami tem mudança sem salvar.",
      "Descartar",
      "Salvar",
    ]);
    expect(depoisDe([...pegando, SAIU]).tela.aberto).toBeNull();
  });

  test("até o site responder, nenhuma alça pega", () => {
    expect(depoisDe([...SOLTANDO, pegou(HORTA)]).tela.levando).toBeNull();
  });

  test("a lista fica na ordem nova assim que a pessoa solta, sem esperar o site", () => {
    const TRECHO = [PIQUENIQUE, FUTEBOL, HORTA, CARTAS, 32];
    // levando, quem mostra as horas novas é a pílula: os momentos são os mesmos
    const levando = depoisDe([pegou(FUTEBOL), levou(PIQUENIQUE)]);
    expect(comecam(levando, TRECHO)).toEqual(["12:25", "15:05", "13:40", "14:10", "15:45"]);
    const soltou = depoisDe(SOLTANDO);
    expect(comecam(soltou, TRECHO)).toEqual(["12:25", "13:40", "14:20", "14:50", "15:45"]);
  });

  test("dado o arrastado aberto, então ele continua aberto, com as horas novas já ao soltar", () => {
    const { tela } = depoisDe([clicou(FUTEBOL), ...SOLTANDO]);
    expect(tela.aberto).toMatchObject({
      quem: FUTEBOL,
      campos: { inicio: "13:40", fim: "14:20" },
      eram: { inicio: "13:40", fim: "14:20" },
    });
  });

  test("dado outro aberto, então ele fecha ao soltar", () => {
    expect(depoisDe([clicou(HORTA), ...SOLTANDO]).tela.aberto).toBeNull();
  });

  test("à espera, a frase que estava no pé fica, e o aviso vem com a resposta", () => {
    const comAviso = [...SEGURANDO, SALVOU, ANDARAM];
    const antes = "17 momentos andaram 10 min.";
    expect(pe([...comAviso, ...SOLTANDO])).toEqual([antes, "(Desfazer)", "(Novo momento)"]);
    expect(pe([...SOLTANDO, FICOU])).toEqual([AVISO, "Desfazer", "Novo momento"]);
    const passo = depoisDe([...SOLTANDO, FICOU]);
    expect(passo.pedido).toBeUndefined();
    expect(passo.foco).toBeUndefined();
  });

  test("dado o arrastado aberto, quando o site grava, então ele continua aberto, com o aviso", () => {
    const eventos = [clicou(FUTEBOL), ...SOLTANDO, FICOU];
    expect(depoisDe(eventos).tela.aberto).toMatchObject({
      quem: FUTEBOL,
      campos: { inicio: "13:40", fim: "14:20" },
    });
    expect(pe(eventos)).toEqual([AVISO, "Desfazer", "Fechar", "(Salvar)"]);
  });

  test("dado o dia mudado em outra aba, então a lista e os campos mostram o de agora, com a frase própria", () => {
    const deAgora = origamiAte1135();
    const recusou = respondeu({
      tipo: "recusa",
      erro: ERRO_ORDEM_VELHA,
      momentos: deAgora,
      aMao: {},
    });
    const eventos = [clicou(FUTEBOL), ...SOLTANDO, recusou];
    expect(pe(eventos)[0]).toBe(
      "Nada foi salvo. O cronograma mudou antes de você soltar. A lista mostra o cronograma de agora.",
    );
    expect(depoisDe(eventos).tela.aberto?.campos).toMatchObject({
      inicio: "15:15",
      fim: "15:55",
    });
    const passo = depoisDe([...SOLTANDO, recusou]);
    expect(comecam(passo, [HORTA, FUTEBOL], deAgora)).toEqual(["13:50", "15:15"]);
    // quem soltou não usou botão nenhum: o foco fica onde estava
    expect(passo.foco).toBeUndefined();
  });

  test("dado o site sem responder, então tudo volta, e a pessoa arrasta de novo", () => {
    const eventos = [clicou(FUTEBOL), ...SOLTANDO, respondeu({ tipo: "sem-resposta" })];
    expect(pe(eventos)).toEqual([SEM_RESPOSTA, "Fechar", "(Salvar)"]);
    const passo = depoisDe(eventos);
    expect(passo.tela.aberto?.campos).toMatchObject({ inicio: "15:05", fim: "15:45" });
    expect(comecam(passo, [HORTA, FUTEBOL])).toEqual(["13:40", "15:05"]);
    expect(depoisDe([...eventos, ...SOLTANDO]).pedido).toMatchObject({ depois_de: "28" });
  });

  test("dada a ordem que gravou com a resposta perdida, quando a leitura já a mostra, então a frase sai", () => {
    const { tela } = depoisDe([...SOLTANDO, respondeu({ tipo: "sem-resposta" })]);
    const leu = (momentos: MomentoGravado[]) =>
      acontecer(tela, { tipo: "leu" }, cena({ momentos }));
    const gravada = leu(naOrdem({ id: FUTEBOL, depoisDe: PIQUENIQUE }));
    expect(gravada.tela.recado).toBeNull();
    expect(gravada.desliza).toBe(FUTEBOL);
    // a leitura que ainda não a mostra não tira a frase
    expect(leu(retiro()).tela).toEqual(tela);
    expect(leu(retiro()).desliza).toBeUndefined();
  });

  test("dada uma ordem que não fica de pé, então a lista fica como estava, e o pedido vai: a recusa é do site", () => {
    // Ciranda começa às 18:00, dentro de Trilha curta (35), e Bingo (34) iria para as 18:05
    const momentos = [...retiro(), momento(60, "Ciranda", SABADO, "18:00", "18:40")];
    const passo = depoisDe([{ tipo: "moveu", id: 34, para: 1 }], cena({ momentos }));
    expect(passo.pedido).toMatchObject({ intent: "ordenar", id: "34", depois_de: "35" });
    expect(momentosNaTela(passo.tela, momentos)).toEqual(momentos);
  });

  test("a leitura que chega à espera do site não tira o momento do lugar novo", () => {
    const { tela } = depoisDe([clicou(FUTEBOL), ...SOLTANDO]);
    expect(acontecer(tela, { tipo: "leu" }, cena()).tela).toEqual(tela);
  });

  test("dado o momento novo aberto sem nada digitado, então ele sai da lista quando o arraste começa", () => {
    expect(depoisDe([VAGO, pegou(FUTEBOL)]).tela.aberto).toBeNull();
    // o que já existe continua aberto
    expect(depoisDe([clicou(HORTA), pegou(FUTEBOL)]).tela.aberto?.quem).toBe(HORTA);
  });
});

describe("as setas", () => {
  const DESCEU: Evento = { tipo: "moveu", id: FUTEBOL, para: 1 };
  const SUBIU: Evento = { tipo: "moveu", id: FUTEBOL, para: -1 };

  test("cada toque leva um lugar, e o pedido é o mesmo de quem solta ali", () => {
    // Futebol vem entre Oficina de cartas e Cabo de guerra (32)
    expect(depoisDe([DESCEU]).pedido).toEqual({
      intent: "ordenar",
      id: "31",
      depois_de: "32",
      previa: assinaturaDaOrdem(retiro(), FUTEBOL),
    });
    expect(depoisDe([SUBIU]).pedido).toMatchObject({ id: "31", depois_de: "29" });
  });

  test("na ponta do dia, a seta não faz nada", () => {
    const primeiro: Evento = { tipo: "moveu", id: 21, para: -1 };
    const ultimo: Evento = { tipo: "moveu", id: 43, para: 1 };
    for (const toque of [primeiro, ultimo]) {
      expect(depoisDe([toque]).pedido).toBeUndefined();
      expect(depoisDe([toque]).tela).toEqual(FECHADA);
    }
    // nem pergunta da mudança sem salvar
    const mexido = [clicou(21), digitou("nome", "Alongamento leve")];
    expect(depoisDe([...mexido, primeiro]).tela).toEqual(depoisDe(mexido).tela);
  });

  test("dada mudança sem salvar, então a tela segura, e nada anda", () => {
    const passo = depoisDe([clicou(FUTEBOL), digitou("nome", "Futebol de salão"), DESCEU]);
    expect(passo.pedido).toBeUndefined();
    expect(passo.tela.recado?.texto).toBe("Futebol tem mudança sem salvar.");
    expect(passo.tela.aberto?.campos.nome).toBe("Futebol de salão");
  });

  // Futebol e os três que vêm depois: Cabo de guerra, Pintura em tecido e Bingo
  const trecho = ({ tela }: Passo, momentos: MomentoGravado[] = retiro()): number[] =>
    ordenarDoDia(momentosNaTela(tela, momentos), SABADO)
      .map((m) => m.id)
      .filter((id) => id >= FUTEBOL && id <= 34);
  const UM_LUGAR = naOrdem({ id: FUTEBOL, depoisDe: 32 });
  const TRES_LUGARES = naOrdem(
    { id: FUTEBOL, depoisDe: 32 },
    { id: FUTEBOL, depoisDe: 34 },
  );

  test("dados três toques com o primeiro sem resposta, então saem dois pedidos, e a linha anda a cada toque", () => {
    expect(trecho(depoisDe([DESCEU]))).toEqual([32, 31, 33, 34]);
    const dois = depoisDe([DESCEU, DESCEU]);
    expect(dois.pedido).toBeUndefined();
    expect(trecho(dois)).toEqual([32, 33, 31, 34]);
    const tres = depoisDe([DESCEU, DESCEU, DESCEU]);
    expect(tres.pedido).toBeUndefined();
    expect(trecho(tres)).toEqual([32, 33, 34, 31]);

    const segundo = depoisDe([DESCEU, DESCEU, DESCEU, gravou("o primeiro", UM_LUGAR)]);
    expect(segundo.pedido).toEqual({
      intent: "ordenar",
      id: "31",
      depois_de: "34",
      previa: assinaturaDaOrdem(UM_LUGAR, FUTEBOL),
    });
    expect(trecho(segundo, UM_LUGAR)).toEqual([32, 33, 34, 31]);
    // a lista não muda de hora entre um pedido e outro
    expect(momentosNaTela(segundo.tela, UM_LUGAR)).toEqual(TRES_LUGARES);
    expect(momentosNaTela(tres.tela, retiro())).toEqual(TRES_LUGARES);
  });

  test("à espera do segundo pedido, o pé traz o aviso do primeiro com o Desfazer desligado, e no fim vale o do último", () => {
    const eventos = [DESCEU, DESCEU, gravou("Desceu um.", UM_LUGAR)];
    expect(pe(eventos)).toEqual(["Desceu um.", "(Desfazer)", "(Novo momento)"]);
    const ultimo = respondeu({
      tipo: "gravou",
      aviso: "Desceu mais um.",
      desfazer: "o retrato do último",
      adicionado: null,
      momentos: naOrdem({ id: FUTEBOL, depoisDe: 32 }, { id: FUTEBOL, depoisDe: 33 }),
      aMao: {},
    });
    const passo = depoisDe([...eventos, ultimo]);
    expect(passo.tela.espera).toBeNull();
    expect(passo.tela.recado).toEqual({
      tipo: "aviso",
      texto: "Desceu mais um.",
      desfazer: "o retrato do último",
    });
  });

  test("os toques que se anulam não geram pedido, e os que passam da ponta não contam", () => {
    const UM = gravou("Desceu um.", UM_LUGAR);
    expect(depoisDe([DESCEU, DESCEU, SUBIU, UM]).pedido).toBeUndefined();
    // Luau (42) é o penúltimo: desce um, e os outros dois toques não têm para onde ir
    const luau = (para: 1 | -1): Evento => ({ tipo: "moveu", id: 42, para });
    const depoisDoCha = gravou("Desceu um.", naOrdem({ id: 42, depoisDe: 43 }));
    const passo = depoisDe([luau(1), luau(1), luau(1), luau(-1), depoisDoCha]);
    expect(passo.pedido).toMatchObject({ id: "42", depois_de: "41" });
  });

  test("à espera, a seta na alça de outro momento não faz nada", () => {
    // Pintura em tecido, logo depois de onde Futebol foi parar
    const outra: Evento = { tipo: "moveu", id: 33, para: 1 };
    expect(depoisDe([DESCEU, outra]).tela).toEqual(depoisDe([DESCEU]).tela);
    expect(depoisDe([clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU, outra]).tela).toEqual(
      depoisDe([clicou(ORIGAMI), digitou("fim", "11:35"), SALVOU]).tela,
    );
  });

  test("Subir e Descer desligam à espera de um salvar, quando o toque não vale, e continuam à espera da própria ordem", () => {
    const aberto = [clicou(FUTEBOL)];
    const salvando = [...aberto, digitou("fim", "15:50"), SALVOU];
    expect(depoisDe([...salvando, DESCEU]).tela).toEqual(depoisDe(salvando).tela);
    expect(setasLigadas(depoisDe(salvando).tela)).toBe(false);
    expect(setasLigadas(depoisDe(aberto).tela)).toBe(true);
    expect(setasLigadas(depoisDe([...aberto, DESCEU]).tela)).toBe(true);
  });

  test("dado o momento aberto, então os campos mostram as horas de cada toque", () => {
    const horas = (...eventos: Evento[]) => {
      const { inicio, fim } = depoisDe([clicou(FUTEBOL), ...eventos]).tela.aberto!.campos;
      return `${inicio} a ${fim}`;
    };
    expect(horas(DESCEU)).toBe("15:25 a 16:05");
    expect(horas(DESCEU, DESCEU)).toBe("16:40 a 17:20");
    expect(horas(DESCEU, DESCEU, gravou("Desceu um.", UM_LUGAR))).toBe("16:40 a 17:20");
  });

  test("dado um clique à espera, então ele só abre depois do último pedido", () => {
    const eventos = [DESCEU, DESCEU, clicou(HORTA), gravou("Desceu um.", UM_LUGAR)];
    expect(depoisDe(eventos).tela.aberto).toBeNull();
    const fim = gravou("Desceu mais um.", TRES_LUGARES);
    expect(depoisDe([...eventos, fim]).tela.aberto?.quem).toBe(HORTA);
  });

  test("dado o site recusando ou sem responder, então os toques caem junto com a ordem", () => {
    const recusou = respondeu({
      tipo: "recusa",
      erro: ERRO_ORDEM_VELHA,
      momentos: retiro(),
      aMao: {},
    });
    for (const resposta of [recusou, respondeu({ tipo: "sem-resposta" })]) {
      const passo = depoisDe([DESCEU, DESCEU, DESCEU, resposta]);
      expect(passo.pedido).toBeUndefined();
      expect(trecho(passo)).toEqual([31, 32, 33, 34]);
    }
  });
});

describe("o que desliza", () => {
  const NAO_RESPONDEU = respondeu({ tipo: "sem-resposta" });
  const RECUSOU = respondeu({
    tipo: "recusa",
    erro: ERRO_ORDEM_VELHA,
    momentos: retiro(),
    aMao: {},
  });
  const DESCEU: Evento = { tipo: "moveu", id: FUTEBOL, para: 1 };
  // quem trocou de lugar vai por cima das outras
  const desliza = (...eventos: Evento[]) => depoisDe(eventos).desliza ?? null;

  test("a lista desliza quando o cartão sai da mão, também com Esc e no mesmo lugar", () => {
    expect(desliza(...SOLTANDO)).toBe(FUTEBOL);
    expect(desliza(pegou(FUTEBOL), levou(PIQUENIQUE), SAIU)).toBe(FUTEBOL);
    expect(desliza(pegou(FUTEBOL), SOLTOU)).toBe(FUTEBOL);
    // enquanto está na mão, quem mexe na lista é o cartão
    expect(desliza(pegou(FUTEBOL))).toBeNull();
    expect(desliza(pegou(FUTEBOL), levou(PIQUENIQUE))).toBeNull();
  });

  test("a cada toque nas setas, e quando a ordem não vale", () => {
    expect(desliza(DESCEU)).toBe(FUTEBOL);
    expect(desliza(DESCEU, DESCEU)).toBe(FUTEBOL);
    expect(desliza(...SOLTANDO, RECUSOU)).toBe(FUTEBOL);
    expect(desliza(...SOLTANDO, NAO_RESPONDEU)).toBe(FUTEBOL);
    // gravou o que a lista já mostra
    expect(desliza(...SOLTANDO, FICOU)).toBeNull();
  });

  test("o Desfazer do arraste desliza de volta, e o das outras ações troca de uma vez", () => {
    const ordem = { id: FUTEBOL, depoisDe: PIQUENIQUE };
    const doArraste = planejarOrdem(retiro(), ordem);
    const daEdicao = planejarEdicao(retiro(), {
      id: ORIGAMI,
      horaInicio: "11:05",
      horaFim: "11:35",
    });
    if (!doArraste.ok || !daEdicao.ok) throw new Error("o plano não vale");
    const arrastou = { tipo: "ordem" as const, id: FUTEBOL };
    const editou = {
      tipo: "edicao" as const,
      id: ORIGAMI,
      nome: "Origami",
      musica: null,
      inicio: daEdicao.inicio,
      fim: daEdicao.fim,
      ao_mesmo_tempo: 0 as const,
      recebe_fotos: 1 as const,
    };
    const avisou = (desfazer: ReturnType<typeof registrarDesfazer>) =>
      respondeu({
        tipo: "gravou",
        aviso: "o aviso",
        desfazer: JSON.stringify(desfazer),
        adicionado: null,
        momentos: retiro(),
        aMao: {},
      });
    const desfazendo = (desfazer: ReturnType<typeof registrarDesfazer>, fim: Evento) =>
      desliza(...SOLTANDO, avisou(desfazer), DESFEZ, fim);
    const doRetrato = registrarDesfazer(retiro(), arrastou, doArraste.mudancas);
    expect(desfazendo(doRetrato, gravou("voltou"))).toBe(FUTEBOL);
    // recusado, nada anda
    expect(desfazendo(doRetrato, RECUSOU)).toBeNull();
    expect(desfazendo(doRetrato, NAO_RESPONDEU)).toBeNull();
    // com o aviso de um arraste no pé, o seguinte grava sem mexer na lista de novo
    expect(desliza(...SOLTANDO, avisou(doRetrato), ...SOLTANDO, FICOU)).toBeNull();
    const daEdicaoVolta = registrarDesfazer(retiro(), editou, daEdicao.mudancas);
    expect(desfazendo(daEdicaoVolta, gravou("voltou"))).toBeNull();
  });

  test("a página rola devagar até quem mudou de lugar, se ele ficou fora da vista", () => {
    const mostrar = { quem: FUTEBOL, onde: "se-precisar", suave: true };
    expect(depoisDe(SOLTANDO).mostrar).toEqual(mostrar);
    expect(depoisDe([DESCEU]).mostrar).toEqual(mostrar);
    expect(depoisDe([DESCEU, DESCEU]).mostrar).toEqual(mostrar);
    expect(depoisDe([pegou(FUTEBOL), SOLTOU]).mostrar).toBeUndefined();
    // no celular, o aviso faz a barra crescer, e ela pode cobrir a linha que acabou de cair
    expect(depoisDe([...SOLTANDO, FICOU]).mostrar).toEqual(mostrar);
    expect(depoisDe([...SOLTANDO, clicou(HORTA), FICOU]).mostrar?.quem).toBe(HORTA);
    expect(depoisDe([...SOLTANDO, RECUSOU]).mostrar).toBeUndefined();
  });

  test("outro gesto no meio do arraste solta o cartão no lugar de onde saiu", () => {
    const comHorta = [clicou(HORTA), pegou(FUTEBOL), levou(PIQUENIQUE)];
    for (const outro of [digitou("nome", "Horta grande"), EXCLUIR, clicou(ORIGAMI), NOVO]) {
      const passo = depoisDe([...comHorta, outro]);
      expect(passo.tela.levando).toBeNull();
      expect(passo.pedido).toBeUndefined();
      expect(passo.desliza).toBe(FUTEBOL);
    }
  });
});

describe("quem acontece ao lado da fila", () => {
  const comPebolim = (recebe: 0 | 1 = 0) => cena({ momentos: [...retiro(), pebolim(recebe)] });
  const doSite = (momentos: MomentoGravado[], onde: Cena) => ({ ...onde, momentos });

  test("a escolha das fotos conta como mudança, e o pedido leva só ela", () => {
    const eventos = [clicou(PEBOLIM), digitou("recebe", "1")];
    expect(pe(eventos, comPebolim())).toEqual(["Cancelar", "Salvar"]);
    expect(depoisDe([...eventos, SALVOU], comPebolim()).pedido).toEqual({
      intent: "editar",
      id: "60",
      era_recebe_fotos: "0",
      recebe_fotos: "1",
    });
    const devolvida = [...eventos, digitou("recebe", "0")];
    expect(pe(devolvida, comPebolim())).toEqual(["Fechar", "(Salvar)"]);
    expect(depoisDe([clicou(PEBOLIM)], comPebolim(1)).tela.aberto?.campos.recebe).toBe("1");
  });

  test("com a escolha mudada, a tela segura", () => {
    const eventos = [clicou(PEBOLIM), digitou("recebe", "1"), clicou(HORTA)];
    expect(pe(eventos, comPebolim())[0]).toBe("Pebolim tem mudança sem salvar.");
  });

  test("dado Pebolim já na fila, por outra aba, então a escolha some, e o nome digitado fica", () => {
    const { tela } = depoisDe([clicou(PEBOLIM), digitou("recebe", "0")], comPebolim(1));
    const naFila = [...retiro(), { ...pebolim(1), ao_mesmo_tempo: 0 as const }];
    const leu = (de: typeof tela) =>
      acontecer(de, { tipo: "leu" }, doSite(naFila, comPebolim())).tela;
    expect(leu(tela).aberto).toMatchObject({ campos: { recebe: "1" }, eram: { recebe: "1" } });
    const comNome = acontecer(tela, digitou("nome", "Truco"), comPebolim(1)).tela;
    expect(leu(comNome).aberto?.campos).toMatchObject({ nome: "Truco", recebe: "1" });
    // do lado ainda, a escolha digitada fica
    const maisTarde = [...retiro(), { ...pebolim(1), fim: `${SABADO} 19:40:00` }];
    const relida = acontecer(tela, { tipo: "leu" }, doSite(maisTarde, comPebolim())).tela;
    expect(relida.aberto?.campos).toMatchObject({ fim: "19:40", recebe: "0" });
  });

  test("solto Karaokê, então Pebolim já aparece na hora nova, antes de o site responder", () => {
    const levando = [pegou(36), levou(34), SOLTOU];
    const passo = depoisDe(levando, comPebolim());
    expect(comecam(passo, [36, PEBOLIM], comPebolim().momentos)).toEqual(["17:50", "18:05"]);
    expect(passo.pedido).toEqual({
      intent: "ordenar",
      id: "36",
      depois_de: "34",
      previa: assinaturaDaOrdem(comPebolim().momentos, 36),
    });
  });

  test("as setas passam por cima de quem está do lado", () => {
    const moveu = (id: number, para: 1 | -1): Evento => ({ tipo: "moveu", id, para });
    // Pebolim começa entre Karaokê (36) e Fantoches (37)
    expect(depoisDe([moveu(36, 1)], comPebolim()).pedido).toMatchObject({ depois_de: "37" });
    expect(depoisDe([moveu(37, -1)], comPebolim()).pedido).toMatchObject({ depois_de: "35" });
    expect(depoisDe([pegou(37)], comPebolim()).tela.levando).toEqual({ id: 37, depoisDe: 36 });
  });

  test("só quem está na fila tem lugar na ordem: do lado não há Subir nem Descer", () => {
    const { momentos } = comPebolim();
    expect(temLugarNaOrdem(36, momentos)).toBe(true);
    expect(temLugarNaOrdem(PEBOLIM, momentos)).toBe(false);
    expect(temLugarNaOrdem("novo", momentos)).toBe(false);
  });

  test("quem está do lado não sai do lugar pela alça nem pelas setas", () => {
    for (const evento of [pegou(PEBOLIM), { tipo: "moveu", id: PEBOLIM, para: 1 } as const]) {
      const passo = depoisDe([evento], comPebolim());
      expect(passo.pedido).toBeUndefined();
      expect(passo.tela.levando).toBeNull();
    }
  });
});
