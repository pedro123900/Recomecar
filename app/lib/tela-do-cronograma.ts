// O estado da tela do cronograma: qual momento está aberto na coluna, o que cada gesto
// faz e o que o pé mostra. O componente guarda o estado, chama acontecer e cumpre o que
// ela devolve: mandar o pedido, trocar de dia, rolar a página, levar o foco. Sem React.

import { filaDe } from "./ao-mesmo-tempo";
import { relerCampos } from "./campos";
import {
  assinaturaDaExclusao,
  assinaturaDaOrdem,
  type CampoDoMomento,
  ehHora,
  type FotosAMao,
  horaDe,
  lerDesfazer,
  linhaFotosAMao,
  type MomentoGravado,
  type Ordem,
  ordenarDoDia,
} from "./corrente";
import {
  type Campos,
  fraseDoEfeito,
  linhasDoDia,
  type LinhaVaga,
  type Quem,
} from "./dia-do-cronograma";
import type { DiaDoRetiro } from "./galeria";
import {
  exclusaoNoDia,
  ordemNoDia,
  textosDaExclusao,
  type TextosDoChoque,
} from "./plano-do-dia";
import { SEM_RESPOSTA } from "./resposta-do-site";

// Para onde um clique leva.
export type Destino =
  | { tipo: "momento"; id: number }
  | { tipo: "novo" }
  | { tipo: "vago"; antes: Quem; depois: Quem }
  | { tipo: "dia"; data: string }
  | { tipo: "fechar" };

export interface Recado {
  tipo: "aviso" | "problema";
  texto: string;
  // o que o botão "Desfazer" ao lado da frase manda de volta
  desfazer: string | null;
  // é sobre a mudança que está nos campos: quando ela já está no cronograma, a frase sai
  daMudanca?: boolean;
  // a ordem que ficou sem resposta, e que pode ter sido gravada
  ordem?: Ordem;
  // a frase termina no caminho para a lista de retiros
  edicaoSumiu?: true;
}

export interface Tela {
  // `eram` é o que a tela mostrava quando a pessoa começou a mexer em cada campo: mudança é a
  // diferença entre os dois
  aberto: { quem: Quem; campos: Campos; eram: Campos } | null;
  recado: Recado | null;
  // o que a pessoa clicou com mudança sem salvar: abre com Descartar, ou depois de salvar
  preso: Destino | null;
  // o momento que está na mão, e onde ficaria se a pessoa soltasse agora
  levando: Ordem | null;
  espera: Espera | null;
  janela: Janela | null;
}

// A ação que o site ainda não respondeu.
export interface Espera {
  acao: Acao;
  // o que abre se der certo: o clique que a tela segurava, ou o último dado enquanto isso
  clicou: Destino | null;
  // a ordem que foi, e que a lista já mostra
  ordem: Ordem | null;
  // os lugares que as setas pediram depois dela, para baixo ou, se negativo, para cima
  toques: number;
}

// `previa` é a marca do que a janela mostrou: o site só grava se ainda for isso.
export type Janela =
  | { tipo: "excluir"; titulo: string; linhas: string[]; previa: string }
  | {
      tipo: "choque";
      textos: TextosDoChoque;
      previa: string;
      // o que está marcado em cada uma das duas telas
      resposta: string | null;
      recebe: string | null;
      // a segunda, que pergunta quem recebe as fotos
      nasFotos: boolean;
    };

export type Acao = "editar" | "adicionar" | "excluir" | "desfazer" | "ordenar";

export const FECHADA: Tela = {
  aberto: null,
  recado: null,
  preso: null,
  levando: null,
  espera: null,
  janela: null,
};

export interface Cena {
  dias: DiaDoRetiro[];
  dia: DiaDoRetiro;
  momentos: MomentoGravado[];
  aMao: Record<number, FotosAMao>;
  cel: boolean;
}

interface Toque {
  tipo: "moveu";
  id: number;
  para: 1 | -1;
}

