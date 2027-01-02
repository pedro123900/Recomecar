// O que a pessoa lê quando outra mexeu na mesma coisa com a página dela aberta. O site não guarda
// quem mudou: "outra pessoa" pode ser ela mesma, em outra aba.

import { juntarCampos, type Valores } from "./campos";
import {
  asHoras,
  type CampoDoMomento,
  camposDoMomento,
  dasHoras,
  ehHora,
  listarNomes,
  naoSalvou,
  type RetratoMomento,
} from "./corrente";

// Cada pedaço do que a outra fez: "mudou a ordem para 2", "tirou o pré-retiro".
export const mudou = (oque: string, para: string): string =>
  para === "" ? `tirou ${oque}` : `mudou ${oque} para ${para}`;

// Diz três coisas: por enquanto vale o da outra, o digitado continua ali, e salvar de novo troca.
export const paraTrocar = (campos: number): string =>
  `Para trocar pelo que está ${campos === 1 ? "no campo" : "nos campos"}, salve de novo.`;

// `mexeu`: a pessoa também mexeu num desses campos, e não só a outra.
export const asDuasMexeram = (fez: string[], mexeu: boolean): string =>
  naoSalvou(
    `Outra pessoa ${listarNomes(fez)}. ${mexeu ? paraTrocar(fez.length) : "Confira e salve de novo."}`,
  );

export const ficouODaOutra = (fez: string[]): string =>
  `Salvo. Outra pessoa ${listarNomes(fez)}, e ${fez.length === 1 ? "a mudança dela ficou" : "as mudanças dela ficaram"}.`;

export const outraExcluiu = (oque: string): string => naoSalvou(`Outra pessoa excluiu ${oque}.`);

export const jaTinhaExcluido = (oque: unknown): string => `Outra pessoa já tinha excluído ${oque}.`;

// A pergunta de excluir. Só sai o que ela mostrou (Pedro, 01/01/2027).
export interface Pergunta {
  titulo: string;
  linha: string;
  // falso: só o que há para dizer, sem o botão de excluir
  pode: boolean;
}

// A marca é o próprio texto: muda quando muda algo que a pessoa leu, e só então.
export const marcaDaPergunta = ({ titulo, linha }: Pergunta): string =>
  JSON.stringify([titulo, linha]);

export const mudouAPergunta = (oque: "esta edição" | "este evento" | "este álbum"): string =>
  `Nada foi excluído. Outra pessoa mudou ${oque}. A janela mostra como ${oque === "esta edição" ? "ela" : "ele"} está agora.`;

// A edição não está mais no endereço da página. A tela continua de pé, com o que foi digitado, e
// cada uma começa com a frase dela.
export const edicaoSumiu = (nada: string): string =>
  `${nada} Outra pessoa excluiu esta edição ou trocou o endereço dela.`;
export const VER_OS_RETIROS = { para: "/admin/retiros", rotulo: "Ver os retiros" };

// As horas que a pessoa pôs, no fim da frase: salvar de novo é que troca.
function paraAsHoras(inicio: string | undefined, fim: string | undefined): string | null {
  if ([inicio, fim].some((hora) => hora !== undefined && !ehHora(hora))) return null;
  if (inicio === undefined) return `Para terminar ${asHoras(fim!)}`;
  if (fim === undefined) return `Para começar ${asHoras(inicio)}`;
  return `Para ficar ${dasHoras(inicio)} ${asHoras(fim)}`;
}

// A tela estava aberta desde antes, e o campo em que a pessoa mexeu já é outro (Pedro, 01/01/2027).
// A hora que mudou porque o dia andou conta como a que alguém mudou, e a frase diz o horário inteiro:
// só com o fim, ela não veria que o começo também andou, e deixaria o momento mais curto do que quer.
// Entram só os campos que vieram no pedido, os mesmos nos dois.
export function recusaDoCampoMudado(
  pos: Partial<Valores<CampoDoMomento>>,
  mostrava: Partial<Valores<CampoDoMomento>>,
  momento: RetratoMomento,
): string | null {
  const agora = camposDoMomento(momento);
  const { choques } = juntarCampos(pos as typeof agora, mostrava as typeof agora, agora);
  if (choques.length === 0) return null;
  const foi = (c: CampoDoMomento) => choques.includes(c);
  const naHora = foi("hora_inicio") || foi("hora_fim");
  const fez = [
    ...(foi("nome") ? [mudou("o nome", agora.nome)] : []),
    ...(foi("musica") ? [mudou("a música", agora.musica)] : []),
    ...(foi("recebe_fotos") ? ["mudou quem recebe as fotos"] : []),
  ];
  const frases = [
    // o nome é o que a pessoa vê na tela
    ...(naHora
      ? [`${mostrava.nome ?? momento.nome} agora vai ${dasHoras(agora.hora_inicio)} ${asHoras(agora.hora_fim)}.`]
      : []),
    ...(fez.length > 0 ? [`Outra pessoa ${listarNomes(fez)}.`] : []),
  ];
  // só as horas que ela pôs, e se a pergunta é só delas
  const horas =
    naHora && fez.length === 0
      ? paraAsHoras(
          foi("hora_inicio") ? pos.hora_inicio : undefined,
          foi("hora_fim") ? pos.hora_fim : undefined,
        )
      : null;
  const fim = horas === null ? paraTrocar(choques.length) : `${horas}, salve de novo.`;
  return naoSalvou(`${frases.join(" ")} ${fim}`);
}
