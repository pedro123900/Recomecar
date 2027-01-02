// O que a tela do cronograma mostra de um dia: as linhas da lista, o resumo e a frase
// do que vai mudar. As horas saem dos mesmos planos que gravam (corrente.ts); aqui só
// se arruma o que já está decidido. Sem React.

import { doLadoEm, filaDe, horarioDividido, presoA } from "./ao-mesmo-tempo";
import {
  asHoras,
  avisosEntreDias,
  dasHoras,
  ehHora,
  escolhaDasFotos,
  formatarDuracao,
  fraseDoTrecho,
  horaDe,
  type MomentoGravado,
  type Ordem,
  nomesDosOutros,
  ordenarDoDia,
  previaDaEdicao,
  previaDoNovo,
  textoAvisoDoDia,
  textoAvisoEntreDias,
  trechosDasFotos,
} from "./corrente";
import { calcularAvisos, minutosEntre, somarMinutos } from "./cronograma";
import { dataSemSemanaPtBr, type DiaDoRetiro, nomePublicoDoDia } from "./galeria";
import { edicaoNoDia, efeitoNoDia, insercaoNoDia, ordemNoDia } from "./plano-do-dia";
import {
  rotuloDoTurno,
  type Turno,
  turnoDoMomento,
  TURNOS_EM_ORDEM,
} from "./turnos";

export type Quem = number | "novo";

// O que está nos campos agora, como a pessoa digitou.
export interface Campos {
  nome: string;
  inicio: string;
  fim: string;
  musica: string;
  // "1" quando o momento recebe as fotos do horário, "0" quando não. Só quem está do lado
  // da fila escolhe
  recebe: string;
}

export interface CenaDoDia {
  dias: DiaDoRetiro[];
  dia: DiaDoRetiro;
  // os do retiro inteiro: o fim de um dia pode passar do começo do seguinte
  momentos: MomentoGravado[];
  aberto: { quem: Quem; campos: Campos } | null;
  // a hora do aparelho, no formato do banco
  agora: string | null;
}

export interface LinhaDoMomento {
  tipo: "momento";
  id: Quem;
  nome: string;
  musica: string | null;
  // já com o que a pessoa está digitando
  inicio: string;
  fim: string;
  duracao: string;
  // vai começar em outra hora, ou só terminar em outra, sem a pessoa ter tocado nele
  anda: boolean;
  corta: boolean;
  // até que horas, se está acontecendo
  agora: string | null;
}

export interface LinhaVaga {
  tipo: "vago";
  // os vizinhos dela, para achar o mesmo lugar depois de o dia andar
  antes: Quem;
  depois: Quem;
  inicio: string;
  fim: string;
  duracao: string;
}

export interface LinhaDoProblema {
  tipo: "problema";
  texto: string;
}

export type Linha = LinhaDoMomento | LinhaVaga | LinhaDoProblema;

export interface TurnoDaLista {
  turno: Turno;
  rotulo: string;
  // só a fila do dia
  linhas: Linha[];
  duplas: Dupla[];
}

// Um trecho da fila que tem gente do lado: da linha `de` até a `ate`, com um bloco à direita
// para cada um.
export interface Dupla {
  de: number;
  ate: number;
  lado: BlocoDoLado[];
}

export interface BlocoDoLado {
  id: number;
  // o momento da fila em que começa, que o leva junto na mão; null se a fila está vazia
  preso: number | null;
  nome: string;
  inicio: string;
  fim: string;
  duracao: string;
  anda: boolean;
  // sozinho no trecho, o bloco não encosta na ponta em que as horas não batem
  comecaDepois: boolean;
  terminaAntes: boolean;
}

const nomeDoNovo = (campos: Campos) => campos.nome.trim() || "Novo momento";

// O que o site gravaria com os campos de agora, ou null enquanto falta uma hora.
function planoDaTela(cena: CenaDoDia) {
  const { dias, dia, momentos, aberto } = cena;
  if (aberto === null) return null;
  const { quem, campos } = aberto;
  if (!ehHora(campos.inicio) || !ehHora(campos.fim)) return null;
  const horas = { horaInicio: campos.inicio, horaFim: campos.fim };
  if (quem === "novo") {
    const novo = { dia: dia.data, nome: nomeDoNovo(campos), ...horas };
    return insercaoNoDia(momentos, dias.map((d) => d.data), novo);
  }
  const era = momentos.find((m) => m.id === quem)?.nome ?? "";
  return edicaoNoDia(momentos, { id: quem, nome: campos.nome.trim() || era, ...horas });
}

// O momento novo ainda não tem id. Com 0, ele vem antes de quem começa na mesma hora.
const ID_DO_NOVO = 0;
const quemEh = (id: number): Quem => (id === ID_DO_NOVO ? "novo" : id);

