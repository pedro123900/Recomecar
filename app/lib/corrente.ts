// Cronograma em corrente (decisões do Pedro de 17 e 18/12/2026). Única fonte
// das contas do construtor: a rota lê os momentos, chama uma função daqui,
// grava o resultado num db.batch e roda o re-tag. A tela usa as mesmas
// funções para a duração ao digitar e para as prévias dos modais.
//
// Datas e horas no formato canônico da migration 0001 ('YYYY-MM-DD HH:MM:SS',
// hora de parede, comparação lexicográfica).

import {
  type Aviso,
  adicionarDias,
  milissegundosEntre,
  minutosEntre,
  somarMilissegundos,
} from "./cronograma";

export function formatarDuracao(minutos: number): string {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  if (resto === 0) return `${horas} h`;
  return `${horas} h ${resto} min`;
}

// A pessoa digita só a hora. Entre a data do dia lógico e o dia seguinte no
// calendário, o momento NOVO fica na que cai dentro do intervalo do dia (do
// início do primeiro momento ao maior fim); se nenhuma cai, na mais perto do
// intervalo; em dia vazio, na data do dia lógico.
export function resolverInicioNovo(
  diaLogico: string,
  momentosDoDia: { inicio: string; fim: string }[],
  hora: string,
): string {
  const noDia = `${diaLogico} ${hora}:00`;
  if (momentosDoDia.length === 0) return noDia;
  const noSeguinte = `${adicionarDias(diaLogico, 1)} ${hora}:00`;

  let abre = momentosDoDia[0].inicio;
  let fecha = momentosDoDia[0].fim;
  for (const m of momentosDoDia) {
    if (m.inicio < abre) abre = m.inicio;
    if (m.fim > fecha) fecha = m.fim;
  }
  const distancia = (candidato: string) => {
    if (candidato < abre) return minutosEntre(candidato, abre);
    if (candidato > fecha) return minutosEntre(fecha, candidato);
    return 0;
  };
  return distancia(noSeguinte) < distancia(noDia) ? noSeguinte : noDia;
}

// Momento EDITADO: entre as duas datas, vale a mais perto do início que ele
// tinha. Editar é deslocar um momento que já existe, então 23:50 que vira
// 00:10 anda vinte minutos, não volta quase um dia.
export function resolverInicioEditado(
  diaLogico: string,
  inicioAntigo: string,
  hora: string,
): string {
  const noDia = `${diaLogico} ${hora}:00`;
  const noSeguinte = `${adicionarDias(diaLogico, 1)} ${hora}:00`;
  const distancia = (candidato: string) =>
    Math.abs(minutosEntre(inicioAntigo, candidato));
  return distancia(noSeguinte) < distancia(noDia) ? noSeguinte : noDia;
}

// O fim é a primeira ocorrência da hora a partir do início: hora menor que a
// do início vira o dia seguinte. Hora igual devolve o próprio início, e
// erroDeJanela recusa.
export function resolverFim(inicio: string, hora: string): string {
  const data = inicio.slice(0, 10);
  const candidato = `${data} ${hora}:00`;
  return candidato < inicio ? `${adicionarDias(data, 1)} ${hora}:00` : candidato;
}

// 'YYYY-MM-DD HH:MM:SS' => 'HH:MM'
export function horaDe(datetime: string): string {
  return datetime.slice(11, 16);
}

// "às 10:40", mas "à 01:10": a hora 01 é singular.
function asHoras(hora: string): string {
  return `${hora.startsWith("01") ? "à" : "às"} ${hora}`;
}

function dasHoras(hora: string): string {
  return `${hora.startsWith("01") ? "da" : "das"} ${hora}`;
}

// Virada da meia-noite só até este tamanho (Pedro, 18/12/2026). Acima disso é
// quase sempre o fim que ficou sem corrigir: quem muda só o início de um
// momento de 20:00 a 20:10 para 20:40 salvaria um momento de 23 h 30 min, e o
// resto do dia andaria um dia inteiro.
const LIMITE_DA_VIRADA_MIN = 12 * 60;

// O fato da virada longa demais, ou null se a janela vale. Sozinho, para o
// formulário e o desfazer dizerem a mesma coisa.
// O limite é comparado sem arredondar: janela com segundos (o construtor não
// grava, mas o banco aceita) não passa por estar alguns segundos acima.
function viradaLonga(nome: string, inicio: string, fim: string): string | null {
  const virou = fim.slice(0, 10) !== inicio.slice(0, 10);
  const passou =
    milissegundosEntre(inicio, fim) > LIMITE_DA_VIRADA_MIN * 60000;
  if (!virou || !passou) return null;
  return `${nome} ficaria com ${formatarDuracao(minutosEntre(inicio, fim))}, ${dasHoras(horaDe(inicio))} ${asHoras(horaDe(fim))} do dia seguinte.`;
}

// O motivo da recusa para um início e um fim já resolvidos, ou null se valem.
// Os planos põem "Nada foi salvo." na frente.
export function erroDeJanela(
  nome: string,
  inicio: string,
  fim: string,
): string | null {
  if (inicio === fim) {
    return `${nome} está com início e fim iguais, ${horaDe(inicio)}.`;
  }
  const longa = viradaLonga(nome, inicio, fim);
  return longa === null ? null : `${longa} Corrija o fim.`;
}

export interface MomentoCorrente {
  id: number;
  nome: string;
  dia: string;
  inicio: string;
  fim: string;
}