export type Evento =
  | { tipo: "clicou"; destino: Destino }
  | { tipo: "digitou"; campo: keyof Campos; valor: string }
  | { tipo: "andou"; campo: "inicio" | "fim"; minutos: 5 | -5 }
  // o botão da esquerda, ou Esc
  | { tipo: "saiu" }
  // o da direita, ou Enter num campo
  | { tipo: "salvou" }
  | { tipo: "pediu-exclusao" }
  | { tipo: "desfez" }
  // a alça: o cartão saiu do lugar
  | { tipo: "pegou"; id: number }
  // o cartão chegou a outro lugar
  | { tipo: "levou"; depoisDe: number | null }
  | { tipo: "soltou" }
  // as setas na alça, ou "Subir" e "Descer" no celular
  | Toque
  // as respostas e os botões da janela; Esc também fecha
  | { tipo: "escolheu"; valor: string }
  | { tipo: "confirmou" }
  | { tipo: "voltou" }
  | { tipo: "fechou-janela" }
  | { tipo: "respondeu"; resposta: Resposta }
  // chegou o cronograma de agora
  | { tipo: "leu" };

// O que o site respondeu a uma ação, com o cronograma de agora: a lista não depende da
// leitura que vem depois, que pode falhar.
export type Resposta =
  | {
      tipo: "gravou";
      aviso: string | null;
      desfazer: string | null;
      adicionado: number | null;
      momentos: MomentoGravado[];
      aMao: Record<number, FotosAMao>;
    }
  | {
      tipo: "recusa";
      erro: string;
      // a frase disse o que mudou nos campos em que a pessoa mexeu: salvar de novo confirma
      disseOQueMudou?: true;
      // ela não está mais neste endereço, e não há o que ler de novo
      edicaoSumiu?: true;
      // null quando nem o cronograma deu para ler
      momentos: MomentoGravado[] | null;
      aMao: Record<number, FotosAMao> | null;
    }
  | {
      tipo: "choque";
      choque: { textos: TextosDoChoque; previa: string };
      momentos: MomentoGravado[];
      aMao: Record<number, FotosAMao>;
    }
  | { tipo: "sem-resposta" };

// Os campos do formulário que vão para o site.
export type Pedido = { intent: Acao } & Record<string, string>;

export interface Passo {
  tela: Tela;
  pedido?: Pedido;
  // outro dia no endereço
  irPara?: string;
  // a linha que tem que ficar à vista: no alto da tela, ou só se estiver fora dela
  mostrar?: { quem: Quem; onde: "alto" | "se-precisar"; suave?: true };
  // a linha do momento, o botão "Novo momento", o campo do nome ou o título da coluna
  foco?: Quem | "nome" | "titulo";
  // a lista anda até o lugar novo, em vez de trocar de uma vez, e este momento vai por cima
  desliza?: number;
}

// Onde o momento está na fila do dia ou, com `abaixo`, tantos lugares depois, sem passar da
// ponta. null quando ele não está nela.
function lugarNaOrdem(id: number, momentos: MomentoGravado[], abaixo = 0): Ordem | null {
  const fila = filaDe(momentos);
  const alvo = fila.find((m) => m.id === id);
  if (alvo === undefined) return null;
  const doDia = ordenarDoDia(fila, alvo.dia);
  const outros = doDia.filter((m) => m !== alvo);
  const antes = outros.slice(0, Math.max(0, doDia.indexOf(alvo) + abaixo));
  return { id, depoisDe: antes.at(-1)?.id ?? null };
}

// Quem está do lado anda com a fila, e o momento novo ainda não entrou nela.
export const temLugarNaOrdem = (quem: Quem, momentos: MomentoGravado[]): quem is number =>
  quem !== "novo" && lugarNaOrdem(quem, momentos) !== null;

// À espera do site, só a ordem ouve mais toques: eles se somam.
export const setasLigadas = ({ espera }: Tela): boolean =>
  espera === null || espera.ordem !== null;

function comAOrdem(momentos: MomentoGravado[], ordem: Ordem): MomentoGravado[] {
  const plano = ordemNoDia(momentos, ordem);
  // a recusa vem do site, e até lá a lista fica como estava
  if (!plano.ok) return momentos;
  const mudou = [...plano.mudancas, ...plano.junto];
  return momentos.map((m) => {
    const { inicio, fim } = mudou.find((x) => x.id === m.id) ?? m;
    return { ...m, inicio, fim };
  });
}

// Os momentos como a lista os mostra: solto, o momento já está no lugar novo, antes de o
// site responder. Os toques que vieram depois entram como um pedido só, que é como vão.
export function momentosNaTela(
  { espera }: Pick<Tela, "espera">,
  momentos: MomentoGravado[],
): MomentoGravado[] {
  if (espera === null || espera.ordem === null) return momentos;
  const ficou = comAOrdem(momentos, espera.ordem);
  const depois = lugarNaOrdem(espera.ordem.id, ficou, espera.toques);
  return depois === null ? ficou : comAOrdem(ficou, depois);
}