// Os momentos do retiro como ficariam se a pessoa salvasse agora. Com o plano recusado,
// as horas são as que estavam: a recusa só aparece quando ela salva.
function comoFicam(cena: CenaDoDia): MomentoGravado[] {
  const { dia, momentos, aberto } = cena;
  if (aberto === null) return momentos;
  const { quem, campos } = aberto;
  const plano = planoDaTela(cena);
  if (quem === "novo") {
    if (!plano?.ok) return momentos;
    const entra: MomentoGravado = {
      id: ID_DO_NOVO,
      nome: nomeDoNovo(campos),
      dia: dia.data,
      inicio: plano.inicio,
      fim: plano.fim,
      musica: campos.musica.trim() || null,
      ao_mesmo_tempo: 0,
      recebe_fotos: 1,
    };
    return [...momentos, entra];
  }
  const horas = plano?.ok
    ? [{ id: quem, inicio: plano.inicio, fim: plano.fim }, ...plano.mudancas, ...plano.junto]
    : [];
  return momentos.map((m) => {
    const hora = horas.find((x) => x.id === m.id);
    const { inicio, fim } = hora ?? m;
    if (m.id !== quem) return { ...m, inicio, fim };
    const nome = campos.nome.trim() || m.nome;
    return { ...m, nome, musica: campos.musica.trim() || null, inicio, fim };
  });
}

const duracao = (inicio: string, fim: string) =>
  formatarDuracao(minutosEntre(inicio, fim));

// O trecho da fila que cada bloco pega: da linha em que começa até a linha em que termina.
// O horário vago conta como linha, e a frase de um problema, não. Quem cai num trecho que já
// tem alguém do lado fica embaixo.
function juntarDuplas(linhas: Linha[], lado: BlocoDoLado[]): Dupla[] {
  const comHora = linhas.flatMap((l, i) =>
    l.tipo === "problema" ? [] : [{ i, inicio: l.inicio, fim: l.fim }],
  );
  const duplas: Dupla[] = [];
  for (const bloco of lado) {
    const primeira =
      comHora.find((l) => l.inicio < bloco.fim && l.fim > bloco.inicio) ??
      comHora.filter((l) => l.inicio <= bloco.inicio).at(-1);
    // antes de todos, ou sem ninguém na fila: o começo da lista
    const de = primeira?.i ?? 0;
    const ate = comHora.filter((l) => l.i > de && l.inicio < bloco.fim).at(-1)?.i ?? de;
    const anterior = duplas.at(-1);
    if (anterior !== undefined && de <= anterior.ate) {
      anterior.ate = Math.max(anterior.ate, ate);
      anterior.lado.push(bloco);
    } else {
      duplas.push({ de, ate, lado: [bloco] });
    }
  }
  for (const { de, ate, lado: blocos } of duplas) {
    if (blocos.length > 1) continue;
    const [bloco] = blocos;
    bloco.comecaDepois = comHora.some((l) => l.i === de && bloco.inicio > l.inicio);
    bloco.terminaAntes = comHora.some((l) => l.i === ate && bloco.fim < l.fim);
  }
  return duplas;
}