// Horário novo de um momento que a operação mexeu sem a pessoa ter tocado nele.
export interface MudancaHorario {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

// O que mudou além do próprio momento, para o aviso depois de salvar:
// `terminam` são os momentos que passaram a terminar em outra hora, `andaram`
// é quantos seguintes se deslocaram e `minutos` é o deslocamento, com sinal
// (positivo anda para frente, negativo volta).
export interface ResumoCorrente {
  terminam: { nome: string; fim: string }[];
  andaram: number;
  minutos: number;
}

// Cada recusa sai dos planos com um tipo fixo junto do texto (Pedro,
// 19/12/2026): a tela decide onde mostrá-la pelo tipo, nunca pelo texto, que
// pode mudar.
//  - formulario: nome ou hora faltando ou fora do formato (a rota confere)
//  - janela: início e fim iguais, ou virada da meia-noite longa demais
//  - ordem: início novo igual ou anterior ao início do momento anterior
//  - corrente: um momento que a corrente moveria ficaria fora das travas
//  - confirmacao-velha: o cronograma mudou depois da confirmação (a rota)
//  - momento-sumiu: o momento não está mais no cronograma
//  - dia-fora: o dia não está mais nas datas do retiro
//  - desfazer: o desfazer foi recusado
export type TipoRecusa =
  | "formulario"
  | "janela"
  | "ordem"
  | "corrente"
  | "confirmacao-velha"
  | "momento-sumiu"
  | "dia-fora"
  | "desfazer";

export interface Recusa {
  ok: false;
  erro: string;
  tipo: TipoRecusa;
}

function recusar(tipo: TipoRecusa, erro: string): Recusa {
  return { ok: false, erro, tipo };
}

// Onde a tela mostra a recusa: logo abaixo da linha do momento que a pessoa
// tentou salvar ou excluir (o id), logo abaixo do formulário "Novo momento"
// ("novo") ou no topo, junto do aviso, quando não é de uma linha: desfazer,
// momento que saiu do cronograma, dia fora das datas do retiro.
export function lugarDaRecusa(
  intent: string | null,
  id: number,
  tipo: TipoRecusa,
): "topo" | "novo" | number {
  if (tipo === "momento-sumiu" || tipo === "dia-fora" || tipo === "desfazer") {
    return "topo";
  }
  if (intent === "adicionar") return "novo";
  if ((intent === "editar" || intent === "excluir") && ehId(id)) return id;
  return "topo";
}

// Onde a tela mostra o aviso de uma ação salva, com o botão "Desfazer"
// (Pedro, 19/12/2026): a mesma regra das recusas, com quem o causou. Edição,
// logo abaixo da linha salva (o id); momento novo, logo abaixo do formulário
// "Novo momento"; exclusão, no lugar da linha que saiu, logo depois do momento
// anterior do mesmo dia lógico (null: no começo da tabela). O topo fica para
// o que não tem lugar.
export type LugarDoAviso = "topo" | "novo" | number | { depoisDe: number | null };

export function lugarDoAviso(
  intent: string | null,
  id: number,
  // os momentos como estavam antes da ação
  momentos: { id: number; inicio: string; dia?: string }[],
): LugarDoAviso {
  if (intent === "adicionar") return "novo";
  if (!ehId(id)) return "topo";
  if (intent === "editar") return id;
  if (intent !== "excluir") return "topo";
  const alvo = momentos.find((x) => x.id === id);
  if (alvo === undefined) return "topo";
  const doDia = momentos
    .filter((x) => x.dia === alvo.dia)
    .sort((a, b) =>
      a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id,
    );
  const posicao = doDia.findIndex((x) => x.id === id);
  return { depoisDe: posicao > 0 ? doDia[posicao - 1].id : null };
}

// O aviso do desfazer fica onde estava o aviso da ação desfeita. O lugar sai
// do próprio retrato do desfazer, que o servidor já conferiu: o navegador não
// manda lugar nenhum.
export function lugarDoAvisoDesfeito(desfazer: Desfazer): LugarDoAviso {
  const intent = {
    edicao: "editar",
    insercao: "adicionar",
    exclusao: "excluir",
  }[desfazer.tipo];
  return lugarDoAviso(intent, desfazer.id, desfazer.antes);
}

export type PlanoEdicao =
  | Recusa
  | {
      ok: true;
      inicio: string;
      fim: string;
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
    };

// Momentos de um dia lógico na ordem da corrente: por início, com o id
// desempatando para a ordem não depender de quem chama.
function ordenarDoDia(
  momentos: MomentoCorrente[],
  dia: string,
): MomentoCorrente[] {
  return momentos
    .filter((x) => x.dia === dia)
    .sort((a, b) =>
      a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id,
    );
}

// Desloca em milissegundos (achado do CodeRabbit no PR #14): com janela
// gravada com segundos, deslocar em minutos arredondados deixaria o seguinte
// até 30 s fora do fim do anterior. Só o resumo do aviso fica em minutos.
function deslocar(momento: MomentoCorrente, ms: number): MudancaHorario {
  return {
    id: momento.id,
    nome: momento.nome,
    inicio: somarMilissegundos(momento.inicio, ms),
    fim: somarMilissegundos(momento.fim, ms),
  };
}

// Toda recusa do salvar começa com "Nada foi salvo." (Pedro, 19/12/2026). As
// do desfazer começam com "Nada foi desfeito.".
function naoSalvou(motivo: string): string {
  return `Nada foi salvo. ${motivo}`;
}

export const ERRO_MOMENTO_SUMIU = naoSalvou(
  "Esse momento não está mais no cronograma. A lista mostra o cronograma de agora.",
);

export const ERRO_DIA_SUMIU = naoSalvou(
  "Esse dia não está mais nas datas do retiro. As abas mostram os dias de agora.",
);

// A confirmação (modal de choque ou de exclusão) mostrou um plano, e o
// cronograma mudou em outra aba antes de ela ser enviada.
export const ERRO_CONFIRMACAO_VELHA = naoSalvou(
  "O cronograma não está mais como a confirmação mostrou. A lista mostra o cronograma de agora.",
);

// As travas do formulário, para uma janela que não foi digitada: o início cai
// na data do dia lógico ou na seguinte, e virada da meia-noite só até 12 h.
// Devolve o fato da primeira janela que fica de fora, ou null se todas valem.
function foraDasTravas(
  dia: string,
  janelas: { nome: string; inicio: string; fim: string }[],
): string | null {
  for (const x of janelas) {
    const data = x.inicio.slice(0, 10);
    if (data !== dia && data !== adicionarDias(dia, 1)) {
      return `${x.nome} começaria em ${diaMes(x.inicio)}, fora deste dia.`;
    }
    const longa = viradaLonga(x.nome, x.inicio, x.fim);
    if (longa !== null) return longa;
  }
  return null;
}

// A corrente não grava janela que o formulário recusaria: um momento que ela
// cortou, esticou ou deslocou para fora das travas ficaria sem poder ser salvo
// de novo, e o desfazer se recusaria a trazê-lo de volta. A recusa diz qual
// momento ficaria de fora.
function recusaDaCorrente(
  dia: string,
  mudancas: MudancaHorario[],
): Recusa | null {
  const fato = foraDasTravas(dia, mudancas);
  return fato === null ? null : recusar("corrente", naoSalvou(fato));
}

// Editar o horário de um momento.
//  - Início: o anterior passa a terminar no início novo só quando os dois
//    estavam colados (fim de um igual ao início do outro) ou quando iam se
//    cruzar. O site nunca preenche sozinho um buraco que já existe.
//  - Fim: os seguintes do mesmo dia lógico andam junto (fim novo menos fim
//    antigo), cada um mantendo a duração. A tela nunca pergunta: sempre andam.
//  - Início igual ou anterior ao início do momento anterior é recusado:
//    trocar a ordem é o arrastar, da parte 2.
export function planejarEdicao(
  momentos: MomentoCorrente[],
  edicao: { id: number; horaInicio: string; horaFim: string },
): PlanoEdicao {
  const alvo = momentos.find((x) => x.id === edicao.id);
  if (!alvo) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const doDia = ordenarDoDia(momentos, alvo.dia);
  const posicao = doDia.findIndex((x) => x.id === alvo.id);
  const anterior = posicao > 0 ? doDia[posicao - 1] : null;
  const seguintes = doDia.slice(posicao + 1);

  const inicio = resolverInicioEditado(alvo.dia, alvo.inicio, edicao.horaInicio);
  const fim = resolverFim(inicio, edicao.horaFim);
  const erro = erroDeJanela(alvo.nome, inicio, fim);
  if (erro) return recusar("janela", naoSalvou(erro));

  const mudancas: MudancaHorario[] = [];
  const terminam: ResumoCorrente["terminam"] = [];
  if (anterior && inicio !== alvo.inicio) {
    if (inicio <= anterior.inicio) {
      return recusar(
        "ordem",
        naoSalvou(
          `${alvo.nome} não pode começar ${asHoras(horaDe(inicio))}: ${anterior.nome}, o momento anterior, começa ${asHoras(horaDe(anterior.inicio))}.`,
        ),
      );
    }
    const estavamColados = anterior.fim === alvo.inicio;
    const iamSeCruzar = inicio < anterior.fim;
    if (estavamColados || iamSeCruzar) {
      mudancas.push({ ...deslocar(anterior, 0), fim: inicio });
      terminam.push({ nome: anterior.nome, fim: inicio });
    }
  }

  const ms = milissegundosEntre(alvo.fim, fim);
  if (ms !== 0) {
    for (const seguinte of seguintes) mudancas.push(deslocar(seguinte, ms));
  }
  const recusa = recusaDaCorrente(alvo.dia, mudancas);
  if (recusa !== null) return recusa;

  return {
    ok: true,
    inicio,
    fim,
    mudancas,
    resumo: {
      terminam,
      andaram: ms === 0 ? 0 : seguintes.length,
      minutos: minutosEntre(alvo.fim, fim),
    },
  };
}

// O que o modal de choque mostra antes da confirmação. Sai do mesmo plano que
// grava, para a tela dizer exatamente o que vai acontecer.
export interface PreviaChoque {
  novo: { nome: string; inicio: string; fim: string };
  // momentos em cujo horário o novo cai
  cruzados: { nome: string; inicio: string; fim: string }[];
  // quem passa a terminar no início do novo, com a duração que sobra
  cortados: { nome: string; fim: string; minutos: number }[];
  // seguintes que andam, com o início novo de cada um, na ordem do dia
  seguintes: { nome: string; inicio: string }[];
  minutos: number;
  // o seguinte que fica na hora dele, quando o novo termina exatamente ali
  continua: { nome: string; inicio: string } | null;
  // intervalo que fica sem momento, quando o novo termina antes do seguinte
  buraco: { de: string; ate: string } | null;
  // fim do dia passando do primeiro momento do dia lógico seguinte
  entreDias: {
    ultimo: { nome: string; fim: string; novo: boolean };
    primeiro: { nome: string; inicio: string; dia: string };
  } | null;
}

export type PlanoInsercao =
  | Recusa
  | {
      ok: true;
      inicio: string;
      fim: string;
      choque: boolean;
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
      previa: PreviaChoque | null;
    };

// Momento novo: entra pela hora de início, na posição dele no dia.
//  - Sem choque (não cai no horário de nenhum momento): entra e nada mais
//    muda. Buraco antes ou depois dele fica.
//  - Com choque, a resposta "Um depois do outro": quem estava em andamento no
//    início do novo passa a terminar ali, e os que começam do início do novo
//    em diante andam o quanto o novo passa do início do primeiro deles. Se o
//    novo termina antes, ninguém anda e o intervalo fica sem momento.
// O plano de choque só é gravado depois da confirmação (decidirInsercao).
export function planejarInsercao(
  momentos: MomentoCorrente[],
  dias: string[],
  novo: { dia: string; nome: string; horaInicio: string; horaFim: string },
): PlanoInsercao {
  // As datas do retiro podem ter mudado em outra aba: momento em dia que não
  // é dia lógico ficaria fora de todas as abas.
  if (!dias.includes(novo.dia)) return recusar("dia-fora", ERRO_DIA_SUMIU);
  const doDia = ordenarDoDia(momentos, novo.dia);
  const inicio = resolverInicioNovo(novo.dia, doDia, novo.horaInicio);
  const fim = resolverFim(inicio, novo.horaFim);
  const erro = erroDeJanela(novo.nome, inicio, fim);
  if (erro) return recusar("janela", naoSalvou(erro));

  const cruzados = doDia.filter((x) => x.inicio < fim && x.fim > inicio);
  if (cruzados.length === 0) {
    return {
      ok: true,
      inicio,
      fim,
      choque: false,
      mudancas: [],
      resumo: { terminam: [], andaram: 0, minutos: 0 },
      previa: null,
    };
  }

  const emAndamento = doDia.filter((x) => x.inicio < inicio && x.fim > inicio);
  const seguintes = doDia.filter((x) => x.inicio >= inicio);
  const passa =
    seguintes.length > 0 ? milissegundosEntre(seguintes[0].inicio, fim) : 0;
  const minutos = passa > 0 ? minutosEntre(seguintes[0].inicio, fim) : 0;

  const cortes: MudancaHorario[] = emAndamento.map((x) => ({
    id: x.id,
    nome: x.nome,
    inicio: x.inicio,
    fim: inicio,
  }));
  const deslocados = passa > 0 ? seguintes.map((x) => deslocar(x, passa)) : [];
  const mudancas = [...cortes, ...deslocados];
  const recusa = recusaDaCorrente(novo.dia, mudancas);
  if (recusa !== null) return recusa;

  return {
    ok: true,
    inicio,
    fim,
    choque: true,
    mudancas,
    resumo: {
      terminam: cortes.map((x) => ({ nome: x.nome, fim: x.fim })),
      andaram: deslocados.length,
      minutos,
    },
    previa: {
      novo: { nome: novo.nome, inicio, fim },
      cruzados: cruzados.map((x) => ({ nome: x.nome, inicio: x.inicio, fim: x.fim })),
      cortados: cortes.map((x) => ({
        nome: x.nome,
        fim: x.fim,
        minutos: minutosEntre(x.inicio, x.fim),
      })),
      seguintes: deslocados.map((x) => ({ nome: x.nome, inicio: x.inicio })),
      minutos,
      continua:
        seguintes.length > 0 && passa === 0
          ? { nome: seguintes[0].nome, inicio: seguintes[0].inicio }
          : null,
      buraco:
        seguintes.length > 0 && passa < 0
          ? { de: fim, ate: seguintes[0].inicio }
          : null,
      entreDias: fimDoDiaPassaDoSeguinte(momentos, dias, novo.dia, doDia, mudancas, {
        nome: novo.nome,
        fim,
      }),
    },
  };
}

// Depois da inserção, o maior fim do dia passa do primeiro momento do próximo
// dia lógico que tem momentos? Só conta quando quem passa é o momento novo ou
// um momento que a inserção moveu: sobreposição que já existia é assunto do
// aviso fixo da tela, não deste modal.
function fimDoDiaPassaDoSeguinte(
  momentos: MomentoCorrente[],
  dias: string[],
  dia: string,
  doDia: MomentoCorrente[],
  mudancas: MudancaHorario[],
  novo: { nome: string; fim: string },
): PreviaChoque["entreDias"] {
  const proximoDia = [...dias]
    .sort()
    .find((d) => d > dia && momentos.some((x) => x.dia === d));
  if (!proximoDia) return null;
  const primeiro = ordenarDoDia(momentos, proximoDia)[0];

  let ultimo = { nome: novo.nome, fim: novo.fim, novo: true, mexido: true };
  for (const x of doDia) {
    const mudanca = mudancas.find((y) => y.id === x.id);
    const fim = mudanca ? mudanca.fim : x.fim;
    if (fim > ultimo.fim) {
      ultimo = { nome: x.nome, fim, novo: false, mexido: fim !== x.fim };
    }
  }
  if (!ultimo.mexido || ultimo.fim <= primeiro.inicio) return null;
  return {
    ultimo: { nome: ultimo.nome, fim: ultimo.fim, novo: ultimo.novo },
    primeiro: { nome: primeiro.nome, inicio: primeiro.inicio, dia: proximoDia },
  };
}

// Marca do que o modal mostrou: os horários que seriam gravados e tudo o que
// o modal diz (nomes, horas e o aviso entre os dias, que estão na prévia). A
// confirmação devolve essa marca, e o servidor só grava se o plano de agora
// for o mesmo.
export function assinaturaDaInsercao(
  plano: Extract<PlanoInsercao, { ok: true }>,
): string {
  return JSON.stringify([
    plano.inicio,
    plano.fim,
    plano.mudancas.map((x) => [x.id, x.inicio, x.fim]),
    plano.previa,
  ]);
}

// Sem choque e sem modal antes, grava. Com choque, só grava a confirmação do
// plano que o modal mostrou; se o cronograma mudou no meio, o modal reabre com
// os fatos de agora. Se o choque sumiu depois de o modal aparecer, não há o que
// reabrir, e gravar seria gravar um plano que a pessoa não viu: recusa.
export function decidirInsercao(
  plano: Extract<PlanoInsercao, { ok: true }>,
  resposta: string | null,
  previaVista: string | null,
): "gravar" | "perguntar" | "recusar" {
  const confere = previaVista === assinaturaDaInsercao(plano);
  if (!plano.choque) {
    return previaVista === null || confere ? "gravar" : "recusar";
  }
  return resposta === "sequencia" && confere ? "gravar" : "perguntar";
}

export type PlanoExclusao =
  | Recusa
  | {
      ok: true;
      alvo: { nome: string; inicio: string; fim: string };
      mudancas: MudancaHorario[];
      resumo: ResumoCorrente;
    };

// Excluir um momento (Pedro, 18/12/2026): os seguintes do mesmo dia lógico
// voltam a duração do excluído, e o anterior não muda. Buraco que existia
// depois dele fica do mesmo tamanho.
export function planejarExclusao(
  momentos: MomentoCorrente[],
  id: number,
): PlanoExclusao {
  const alvo = momentos.find((x) => x.id === id);
  if (!alvo) return recusar("momento-sumiu", ERRO_MOMENTO_SUMIU);
  const doDia = ordenarDoDia(momentos, alvo.dia);
  const seguintes = doDia.slice(doDia.findIndex((x) => x.id === id) + 1);
  const ms = -milissegundosEntre(alvo.inicio, alvo.fim);
  const minutos = seguintes.length > 0 ? -minutosEntre(alvo.inicio, alvo.fim) : 0;
  const mudancas = seguintes.map((x) => deslocar(x, ms));
  const recusa = recusaDaCorrente(alvo.dia, mudancas);
  if (recusa !== null) return recusa;
  return {
    ok: true,
    alvo: { nome: alvo.nome, inicio: alvo.inicio, fim: alvo.fim },
    mudancas,
    resumo: { terminam: [], andaram: seguintes.length, minutos },
  };
}

// Marca do que a confirmação de exclusão mostrou: o momento que sai e os
// horários novos dos seguintes, com os nomes. A confirmação devolve essa
// marca, e o servidor só exclui se o plano de agora for o mesmo.
// As fotos colocadas à mão no momento entram na marca: a confirmação diz
// quantas passam para o dia, e se alguém subir mais uma com o modal aberto a
// exclusão é recusada como qualquer confirmação velha.
export function assinaturaDaExclusao(
  plano: Extract<PlanoExclusao, { ok: true }>,
  aMao: FotosAMao | null = null,
): string {
  const { alvo, mudancas } = plano;
  const partes: unknown[] = [
    [alvo.nome, alvo.inicio, alvo.fim],
    mudancas.map((x) => [x.id, x.nome, x.inicio, x.fim]),
  ];
  if (aMao && aMao.fotos + aMao.videos > 0) {
    partes.push([aMao.fotos, aMao.videos, aMao.dias]);
  }
  return JSON.stringify(partes);
}

// Excluir desloca os seguintes, então só vale com a confirmação do plano de
// agora. Envio sem a marca não passou pela confirmação.
export function decidirExclusao(
  plano: Extract<PlanoExclusao, { ok: true }>,
  previaVista: string | null,
  aMao: FotosAMao | null = null,
): "gravar" | "recusar" {
  return previaVista === assinaturaDaExclusao(plano, aMao) ? "gravar" : "recusar";
}

// Desfazer (Pedro, 18/12/2026): a última ação salva volta ao que era, pelo
// botão do aviso. Não há histórico no banco: o aviso carrega o retrato do dia
// lógico antes e depois da ação, e o servidor só desfaz se o dia de agora for
// exatamente o que a ação deixou.

export interface MomentoGravado extends MomentoCorrente {
  musica: string | null;
}

export interface RetratoMomento {
  id: number;
  nome: string;
  musica: string | null;
  inicio: string;
  fim: string;
}

export interface Desfazer {
  tipo: "edicao" | "insercao" | "exclusao";
  // o momento editado, o que entrou ou o que saiu
  id: number;
  dia: string;
  antes: RetratoMomento[];
  depois: RetratoMomento[];
}

function retratar(momentos: MomentoGravado[], dia: string): RetratoMomento[] {
  return momentos
    .filter((x) => x.dia === dia)
    .map((x) => ({
      id: x.id,
      nome: x.nome,
      musica: x.musica,
      inicio: x.inicio,
      fim: x.fim,
    }))
    .sort((a, b) => a.id - b.id);
}

function mesmoRetrato(a: RetratoMomento, b: RetratoMomento): boolean {
  return (
    a.id === b.id &&
    a.nome === b.nome &&
    a.musica === b.musica &&
    a.inicio === b.inicio &&
    a.fim === b.fim
  );
}

function mesmosRetratos(a: RetratoMomento[], b: RetratoMomento[]): boolean {
  return a.length === b.length && a.every((x, i) => mesmoRetrato(x, b[i]));
}

// O desfazer de uma ação que a rota acabou de gravar: `momentos` é o que havia
// antes, `acao` é o momento como a ação o deixou e `mudancas` são os horários
// que a corrente moveu. Devolve null quando a ação não mudou nada.
export function registrarDesfazer(
  momentos: MomentoGravado[],
  acao:
    | ({ tipo: "edicao" } & RetratoMomento)
    | ({ tipo: "insercao"; dia: string } & RetratoMomento)
    | { tipo: "exclusao"; id: number },
  mudancas: MudancaHorario[],
): Desfazer | null {
  const dia =
    acao.tipo === "insercao"
      ? acao.dia
      : momentos.find((x) => x.id === acao.id)?.dia;
  if (dia === undefined) return null;

  const antes = retratar(momentos, dia);
  const depois = antes
    .filter((x) => x.id !== acao.id)
    .map((x) => {
      const mudanca = mudancas.find((y) => y.id === x.id);
      return mudanca ? { ...x, inicio: mudanca.inicio, fim: mudanca.fim } : x;
    });
  if (acao.tipo !== "exclusao") {
    depois.push({
      id: acao.id,
      nome: acao.nome,
      musica: acao.musica,
      inicio: acao.inicio,
      fim: acao.fim,
    });
    depois.sort((a, b) => a.id - b.id);
  }
  if (mesmosRetratos(antes, depois)) return null;
  return { tipo: acao.tipo, id: acao.id, dia, antes, depois };
}

function ehId(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isInteger(valor) && valor > 0;
}

// 'YYYY-MM-DD HH:MM:SS' de uma data e hora que existem.
function ehDatetime(valor: unknown): valor is string {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(valor)
  ) {
    return false;
  }
  const ms = Date.parse(`${valor.replace(" ", "T")}Z`);
  return (
    !Number.isNaN(ms) &&
    new Date(ms).toISOString().slice(0, 19).replace("T", " ") === valor
  );
}