const camposDe = (m: MomentoGravado): Campos => ({
  nome: m.nome,
  inicio: horaDe(m.inicio),
  fim: horaDe(m.fim),
  musica: m.musica ?? "",
  recebe: String(m.recebe_fotos),
});

export interface Botao {
  faz: "novo" | "sair" | "salvar" | "desfazer";
  rotulo: string;
  ligado: boolean;
}

export interface Pe {
  recado: { tipo: Recado["tipo"] | "efeito"; texto: string; edicaoSumiu?: true } | null;
  // ao lado da frase
  desfazer: Botao | null;
  botoes: Botao[];
}

const temAsHoras = ({ inicio, fim }: Campos) => ehHora(inicio) && ehHora(fim);

const podeAdicionar = (campos: Campos) => campos.nome.trim() !== "" && temAsHoras(campos);

const podeSalvar = (tela: Tela): boolean =>
  tela.aberto?.quem === "novo" ? podeAdicionar(tela.aberto.campos) : temMudanca(tela);

function botoesDoPe(tela: Tela): Botao[] {
  const livre = tela.espera === null;
  if (tela.aberto === null) {
    return [{ faz: "novo", rotulo: "Novo momento", ligado: livre }];
  }
  const sair =
    tela.preso !== null ? "Descartar" : temMudanca(tela) ? "Cancelar" : "Fechar";
  const acao = tela.espera?.acao;
  const adicionar = acao === "adicionar" ? "Adicionando" : "Adicionar";
  const salvar = acao === "editar" ? "Salvando" : "Salvar";
  return [
    { faz: "sair", rotulo: sair, ligado: livre },
    {
      faz: "salvar",
      rotulo: tela.aberto.quem === "novo" ? adicionar : salvar,
      ligado: livre && podeSalvar(tela),
    },
  ];
}

// O que o site disse vem na frente do efeito.
export function oPe(tela: Tela, cena: Cena): Pe {
  const { aberto, recado, espera } = tela;
  const efeito = temMudanca(tela) ? fraseDoEfeito({ ...cena, aberto, agora: null }) : null;
  return {
    recado: recado ?? (efeito === null ? null : { tipo: "efeito", texto: efeito }),
    desfazer: recado?.desfazer
      ? { faz: "desfazer", rotulo: "Desfazer", ligado: espera === null }
      : null,
    botoes: botoesDoPe(tela),
  };
}

// O que a janela mostra, na tela em que está, e o que cada botão faz.
export interface JanelaNaTela {
  titulo: string;
  linhas: string[];
  // null na de excluir, que não tem o que escolher
  pergunta: Pergunta | null;
  sair: { faz: "fechou-janela" | "voltou"; rotulo: string };
  confirmar: { rotulo: string; ligado: boolean };
}

export interface Pergunta {
  // null quando quem pergunta é o título
  texto: string | null;
  marcada: string | null;
  opcoes: { valor: string; partes: { nome: string; linhas: string[] }[] }[];
  // o que a escolha muda, embaixo das opções; null na tela que não tem essa frase
  efeito: string | null;
}

export function aJanela(janela: Janela): JanelaNaTela {
  const cancelar = { faz: "fechou-janela", rotulo: "Cancelar" } as const;
  if (janela.tipo === "excluir") {
    const { titulo, linhas } = janela;
    const confirmar = { rotulo: "Excluir", ligado: true };
    return { titulo, linhas, pergunta: null, sair: cancelar, confirmar };
  }
  const { textos, resposta, recebe, nasFotos } = janela;
  if (!nasFotos) {
    const opcao = (valor: string, nome: string, linhas: string[]) => ({
      valor,
      partes: [{ nome, linhas }],
    });
    return {
      titulo: textos.titulo,
      linhas: [],
      pergunta: {
        texto: null,
        marcada: resposta,
        opcoes: [
          opcao("ao-mesmo-tempo", "Ao mesmo tempo", [textos.aoMesmoTempo]),
          opcao("sequencia", "Um depois do outro", textos.umDepoisDoOutro),
        ],
        efeito: null,
      },
      sair: cancelar,
      confirmar: { rotulo: "Confirmar", ligado: resposta !== null },
    };
  }
  const { titulo, pergunta, fila, novo, seFila, seNovo } = textos.fotos;
  const parte = (x: { nome: string; horas: string }) => ({ nome: x.nome, linhas: [x.horas] });
  return {
    titulo,
    linhas: [],
    pergunta: {
      texto: pergunta,
      marcada: recebe,
      opcoes: [
        { valor: "0", partes: fila.map(parte) },
        { valor: "1", partes: [parte(novo)] },
      ],
      efeito: recebe === null ? "" : recebe === "1" ? seNovo : seFila,
    },
    sair: { faz: "voltou", rotulo: "Voltar" },
    confirmar: { rotulo: "Adicionar", ligado: recebe !== null },
  };
}