export function linhasDoDia(cena: CenaDoDia): TurnoDaLista[] {
  const { dias, dia, momentos, aberto, agora } = cena;
  const ficam = comoFicam(cena);
  const doDia = ordenarDoDia(filaDe(ficam), dia.data);
  // Os avisos são os de cronograma.ts, que dizem os vizinhos pelo nome. Dois momentos
  // podem ter o mesmo, então aqui o nome que vai é o id. O momento novo ocupa horário
  // vago, mas não conta como cruzamento: quem diz isso é a janela.
  const comId = doDia.map((m) => ({ ...m, nome: String(m.id) }));
  const avisos = [
    ...calcularAvisos(comId).filter((a) => a.tipo === "buraco"),
    ...calcularAvisos(comId.filter((m) => m.id !== ID_DO_NOVO)).filter(
      (a) => a.tipo === "sobreposicao",
    ),
  ];

  const turnoDe = ({ inicio }: { inicio: string }) =>
    turnoDoMomento(dia.ordinal, dia.data, inicio);
  const porTurno = new Map<Turno, Linha[]>(TURNOS_EM_ORDEM.map((t) => [t, []]));
  doDia.forEach((m, i) => {
    // Enquanto a pessoa digita, cada um fica no turno em que estava.
    const era = momentos.find((x) => x.id === m.id) ?? m;
    const linhas = porTurno.get(turnoDe(era))!;
    const outro = quemEh(m.id) !== aberto?.quem;
    const anda = outro && m.inicio !== era.inicio;
    linhas.push({
      tipo: "momento",
      id: quemEh(m.id),
      nome: m.nome,
      musica: m.musica,
      inicio: m.inicio,
      fim: m.fim,
      duracao: duracao(m.inicio, m.fim),
      anda,
      corta: outro && !anda && m.fim !== era.fim,
      agora: agora !== null && m.inicio <= agora && agora < m.fim ? m.fim : null,
    });
    const seguinte = doDia[i + 1];
    const aviso = avisos.find((a) => a.entre[1] === String(seguinte?.id));
    if (aviso?.tipo === "sobreposicao") {
      const primeiro = doDia.find((x) => String(x.id) === aviso.entre[0])!;
      const entre: [string, string] = [primeiro.nome, seguinte.nome];
      linhas.push({ tipo: "problema", texto: textoAvisoDoDia({ ...aviso, entre }) });
    } else if (aviso) {
      linhas.push({
        tipo: "vago",
        antes: quemEh(m.id),
        depois: quemEh(seguinte.id),
        inicio: aviso.de,
        fim: aviso.ate,
        duracao: duracao(aviso.de, aviso.ate),
      });
    }
    if (seguinte === undefined) {
      const datas = dias.map((d) => d.data);
      for (const entreDias of avisosEntreDias(filaDe(ficam), datas, dia.data)) {
        linhas.push({ tipo: "problema", texto: textoAvisoEntreDias(entreDias) });
      }
    }
  });

  // Quem está do lado fica no turno do momento a que estava preso.
  const filaDeAntes = ordenarDoDia(filaDe(momentos), dia.data);
  const lado = ordenarDoDia(doLadoEm(ficam), dia.data).map((m) => {
    const era = momentos.find((x) => x.id === m.id) ?? m;
    const preso = presoA(era, filaDeAntes);
    const bloco: BlocoDoLado = {
      id: m.id,
      preso: preso?.id ?? null,
      nome: m.nome,
      inicio: m.inicio,
      fim: m.fim,
      duracao: duracao(m.inicio, m.fim),
      anda: m.id !== aberto?.quem && m.inicio !== era.inicio,
      comecaDepois: false,
      terminaAntes: false,
    };
    return { turno: turnoDe(preso ?? era), bloco };
  });
  return TURNOS_EM_ORDEM.map((turno) => {
    const linhas = porTurno.get(turno)!;
    const blocos = lado.filter((x) => x.turno === turno).map((x) => x.bloco);
    return { turno, rotulo: rotuloDoTurno(turno), linhas, duplas: juntarDuplas(linhas, blocos) };
  }).filter((t) => t.linhas.length > 0 || t.duplas.length > 0);
}

// Com o cartão na mão, quem vai mudar já mostra a hora nova, e mais nada na lista muda: o
// arraste mediu as linhas quando começou. O horário vago que anda é o que vem depois de
// cada um do caminho, quando o cartão sobe, ou antes, quando desce. Quem está do lado e vai
// junto fica no mesmo trecho.
export function linhasLevando(
  turnos: TurnoDaLista[],
  momentos: MomentoGravado[],
  ordem: Ordem,
): TurnoDaLista[] {
  const plano = ordemNoDia(momentos, ordem);
  if (!plano.ok) return turnos;
  const { mudancas, resumo, junto } = plano;
  const caminho: Quem[] = mudancas.slice(1).map((m) => m.id);
  const pintar = (linha: Linha): Linha => {
    if (linha.tipo === "problema") return linha;
    if (linha.tipo === "vago") {
      if (!caminho.includes(resumo.minutos > 0 ? linha.antes : linha.depois)) return linha;
      const [inicio, fim] = [linha.inicio, linha.fim].map((x) => somarMinutos(x, resumo.minutos));
      return { ...linha, inicio, fim };
    }
    const mudou = mudancas.find((m) => m.id === linha.id);
    if (mudou === undefined) return linha;
    return { ...linha, inicio: mudou.inicio, fim: mudou.fim, anda: true };
  };
  const pintarBloco = (bloco: BlocoDoLado): BlocoDoLado => {
    const vai = junto.find((m) => m.id === bloco.id);
    return vai ? { ...bloco, inicio: vai.inicio, fim: vai.fim, anda: true } : bloco;
  };
  return turnos.map((t) => ({
    ...t,
    linhas: t.linhas.map(pintar),
    duplas: t.duplas.map((d) => ({ ...d, lado: d.lado.map(pintarBloco) })),
  }));
}

// O turno em que o momento vai começar se a pessoa soltar o cartão agora. null no lugar de
// onde ele saiu e na ordem que não fica de pé: não há hora nova.
export function turnoDaOrdem(
  dia: DiaDoRetiro,
  momentos: MomentoGravado[],
  ordem: Ordem,
): Turno | null {
  const plano = ordemNoDia(momentos, ordem);
  if (!plano.ok || plano.mudancas.length === 0) return null;
  return turnoDoMomento(dia.ordinal, dia.data, plano.mudancas[0].inicio);
}