function lerRetratos(lista: unknown): RetratoMomento[] | null {
  if (!Array.isArray(lista)) return null;
  const retratos: RetratoMomento[] = [];
  for (const item of lista) {
    if (typeof item !== "object" || item === null) return null;
    const { id, nome, musica, inicio, fim } = item as Record<string, unknown>;
    if (
      !ehId(id) ||
      typeof nome !== "string" ||
      nome.trim() === "" ||
      (musica !== null && typeof musica !== "string") ||
      !ehDatetime(inicio) ||
      !ehDatetime(fim) ||
      inicio >= fim ||
      retratos.some((x) => x.id === id)
    ) {
      return null;
    }
    retratos.push({ id, nome, musica, inicio, fim });
  }
  return retratos.sort((a, b) => a.id - b.id);
}

// O desfazer volta do navegador como texto de um campo escondido, e é tratado
// como qualquer entrada de formulário: formatos válidos, início antes do fim
// e a forma de uma ação só (os mesmos momentos antes e depois, fora o que
// entrou ou saiu). Qualquer coisa fora disso devolve null, e nada é gravado.
// Que os momentos são deste retiro e deste dia, quem garante é
// planejarDesfazer, ao comparar o `depois` com o banco.
export function lerDesfazer(texto: string | null): Desfazer | null {
  if (texto === null) return null;
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof bruto !== "object" || bruto === null) return null;
  const campos = bruto as Record<string, unknown>;
  const { tipo, id, dia } = campos;
  if (tipo !== "edicao" && tipo !== "insercao" && tipo !== "exclusao") {
    return null;
  }
  if (!ehId(id) || typeof dia !== "string" || !ehDatetime(`${dia} 00:00:00`)) {
    return null;
  }
  const antes = lerRetratos(campos.antes);
  const depois = lerRetratos(campos.depois);
  if (antes === null || depois === null) return null;

  const outros = (lista: RetratoMomento[]) =>
    lista
      .filter((x) => x.id !== id)
      .map((x) => x.id)
      .join(",");
  if (outros(antes) !== outros(depois)) return null;
  if (antes.some((x) => x.id === id) !== (tipo !== "insercao")) return null;
  if (depois.some((x) => x.id === id) !== (tipo !== "exclusao")) return null;
  if (mesmosRetratos(antes, depois)) return null;
  return { tipo, id, dia, antes, depois };
}