const CAMPOS: (keyof Campos)[] = ["nome", "inicio", "fim", "musica", "recebe"];

function temMudanca({ aberto }: Tela): boolean {
  return aberto !== null && CAMPOS.some((k) => aberto.campos[k] !== aberto.eram[k]);
}

const VAZIOS: Campos = { nome: "", inicio: "", fim: "", musica: "", recebe: "1" };

// O mesmo horário vago, com as horas de agora: entre o clique e a hora de abrir, o dia
// pode ter andado. Um dos vizinhos pode ter sido o momento novo, que ainda não tinha id.
function acharVago(
  { antes, depois }: Extract<Destino, { tipo: "vago" }>,
  cena: Cena,
): LinhaVaga | undefined {
  const vagos = linhasDoDia({ ...cena, aberto: null, agora: null })
    .flatMap((t) => t.linhas)
    .filter((l) => l.tipo === "vago");
  return vagos.find((l) => l.depois === depois) ?? vagos.find((l) => l.antes === antes);
}

// O aviso do que o site gravou some quando outra coisa abre. Fechar os campos não o tira:
// o "Desfazer" mora nele. A frase do "Desfazer" que ficou sem resposta também fica.
function fechar({ recado }: Tela): Tela {
  const fica = recado?.tipo === "aviso" || recado?.desfazer;
  return { ...FECHADA, recado: fica ? recado : null };
}

// Quando o botão que a pessoa usou sai da tela, o foco vai para o que ficou.
const focoNoQueFicou = ({ aberto }: Tela, { cel }: Cena): Passo["foco"] =>
  aberto === null ? "novo" : cel ? "titulo" : "nome";

function abrir(tela: Tela, destino: Destino, cena: Cena): Passo {
  if (destino.tipo === "fechar") {
    const linha = cena.momentos.find((m) => m.id === tela.aberto?.quem);
    return { tela: fechar(tela), foco: linha?.id ?? "novo" };
  }
  const aberto = (quem: Quem, campos: Campos): Passo => ({
    tela: { ...FECHADA, aberto: { quem, campos, eram: campos } },
    foco: cena.cel ? "titulo" : "nome",
    // o momento novo só tem linha na lista com as duas horas
    ...(temAsHoras(campos) && {
      mostrar: { quem, onde: cena.cel ? "alto" : "se-precisar" },
    }),
  });
  if (destino.tipo === "novo") return aberto("novo", VAZIOS);
  if (destino.tipo === "vago") {
    const vago = acharVago(destino, cena);
    if (vago === undefined) return aberto("novo", VAZIOS);
    // as horas do horário vago são o que estava: abrir e não digitar nada não é mudança
    const horas = { inicio: horaDe(vago.inicio), fim: horaDe(vago.fim) };
    return aberto("novo", { ...VAZIOS, ...horas });
  }
  if (destino.tipo === "dia") {
    // quem clicou na aba já tem o foco nela
    const foco = tela.preso === null ? {} : { foco: "novo" as const };
    return { tela: FECHADA, irPara: destino.data, ...foco };
  }
  const momento = cena.momentos.find((m) => m.id === destino.id);
  return momento ? aberto(momento.id, camposDe(momento)) : { tela: FECHADA };
}

// Dá a volta na meia-noite. Hora vazia não tem de onde andar.
function andarMinutos(hora: string, minutos: number): string {
  if (!ehHora(hora)) return hora;
  const [h, min] = hora.split(":").map(Number);
  const total = (h * 60 + min + minutos + 24 * 60) % (24 * 60);
  const dois = (n: number) => String(n).padStart(2, "0");
  return `${dois(Math.floor(total / 60))}:${dois(total % 60)}`;
}

// Com mudança, o clique não troca nada: fica guardado, e o pé pergunta.
function segurar(tela: Tela, destino: Destino, cena: Cena): Passo {
  const momento = cena.momentos.find((m) => m.id === tela.aberto?.quem);
  const texto = `${momento?.nome ?? "O momento novo"} tem mudança sem salvar.`;
  const recado: Recado = { tipo: "problema", texto, desfazer: null, daMudanca: true };
  return { tela: { ...tela, recado, preso: destino } };
}