// O efeito no pé, só na edição: no momento novo, quem conta é a janela.
export function fraseDoEfeito(cena: CenaDoDia): string | null {
  if (cena.aberto?.quem === "novo") return null;
  const plano = planoDaTela(cena);
  return plano?.ok ? efeitoNoDia(cena.momentos, plano) : null;
}

// As fotos do horário que dois momentos dividem, com as horas que vão ficar. Quem está do lado
// escolhe entre ele e quem receberia sem ele, com uma frase para cada pedaço do horário que a
// escolha não decide. Em quem está na fila, só as frases do que vai para alguém do lado.
export type FotosNosCampos =
  | { tipo: "escolha"; pergunta: string; fila: string; lado: string; frases: string[] }
  | { tipo: "frases"; frases: string[] };

export function fotosNosCampos(cena: CenaDoDia): FotosNosCampos | null {
  const doDia = ordenarDoDia(comoFicam(cena), cena.dia.data);
  const momento = doDia.find((m) => m.id === cena.aberto?.quem);
  if (momento === undefined) return null;
  if (momento.ao_mesmo_tempo === 1) {
    const { de, ate } = horarioDividido(momento, filaDe(doDia));
    const pergunta = `Fotos tiradas entre ${horaDe(de)} e ${horaDe(ate)}`;
    const escolha = escolhaDasFotos(momento, doDia);
    const { decide, frases } = escolha;
    if (!decide) return { tipo: "frases", frases };
    return { tipo: "escolha", pergunta, fila: nomesDosOutros(escolha), lado: momento.nome, frases };
  }
  const frases = trechosDasFotos({ de: momento.inicio, ate: momento.fim }, doDia)
    .filter((t) => t.doLado !== null)
    .map((t) => fraseDoTrecho(t, []));
  return frases.length > 0 ? { tipo: "frases", frases } : null;
}

// Embaixo das horas.
export function fraseDaDuracao({ dia, momentos, aberto }: CenaDoDia): string {
  if (aberto === null) return "";
  const { inicio, fim } = aberto.campos;
  const momento = momentos.find((m) => m.id === aberto.quem);
  const fila = filaDe(momentos).filter((m) => m.dia === dia.data);
  const { duracao, madrugada } = momento
    ? previaDaEdicao(momento, inicio, fim)
    : previaDoNovo(dia.data, fila, inicio, fim);
  if (duracao === null) return madrugada ?? "";
  return madrugada === null
    ? `Duração: ${duracao}`
    : `Duração: ${duracao}. ${madrugada}`;
}

// O resumo diz o que está no banco, e não o que está sendo digitado.
export interface ResumoDoDia {
  titulo: string;
  // null no dia sem momento
  pontas: string | null;
  // os dois são o texto de um link que leva ao lugar na lista
  vagos: string | null;
  cruzados: string | null;
}

// O pré-retiro não é "Dia N": o título dele diz o dia da semana, que é o nome público
// dos outros dias.
const diaDaSemana = (dia: DiaDoRetiro) => nomePublicoDoDia({ ...dia, ordinal: "dia-1" });

export function resumoDoDia(dia: DiaDoRetiro, momentos: MomentoGravado[]): ResumoDoDia {
  const diaEMes = dataSemSemanaPtBr(dia.data).replace(/ de \d+$/, "");
  const nome = dia.ordinal === "pre" ? diaDaSemana(dia) : dia.rotulo;
  const titulo = `${nome}, ${diaEMes}`;
  const doDia = ordenarDoDia(momentos, dia.data);
  if (doDia.length === 0) return { titulo, pontas: null, vagos: null, cruzados: null };

  const quantos = doDia.length === 1 ? "1 momento" : `${doDia.length} momentos`;
  const fim = doDia.reduce((ate, m) => (m.fim > ate ? m.fim : ate), "");
  const avisos = calcularAvisos(filaDe(doDia));
  const vagos = avisos.filter((a) => a.tipo === "buraco").length;
  const pares = avisos.length - vagos;
  return {
    titulo,
    pontas: `${quantos}, ${dasHoras(horaDe(doDia[0].inicio))} ${asHoras(horaDe(fim))}.`,
    vagos: vagos === 0 ? null : vagos === 1 ? "1 horário vago" : `${vagos} horários vagos`,
    cruzados:
      pares === 0
        ? null
        : pares === 1
          ? "2 momentos se cruzam"
          : `${pares} pares de momentos se cruzam`,
  };
}