export const ERRO_DESFAZER =
  "Nada foi desfeito. O cronograma mudou depois desse aviso.";

export type PlanoDesfazer =
  | Recusa
  | {
      ok: true;
      dia: string;
      // o momento que a ação tinha inserido
      excluir: number | null;
      // o momento que a ação tinha excluído; volta com id novo
      inserir: Omit<RetratoMomento, "id"> | null;
      // só os momentos que a ação mudou, como eram antes
      atualizar: RetratoMomento[];
      aviso: string;
    };

// O `antes` vem do navegador, e conferir o `depois` com o banco não diz nada
// sobre ele. Aqui a ação é refeita a partir do `antes`, com as mesmas funções
// que gravam: só vale o desfazer cujo `antes` leva, por uma ação do
// construtor, exatamente ao `depois`. Isso prende ao banco tudo o que a ação
// não tocou: nome, música e duração dos outros momentos do dia.
//
// Limite conhecido: o desfazer confere o estado do dia e as travas do
// formulário (travaDoQueVolta), mas não é assinado. O que a própria ação
// mudou não tem como ser conferido sem guardar ou assinar o desfazer no
// servidor, e não há migration nem segredo para isso. Dentro das travas, um
// envio montado à mão, por quem já entra no admin, ainda escolhe o momento que
// "volta" de uma exclusão, o estado anterior do momento editado e o fim
// anterior do momento cortado por uma inserção.
function antesLevaAoDepois(desfazer: Desfazer, dias: string[]): boolean {
  const { tipo, id, dia, antes, depois } = desfazer;
  const momentos: MomentoGravado[] = antes.map((x) => ({ ...x, dia }));
  let refeito: Desfazer | null = null;
  if (tipo === "exclusao") {
    const plano = planejarExclusao(momentos, id);
    if (plano.ok) {
      refeito = registrarDesfazer(momentos, { tipo, id }, plano.mudancas);
    }
  } else {
    const alvo = depois.find((x) => x.id === id);
    if (alvo === undefined) return false;
    const horas = { horaInicio: horaDe(alvo.inicio), horaFim: horaDe(alvo.fim) };
    const plano =
      tipo === "edicao"
        ? planejarEdicao(momentos, { id, ...horas })
        : planejarInsercao(momentos, dias, { dia, nome: alvo.nome, ...horas });
    if (plano.ok && plano.inicio === alvo.inicio && plano.fim === alvo.fim) {
      refeito = registrarDesfazer(
        momentos,
        tipo === "edicao" ? { tipo, ...alvo } : { tipo, dia, ...alvo },
        plano.mudancas,
      );
    }
  }
  return refeito !== null && mesmosRetratos(refeito.depois, depois);
}