const NO_FORMULARIO: Record<keyof Campos, CampoDoMomento> = {
  nome: "nome",
  inicio: "hora_inicio",
  fim: "hora_fim",
  musica: "musica",
  recebe: "recebe_fotos",
};

// Na edição, só o campo em que a pessoa mexeu: no que falta, o site usa o que está no
// banco, e hora velha nunca é regravada. Vai junto o que a tela mostrava nele, porque outra
// pessoa pode ter mexido também. No momento novo, quem recebe as fotos se escolhe na janela,
// e só se ele fica do lado.
function pedidoDe({ quem, campos, eram }: NonNullable<Tela["aberto"]>, cena: Cena): Pedido {
  const novo = quem === "novo";
  const vao = CAMPOS.filter((k) => (novo ? k !== "recebe" : campos[k] !== eram[k]));
  const noFormulario = (valores: Campos, prefixo = "") =>
    Object.fromEntries(vao.map((k) => [prefixo + NO_FORMULARIO[k], valores[k]]));
  return {
    ...(novo
      ? { intent: "adicionar", dia: cena.dia.data }
      : { intent: "editar", id: String(quem), ...noFormulario(eram, "era_") }),
    ...noFormulario(campos),
  };
}

// O cronograma mudou sem ser pelos campos: por outra aba, pelo Desfazer, por uma resposta
// que se perdeu. O campo em que a pessoa não mexeu mostra o de agora, e o digitado fica.
// `disse`: a frase acabou de contar o que mudou nos campos mexidos.
function reler(tela: Tela, { momentos }: Pick<Cena, "momentos">, disse = false): Tela {
  const { aberto, recado, espera } = tela;
  if (aberto === null || aberto.quem === "novo") return tela;
  const momento = momentosNaTela(tela, momentos).find((m) => m.id === aberto.quem);
  if (momento === undefined) {
    // também a exclusão que ficou sem resposta: não há mais o que tentar de novo. O
    // "Desfazer" sem resposta é de outra ação, e continua à mão.
    const semResposta = recado?.texto === SEM_RESPOSTA && recado.desfazer === null;
    const passou = recado?.daMudanca || semResposta;
    return { ...FECHADA, espera, recado: passou ? null : recado };
  }
  const agora = camposDe(momento);
  const { valem, eram } = relerCampos(
    { valem: aberto.campos, eram: aberto.eram },
    agora,
    disse ? "recusa" : "leitura",
  );
  // quem passou para a fila recebe sempre: não há mais o que escolher
  const naFila = momento.ao_mesmo_tempo === 1 ? {} : { recebe: agora.recebe };
  const relida: Tela = {
    ...tela,
    aberto: { ...aberto, campos: { ...valem, ...naFila }, eram: { ...eram, ...naFila } },
  };
  // com um pedido no ar, a frase e o clique guardado esperam a resposta
  if (temMudanca(relida) || espera !== null) return relida;
  // A mudança já está no cronograma, ou não havia nenhuma: não há o que salvar nem o que
  // perguntar. A frase que é de outra coisa fica: a recusa do site, ou a exclusão que ficou
  // sem resposta.
  return { ...relida, recado: recado?.daMudanca ? null : recado, preso: null };
}

function responder(tela: Tela, resposta: Resposta, cena: Cena): Passo {
  const { acao, ordem: foi = null, toques = 0 } = tela.espera ?? {};
  // a ordem que não valeu: a lista volta para o que está no cronograma
  const volta: Partial<Passo> = foi === null ? {} : { desliza: foi.id };
  if (resposta.tipo === "sem-resposta") {
    // tentar de novo é seguro: o "Desfazer" que ficou sem resposta continua à mão
    const desfazer = acao === "desfazer" ? (tela.recado?.desfazer ?? null) : null;
    const recado: Recado = {
      tipo: "problema",
      texto: SEM_RESPOSTA,
      desfazer,
      daMudanca: acao === "editar",
      ordem: foi ?? undefined,
    };
    // o momento saiu do cronograma durante a espera: não há o que tentar de novo
    const saiu =
      foi === null
        ? tela.aberto === null && acao !== "desfazer"
        : lugarNaOrdem(foi.id, cena.momentos) === null;
    if (saiu) return { tela: FECHADA };
    return { tela: reler({ ...tela, recado, espera: null }, cena), ...volta };
  }
  if (resposta.tipo === "choque") {
    const janela: Janela = {
      tipo: "choque",
      ...resposta.choque,
      resposta: null,
      recebe: null,
      nasFotos: false,
    };
    const comJanela = { ...FECHADA, aberto: tela.aberto, janela };
    const preso = tela.espera?.clicou ?? null;
    return preso === null ? { tela: comJanela } : segurar(comJanela, preso, cena);
  }
  if (resposta.tipo === "recusa") {
    const recado: Recado = {
      tipo: "problema",
      texto: resposta.erro,
      desfazer: null,
      ...(resposta.edicaoSumiu && { edicaoSumiu: true }),
    };
    const agora = { ...cena, momentos: resposta.momentos ?? cena.momentos };
    const relida = reler(
      { ...FECHADA, aberto: tela.aberto, recado },
      agora,
      resposta.disseOQueMudou,
    );
    const fechou = tela.aberto !== null && relida.aberto === null;
    const semBotao = acao === "desfazer" || fechou;
    const foco = semBotao ? { foco: focoNoQueFicou(relida, cena) } : {};
    return { tela: relida, ...foco, ...volta };
  }
  const agora = { ...cena, momentos: resposta.momentos, aMao: resposta.aMao };
  // o arraste desfeito volta como foi, deslizando
  const desfez = acao === "desfazer" ? lerDesfazer(tela.recado?.desfazer ?? null) : null;
  const desfeito: Partial<Passo> = desfez?.tipo === "ordem" ? { desliza: desfez.id } : {};
  const { aviso, desfazer } = resposta;
  const recado: Recado | null =
    aviso === null ? null : { tipo: "aviso", texto: aviso, desfazer };
  const clicou = tela.espera?.clicou ?? null;
  if (foi !== null && toques !== 0) {
    const soma = lugarNaOrdem(foi.id, agora.momentos, toques);
    if (soma !== null) return ordenar({ ...tela, recado }, soma, agora, clicou);
  }
  if ((acao === "desfazer" || acao === "ordenar") && clicou === null) {
    const relida = reler({ ...FECHADA, aberto: tela.aberto, recado }, agora);
    const semBotao = acao === "desfazer";
    const foco = semBotao ? { foco: focoNoQueFicou(relida, cena) } : {};
    // no celular, a barra cresce com o aviso, e pode cobrir a linha que acabou de cair
    const mostrar = foi === null ? {} : { mostrar: devagarAte(foi.id) };
    return { tela: relida, ...foco, ...mostrar, ...desfeito };
  }
  // Quem adiciona um costuma adicionar o próximo. No celular, a lista precisa do lugar.
  const semClique: Destino =
    acao === "adicionar" && !cena.cel ? { tipo: "novo" } : { tipo: "fechar" };
  const passo = abrir(tela, clicou ?? semClique, agora);
  // sem outro para abrir, a página mostra o que acabou de ser salvo
  const salvo = acao === "editar" ? tela.aberto?.quem : resposta.adicionado;
  const mostrar =
    clicou === null && salvo ? { quem: salvo, onde: "se-precisar" as const } : passo.mostrar;
  return { ...passo, tela: { ...passo.tela, recado }, mostrar, ...desfeito };
}

// Clicar no que já está aberto é pedir para fechar.
function paraOnde({ aberto }: Tela, destino: Destino): Destino {
  const noAberto = destino.tipo === "momento" && destino.id === aberto?.quem;
  return noAberto ? { tipo: "fechar" } : destino;
}

// Só os toques de quem já mudou de lugar se somam, e os que passam da ponta não contam.
function somarToque(tela: Tela, { id, para }: Toque, cena: Cena): Passo {
  const { espera } = tela;
  if (espera?.ordem?.id !== id) return { tela };
  const somada = { ...tela, espera: { ...espera, toques: espera.toques + para } };
  const lugar = (t: Tela) => lugarNaOrdem(id, momentosNaTela(t, cena.momentos))?.depoisDe;
  if (lugar(somada) === lugar(tela)) return { tela };
  return { tela: reler(somada, cena), ...mudouDeLugar(id) };
}