// As travas do formulário, para cada momento que o desfazer grava (Pedro,
// 19/12/2026). Sem elas, um envio montado à mão gravaria um momento em outro
// ano ou com meses de duração, e o motor daria a ele as fotos de "Geral" e da
// Preparação. A frase é própria: aqui o cronograma não mudou.
function travaDoQueVolta(
  dia: string,
  volta: { nome: string; inicio: string; fim: string }[],
): string | null {
  const fato = foraDasTravas(dia, volta);
  return fato === null ? null : `Nada foi desfeito. ${fato}`;
}

// Desfazer a criação de um momento que já recebeu foto à mão tirava o momento
// sem a confirmação que o "Excluir" mostra (Pedro, 19/12/2026). A frase diz
// quantas são e manda para o "Excluir", que conta o que acontece com elas.
// Devolve null quando não há foto à mão, e a concordância segue a de
// linhaFotosAMao.
export function recusaDesfazerComFotosAMao(
  nomeDoMomento: string,
  aMao: FotosAMao | null,
): string | null {
  if (!aMao) return null;
  const { fotos, videos } = aMao;
  if (fotos + videos === 0) return null;
  const asFotos = `${fotos} ${fotos === 1 ? "foto" : "fotos"}`;
  const osVideos = `${videos} ${videos === 1 ? "vídeo" : "vídeos"}`;
  let quem: string;
  let colocados: string;
  let comElas: string;
  if (videos === 0) {
    quem = asFotos;
    colocados = fotos === 1 ? "colocada" : "colocadas";
    comElas = fotos === 1 ? "ela" : "elas";
  } else if (fotos === 0) {
    quem = osVideos;
    colocados = videos === 1 ? "colocado" : "colocados";
    comElas = videos === 1 ? "ele" : "eles";
  } else {
    quem = `${asFotos} e ${osVideos}`;
    colocados = "colocados";
    comElas = "eles";
  }
  return (
    `Nada foi desfeito. ${nomeDoMomento} já tem ${quem} ${colocados} à mão. ` +
    `Para tirar ${nomeDoMomento}, use Excluir, que mostra o que acontece com ${comElas}.`
  );
}

// O que gravar para desfazer. Recusa se o dia lógico de agora não for
// exatamente o que a ação deixou (desfazer por cima de outra mudança
// espalharia horários velhos pelo dia), se o `antes` não for o de uma ação de
// verdade, se o que volta não passar pelas travas do formulário ou se a ação a
// desfazer for a criação de um momento que já recebeu foto à mão.
//
// `aMao` é só do momento que a ação criou: na edição não há momento a tirar, e
// na exclusão as fotos à mão já saíram para o dia.
export function planejarDesfazer(
  momentos: MomentoGravado[],
  dias: string[],
  desfazer: Desfazer | null,
  aMao: FotosAMao | null = null,
): PlanoDesfazer {
  const recusa = recusar("desfazer", ERRO_DESFAZER);
  if (desfazer === null || !dias.includes(desfazer.dia)) return recusa;
  const { tipo, id, dia, antes, depois } = desfazer;
  if (!mesmosRetratos(retratar(momentos, dia), depois)) return recusa;
  if (!antesLevaAoDepois(desfazer, dias)) return recusa;

  // Só a criação tira um momento ao ser desfeita; conferido depois do estado do
  // dia, para a frase nunca nomear um momento que já não está mais lá.
  if (tipo === "insercao") {
    const criado = depois.find((x) => x.id === id);
    const comFotos = recusaDesfazerComFotosAMao(criado?.nome ?? "", aMao);
    if (comFotos !== null) return recusar("desfazer", comFotos);
  }

  const volta = antes.find((x) => x.id === id);
  const inserir =
    tipo === "exclusao" && volta
      ? {
          nome: volta.nome,
          musica: volta.musica,
          inicio: volta.inicio,
          fim: volta.fim,
        }
      : null;
  const atualizar = antes.filter((x) => {
    const agora = depois.find((y) => y.id === x.id);
    return agora !== undefined && !mesmoRetrato(x, agora);
  });
  const trava = travaDoQueVolta(dia, [
    ...(inserir === null ? [] : [inserir]),
    ...atualizar,
  ]);
  if (trava !== null) return recusar("desfazer", trava);
  return {
    ok: true,
    dia,
    excluir: tipo === "insercao" ? id : null,
    inserir,
    atualizar,
    aviso: textoAvisoDesfeito(desfazer),
  };
}