// À espera do site nada muda, e o último clique fica guardado para depois da resposta. Os
// toques nas setas se somam.
function esperar(tela: Tela, evento: Evento, cena: Cena): Passo {
  if (evento.tipo === "moveu") return somarToque(tela, evento, cena);
  if (tela.espera === null || evento.tipo !== "clicou") return { tela };
  const clicou = paraOnde(tela, evento.destino);
  // Sem nada aberto não há o que perder, e trocar de dia não espera ninguém. O clique
  // guardado era do dia que saiu da tela.
  if (clicou.tipo === "dia" && tela.aberto === null) {
    const espera = { ...tela.espera, clicou: null };
    return { tela: { ...tela, espera }, irPara: clicou.data };
  }
  return { tela: { ...tela, espera: { ...tela.espera, clicou } } };
}

const devagarAte = (id: number): Passo["mostrar"] => ({
  quem: id,
  onde: "se-precisar",
  suave: true,
});

const mudouDeLugar = (id: number): Partial<Passo> => ({
  mostrar: devagarAte(id),
  desliza: id,
});

// Pôr um momento noutro lugar já salva. No mesmo lugar, não há o que mandar.
function porEm(tela: Tela, ordem: Ordem, cena: Cena): Passo {
  const onde = lugarNaOrdem(ordem.id, cena.momentos);
  if (onde?.depoisDe === ordem.depoisDe) return { tela: { ...tela, levando: null } };
  if (temMudanca(tela)) return segurar(tela, { tipo: "fechar" }, cena);
  return { ...ordenar(tela, ordem, cena), ...mudouDeLugar(ordem.id) };
}

// Vai o vizinho, e nunca as horas: quem faz a conta é o site. Soltar já é a confirmação,
// então vai junto a marca do dia que a lista mostrava.
function ordenar(
  tela: Tela,
  ordem: Ordem,
  cena: Cena,
  clicou: Destino | null = null,
): Passo {
  const pedido: Pedido = {
    intent: "ordenar",
    id: String(ordem.id),
    depois_de: String(ordem.depoisDe ?? ""),
    previa: assinaturaDaOrdem(cena.momentos, ordem.id),
  };
  // só quem mudou de lugar continua aberto
  const aberto = tela.aberto?.quem === ordem.id ? tela.aberto : null;
  const passo = mandar({ ...tela, aberto }, pedido, { ordem, clicou });
  return { ...passo, tela: reler(passo.tela, cena) };
}

function mandar(tela: Tela, pedido: Pedido, outra: Partial<Espera> = {}): Passo {
  const acao = pedido.intent;
  const espera: Espera = { acao, clicou: tela.preso, ordem: null, toques: 0, ...outra };
  return { tela: { ...tela, janela: null, levando: null, espera }, pedido };
}

// A janela mostra antes o que a exclusão muda. Quando o site recusaria, não há o que
// confirmar: o pedido vai sem a marca, e a recusa vem de lá.
function pedirExclusao(tela: Tela, cena: Cena): Passo {
  const quem = tela.aberto?.quem;
  if (typeof quem !== "number") return { tela };
  const plano = exclusaoNoDia(cena.momentos, quem);
  if (!plano.ok) return mandar(tela, { intent: "excluir", id: String(quem) });
  const { titulo, linhas } = textosDaExclusao(plano);
  const aMao = cena.aMao[quem] ?? null;
  const fotos = linhaFotosAMao(plano.alvo.nome, aMao);
  const janela: Janela = {
    tipo: "excluir",
    titulo,
    linhas: fotos === null ? linhas : [...linhas, fotos],
    previa: assinaturaDaExclusao(plano, aMao),
  };
  return { tela: { ...tela, levando: null, janela } };
}

// "Ao mesmo tempo" ainda não grava: leva à pergunta das fotos.
function confirmar(tela: Tela, cena: Cena): Passo {
  const { aberto, janela } = tela;
  if (aberto === null || janela === null || !aJanela(janela).confirmar.ligado) return { tela };
  const { previa } = janela;
  if (janela.tipo === "excluir") {
    return mandar(tela, { intent: "excluir", id: String(aberto.quem), previa });
  }
  const { resposta, recebe, nasFotos } = janela;
  if (resposta === "ao-mesmo-tempo" && !nasFotos) {
    return { tela: { ...tela, janela: { ...janela, nasFotos: true } } };
  }
  return mandar(tela, {
    ...pedidoDe(aberto, cena),
    resposta: resposta!,
    ...(recebe !== null && { recebe_fotos: recebe }),
    previa,
  });
}

const naAbaLigada = (evento: Evento, cena: Cena): boolean =>
  evento.tipo === "clicou" &&
  evento.destino.tipo === "dia" &&
  evento.destino.data === cena.dia.data;

export function acontecer(tela: Tela, evento: Evento, cena: Cena): Passo {
  const passo = decidir(tela, evento, cena);
  const saiuDaMao = tela.levando !== null && passo.tela.levando === null;
  return saiuDaMao ? { ...passo, desliza: tela.levando!.id } : passo;
}

function decidir(tela: Tela, evento: Evento, cena: Cena): Passo {
  const { aberto } = tela;
  if (evento.tipo === "respondeu") return responder(tela, evento.resposta, cena);
  if (evento.tipo === "leu") {
    const relida = reler(tela, cena);
    const ordem = relida.recado?.ordem;
    if (ordem) {
      const onde = lugarNaOrdem(ordem.id, cena.momentos);
      if (onde === null) return { tela: { ...relida, recado: null } };
      if (onde.depoisDe === ordem.depoisDe) {
        return { tela: { ...relida, recado: null }, desliza: ordem.id };
      }
    }
    const sumiu = aberto !== null && relida.aberto === null;
    return { tela: relida, ...(sumiu && { foco: focoNoQueFicou(relida, cena) }) };
  }
  if (naAbaLigada(evento, cena)) return { tela };
  if (tela.espera !== null) return esperar(tela, evento, cena);
  switch (evento.tipo) {
    case "clicou": {
      const vai = paraOnde(tela, evento.destino);
      return temMudanca(tela) ? segurar(tela, vai, cena) : abrir(tela, vai, cena);
    }
    case "digitou": {
      const { campo } = evento;
      // quebra de linha colada no nome vira espaço
      const valor = evento.valor.replace(/[\r\n]+/g, " ");
      if (aberto === null || aberto.campos[campo] === valor) return { tela };
      const campos = { ...aberto.campos, [campo]: valor };
      const comLinha = aberto.quem === "novo" && temAsHoras(campos);
      return {
        tela: { ...FECHADA, aberto: { ...aberto, campos } },
        ...(comLinha && { mostrar: { quem: "novo", onde: "se-precisar" } }),
      };
    }
    case "andou": {
      const { campo, minutos } = evento;
      const valor = andarMinutos(aberto?.campos[campo] ?? "", minutos);
      return decidir(tela, { tipo: "digitou", campo, valor }, cena);
    }
    case "saiu":
      if (tela.levando !== null) return { tela: { ...tela, levando: null } };
      if (tela.janela !== null) return { tela: { ...tela, janela: null } };
      if (aberto === null) return { tela };
      return abrir(tela, tela.preso ?? { tipo: "fechar" }, cena);
    case "desfez": {
      const desfazer = tela.recado?.desfazer;
      return desfazer ? mandar(tela, { intent: "desfazer", desfazer }) : { tela };
    }
    case "pegou":
      if (temMudanca(tela)) return segurar(tela, { tipo: "fechar" }, cena);
      return {
        tela: {
          ...tela,
          // o momento novo não tem lugar na ordem enquanto não é salvo
          aberto: aberto?.quem === "novo" ? null : aberto,
          levando: lugarNaOrdem(evento.id, cena.momentos),
        },
      };
    case "levou":
      if (tela.levando === null) return { tela };
      return { tela: { ...tela, levando: { ...tela.levando, depoisDe: evento.depoisDe } } };
    case "soltou":
      return tela.levando === null ? { tela } : porEm(tela, tela.levando, cena);
    case "moveu": {
      const ordem = lugarNaOrdem(evento.id, cena.momentos, evento.para);
      return ordem === null ? { tela } : porEm(tela, ordem, cena);
    }
    case "pediu-exclusao":
      return pedirExclusao(tela, cena);
    case "fechou-janela":
      return { tela: { ...tela, janela: null } };
    case "escolheu": {
      const { janela } = tela;
      if (janela?.tipo !== "choque") return { tela };
      const { valor } = evento;
      const marcada = janela.nasFotos ? { recebe: valor } : { resposta: valor };
      return { tela: { ...tela, janela: { ...janela, ...marcada } } };
    }
    case "voltou": {
      const { janela } = tela;
      if (janela?.tipo !== "choque") return { tela };
      return { tela: { ...tela, janela: { ...janela, nasFotos: false, recebe: null } } };
    }
    case "confirmou":
      return confirmar(tela, cena);
    case "salvou":
      if (aberto === null || !podeSalvar(tela)) return { tela };
      return mandar(tela, pedidoDe(aberto, cena));
  }
}