// '2099-01-02' => '02/01'
function diaMes(data: string): string {
  return `${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

// Texto dos avisos fixos do dia (calcularAvisos, em cronograma.ts).
export function textoAvisoDoDia(aviso: Aviso): string {
  const [primeiro, segundo] = aviso.entre;
  const intervalo = `${dasHoras(horaDe(aviso.de))} ${asHoras(horaDe(aviso.ate))}`;
  return aviso.tipo === "buraco"
    ? `Sem momento ${intervalo}, entre ${primeiro} e ${segundo}.`
    : `${primeiro} e ${segundo} se cruzam ${intervalo}.`;
}

export interface AvisoEntreDias {
  ultimo: { nome: string; fim: string };
  primeiro: { nome: string; inicio: string; dia: string };
}

// A cascata não atravessa o dia lógico: quando o maior fim de um dia passa do
// primeiro momento do próximo dia lógico que tem momentos, o construtor salva
// e avisa. O aviso aparece nas abas dos dois dias.
export function avisosEntreDias(
  momentos: MomentoCorrente[],
  dias: string[],
  diaAtivo: string,
): AvisoEntreDias[] {
  const comMomentos = [...dias]
    .sort()
    .filter((d) => momentos.some((x) => x.dia === d));
  const avisos: AvisoEntreDias[] = [];
  for (let i = 0; i < comMomentos.length - 1; i++) {
    const dia = comMomentos[i];
    const proximoDia = comMomentos[i + 1];
    if (dia !== diaAtivo && proximoDia !== diaAtivo) continue;
    let ultimo = ordenarDoDia(momentos, dia)[0];
    for (const x of ordenarDoDia(momentos, dia)) {
      if (x.fim > ultimo.fim) ultimo = x;
    }
    const primeiro = ordenarDoDia(momentos, proximoDia)[0];
    if (ultimo.fim > primeiro.inicio) {
      avisos.push({
        ultimo: { nome: ultimo.nome, fim: ultimo.fim },
        primeiro: { nome: primeiro.nome, inicio: primeiro.inicio, dia: proximoDia },
      });
    }
  }
  return avisos;
}

export function textoAvisoEntreDias(aviso: AvisoEntreDias): string {
  const { ultimo, primeiro } = aviso;
  return `${ultimo.nome} termina ${asHoras(horaDe(ultimo.fim))} de ${diaMes(ultimo.fim)}, e ${primeiro.nome}, o primeiro de ${diaMes(primeiro.dia)}, começa ${asHoras(horaDe(primeiro.inicio))}.`;
}

// Frases de tela. Regra do Pedro (DESIGN.md, "Copy e microtexto"): toda frase
// traz um fato, com nome e hora, e nenhuma repete o rótulo do botão. Nome de
// momento vem sem artigo antes, e nenhum "dele" ou "dela" se refere a um
// momento (Pedro, 19/12/2026): o gênero do nome real não é conhecido.

// Aviso depois de salvar: só o que mudou além do próprio momento. Sem nada
// para contar, não há aviso.
export function textoAvisoSalvar(resumo: ResumoCorrente): string | null {
  const frases = resumo.terminam.map(
    (x) => `${x.nome} passou a terminar ${horaDe(x.fim)}.`,
  );
  if (resumo.andaram > 0) {
    const paraFrente = resumo.minutos > 0;
    const verbo =
      resumo.andaram === 1
        ? `momento ${paraFrente ? "andou" : "voltou"}`
        : `momentos ${paraFrente ? "andaram" : "voltaram"}`;
    frases.push(
      `${resumo.andaram} ${verbo} ${formatarDuracao(Math.abs(resumo.minutos))}.`,
    );
  }
  return frases.length > 0 ? frases.join(" ") : null;
}

function ficou(x: { nome: string; inicio: string; fim: string }): string {
  return `${x.nome} ficou ${dasHoras(horaDe(x.inicio))} ${asHoras(horaDe(x.fim))}.`;
}

// Aviso de uma ação gravada que mudou algo. O botão "Desfazer" mora nele,
// então a frase existe sempre. Momento novo começa com "X entrou no
// cronograma." e exclusão com "X saiu do cronograma.", e depois vem o que a
// corrente mudou (Pedro, 19/12/2026). A edição conta o que a corrente mudou
// e, quando ela não moveu ninguém, como o próprio momento ficou.
export function textoAvisoDaAcao(
  desfazer: Desfazer,
  resumo: ResumoCorrente,
): string {
  const corrente = textoAvisoSalvar(resumo);
  const { tipo, id, antes, depois } = desfazer;
  const alvo = (tipo === "exclusao" ? antes : depois).find((x) => x.id === id);
  if (alvo === undefined) return corrente ?? "";
  if (tipo === "edicao") return corrente ?? ficou(alvo);
  const frase =
    tipo === "insercao"
      ? `${alvo.nome} entrou no cronograma.`
      : `${alvo.nome} saiu do cronograma.`;
  return corrente === null ? frase : `${frase} ${corrente}`;
}

// O que o desfazer muda nos outros momentos, na forma do aviso de salvar: quem
// volta a terminar na hora antiga e quantos andam de volta.
function resumoDaVolta({ id, antes, depois }: Desfazer): ResumoCorrente {
  const terminam: ResumoCorrente["terminam"] = [];
  let andaram = 0;
  let minutos = 0;
  const naOrdem = [...antes].sort((a, b) =>
    a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : a.id - b.id,
  );
  for (const era of naOrdem) {
    const agora = depois.find((x) => x.id === era.id);
    if (era.id === id || agora === undefined) continue;
    if (era.inicio === agora.inicio) {
      if (era.fim !== agora.fim) terminam.push({ nome: era.nome, fim: era.fim });
    } else {
      if (andaram === 0) minutos = minutosEntre(agora.inicio, era.inicio);
      andaram++;
    }
  }
  return { terminam, andaram, minutos };
}

// Aviso depois de desfazer: as frases do aviso de salvar, no sentido
// contrário, com o momento que saiu ou voltou na frente.
function textoAvisoDesfeito(desfazer: Desfazer): string {
  const { tipo, id, antes, depois } = desfazer;
  const frases: string[] = [];
  const saiu = tipo === "insercao" ? depois.find((x) => x.id === id) : undefined;
  if (saiu) frases.push(`${saiu.nome} saiu do cronograma.`);
  const era = antes.find((x) => x.id === id);
  if (tipo === "exclusao" && era) {
    frases.push(`${era.nome} voltou para o cronograma.`);
  }
  const corrente = textoAvisoSalvar(resumoDaVolta(desfazer));
  if (corrente !== null) frases.push(corrente);
  if (frases.length === 0 && era) frases.push(ficou(era));
  return frases.join(" ");
}

// "A", "A e B", "A, B e C"
function listarNomes(nomes: string[]): string {
  if (nomes.length <= 1) return nomes.join("");
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

function maiuscula(frase: string): string {
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

// Modal de choque do momento novo: o fato no título e, em cada linha, o que
// "Colocar um depois do outro" muda.
export function textoModalChoque(previa: PreviaChoque): {
  titulo: string;
  linhas: string[];
} {
  const { novo, cruzados, cortados, seguintes, continua, buraco, entreDias } =
    previa;
  const onde =
    cruzados.length === 1
      ? `${cruzados[0].nome} (${horaDe(cruzados[0].inicio)} a ${horaDe(cruzados[0].fim)})`
      : listarNomes(cruzados.map((x) => x.nome));
  const titulo = `${novo.nome} (${horaDe(novo.inicio)} a ${horaDe(novo.fim)}) cai no horário de ${onde}.`;

  const linhas = cortados.map(
    (x) =>
      `${x.nome} passa a terminar ${horaDe(x.fim)} e fica com ${formatarDuracao(x.minutos)}.`,
  );
  if (seguintes.length === 1) {
    linhas.push(`${seguintes[0].nome} vai para ${horaDe(seguintes[0].inicio)}.`);
  } else if (seguintes.length === 2) {
    linhas.push(
      `${seguintes[0].nome} vai para ${horaDe(seguintes[0].inicio)} e ${seguintes[1].nome} para ${horaDe(seguintes[1].inicio)}.`,
    );
  } else if (seguintes.length > 2) {
    linhas.push(
      `${seguintes[0].nome} vai para ${horaDe(seguintes[0].inicio)}, e os ${seguintes.length - 1} momentos seguintes andam ${formatarDuracao(previa.minutos)}.`,
    );
  }
  if (continua) {
    linhas.push(`${continua.nome} continua ${asHoras(horaDe(continua.inicio))}.`);
  }
  if (buraco) {
    linhas.push(
      `${maiuscula(dasHoras(horaDe(buraco.de)))} ${asHoras(horaDe(buraco.ate))} fica sem momento.`,
    );
  }
  if (entreDias) {
    const { ultimo, primeiro } = entreDias;
    linhas.push(
      `${ultimo.nome}, o último do dia, ${ultimo.novo ? "termina" : "passa a terminar"} ${horaDe(ultimo.fim)}. ${primeiro.nome}, o primeiro de ${diaMes(primeiro.dia)}, começa ${asHoras(horaDe(primeiro.inicio))}.`,
    );
  }
  return { titulo, linhas };
}

// Confirmação de exclusão: o que muda antes de a pessoa confirmar.
export function textoExclusao(plano: Extract<PlanoExclusao, { ok: true }>): {
  titulo: string;
  linha: string;
} {
  const { alvo, mudancas, resumo } = plano;
  const titulo = `Excluir ${alvo.nome} (${horaDe(alvo.inicio)} a ${horaDe(alvo.fim)})?`;
  if (mudancas.length === 0) {
    return {
      titulo,
      linha: "É o último momento do dia: nenhum outro muda de horário.",
    };
  }
  const quanto = formatarDuracao(Math.abs(resumo.minutos));
  const primeiro = mudancas[0];
  const linha =
    mudancas.length === 1
      ? `${primeiro.nome} volta ${quanto} e passa a começar ${horaDe(primeiro.inicio)}.`
      : `Os ${mudancas.length} momentos seguintes voltam ${quanto}. ${primeiro.nome} passa a começar ${horaDe(primeiro.inicio)}.`;
  return { titulo, linha };
}

// Fotos e vídeos colocados à mão ("Organizar manualmente") no momento que vai
// ser excluído, e os rótulos dos dias para onde vão ("Dia 2", "Pré-retiro"),
// na ordem do retiro. Quase sempre um só (agruparFotosAMao, em lugar.ts).
export interface FotosAMao {
  fotos: number;
  videos: number;
  dias: string[];
}

// ["Dia 2", "Dia 3"] com "o" => "o Dia 2 e o Dia 3"
function listaDeDias(dias: string[], antes: string): string {
  const partes = dias.map((dia) => `${antes} ${dia}`);
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

// Linha a mais na confirmação de exclusão, só quando o momento tem foto à
// mão: ela fica no dia, sem momento, e o Desfazer não a devolve (ele recria o
// momento com outro id).
export function linhaFotosAMao(
  nomeDoMomento: string,
  aMao: FotosAMao | null,
): string | null {
  if (!aMao) return null;
  const { fotos, videos, dias } = aMao;
  const total = fotos + videos;
  if (total === 0) return null;
  const asFotos = fotos === 1 ? "a foto" : `as ${fotos} fotos`;
  const osVideos = videos === 1 ? "o vídeo" : `os ${videos} vídeos`;
  let quem: string;
  let colocados: string;
  let essas: string;
  let elas: string;
  if (videos === 0) {
    quem = asFotos;
    colocados = fotos === 1 ? "colocada" : "colocadas";
    essas = fotos === 1 ? "essa foto" : "essas fotos";
    elas = fotos === 1 ? "ela continua" : "elas continuam";
  } else if (fotos === 0) {
    quem = osVideos;
    colocados = videos === 1 ? "colocado" : "colocados";
    essas = videos === 1 ? "esse vídeo" : "esses vídeos";
    elas = videos === 1 ? "ele continua" : "eles continuam";
  } else {
    quem = `${asFotos} e ${osVideos}`;
    colocados = "colocados";
    essas = "esses arquivos";
    elas = "eles continuam";
  }
  const passam = total === 1 ? "passa" : "passam";
  return `${maiuscula(quem)} ${colocados} à mão em ${nomeDoMomento} ${passam} para ${listaDeDias(dias, "o")}, sem momento. Desfazer a exclusão traz ${nomeDoMomento} de volta, mas não ${essas}: ${elas} ${listaDeDias(dias, "no")}.`;
}

// Enquanto a pessoa digita, antes de salvar. As mesmas contas dos planos: a
// duração que aparece é a que seria gravada.

// 'HH:MM' de uma hora que existe. A rota usa a mesma conferência: hora como
// 25:99 passaria por um formato frouxo e viraria conta com NaN.
export function ehHora(texto: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto);
}

export function duracaoDaEdicao(
  momento: { dia: string; inicio: string },
  horaInicio: string,
  horaFim: string,
): string | null {
  if (!ehHora(horaInicio) || !ehHora(horaFim)) return null;
  const inicio = resolverInicioEditado(momento.dia, momento.inicio, horaInicio);
  const fim = resolverFim(inicio, horaFim);
  return fim > inicio ? formatarDuracao(minutosEntre(inicio, fim)) : null;
}

export function previaDoNovo(
  dia: string,
  momentosDoDia: { inicio: string; fim: string }[],
  horaInicio: string,
  horaFim: string,
): { duracao: string | null; madrugada: string | null } {
  if (!ehHora(horaInicio)) return { duracao: null, madrugada: null };
  const inicio = resolverInicioNovo(dia, momentosDoDia, horaInicio);
  const fim = ehHora(horaFim) ? resolverFim(inicio, horaFim) : inicio;
  return {
    duracao: fim > inicio ? formatarDuracao(minutosEntre(inicio, fim)) : null,
    madrugada:
      inicio.slice(0, 10) === dia
        ? null
        : `Começa em ${diaMes(inicio)}, depois da meia-noite.`,
  };
}
