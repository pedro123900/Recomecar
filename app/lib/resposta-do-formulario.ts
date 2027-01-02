// O que as telas de edições, de eventos e de álbuns recebem de volta quando alguém salva ou exclui.

import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import type { Juntou, Valores } from "./campos";
import { asDuasMexeram, edicaoSumiu, ficouODaOutra, outraExcluiu } from "./outra-pessoa";

export type Resposta<C extends string> = {
  // de quem ela fala: a tela pode ter um formulário por evento, ou por álbum
  id: number | null;
  // O que está no banco: o que acabou de ser salvo ou, na recusa, o que a outra pessoa pôs nos campos
  // em que as duas mexeram. A frase já disse, e salvar de novo confirma.
  ficou: Partial<Valores<C>> | null;
} & (
  | { ok: true; salvo: string | null; aviso: string | null }
  | {
      erro: string;
      // a tela está velha
      reler: boolean;
      // não há mais o que salvar: ela foi excluída, ou é a edição que não está mais no endereço
      sumiu: "isto" | "edicao" | null;
    }
);

type Recusa<C extends string> = Extract<Resposta<C>, { erro: string }>;

export const feito = <C extends string>(
  mais: Partial<Omit<Extract<Resposta<C>, { ok: true }>, "ok">> = {},
): Resposta<C> => ({ ok: true, id: null, ficou: null, salvo: null, aviso: null, ...mais });

export const recusar = <C extends string>(
  erro: string,
  mais: Partial<Omit<Recusa<C>, "erro">> = {},
) =>
  data<Resposta<C>>(
    { erro, id: null, ficou: null, reler: false, sumiu: null, ...mais },
    { status: 400 },
  );

// `nada` é o começo da frase: "Nada foi salvo." ou "Nada foi excluído."
export const recusarSemEdicao = <C extends string>(nada: string, id: number | null = null) =>
  recusar<C>(edicaoSumiu(nada), { id, sumiu: "edicao" });

export const recusarExcluido = <C extends string>(oque: string, id: number | null = null) =>
  recusar<C>(outraExcluiu(oque), { id, sumiu: "isto" });

// O que mudou em cada campo, com as palavras da tela.
type Contar<C extends string> = (campos: C[], agora: Valores<C>) => string[];

// As duas mexeram no mesmo campo: nada foi gravado, e salvar de novo confirma. Só fala dele, e o que
// a outra pessoa mudou nos outros campos fica para depois de salvar. Se o nome mudou, a tela mostra
// tudo o que está lá, porque pode ser outra coisa com o mesmo número.
export const perguntar = <C extends string>(
  { choques, mexeuNeles, mudouONome }: Juntou<C>,
  noBanco: Valores<C>,
  contar: Contar<C>,
  id: number | null = null,
) =>
  recusar<C>(asDuasMexeram(contar(choques, noBanco), mexeuNeles), {
    id,
    reler: mudouONome,
    ficou: mudouONome
      ? noBanco
      : (Object.fromEntries(choques.map((c) => [c, noBanco[c]])) as Partial<Valores<C>>),
  });

// Salvo. Se um campo em que a pessoa não mexeu ficou como a outra deixou, a tela conta.
export function salvou<C extends string>(
  campos: Valores<C>,
  ficou: Valores<C>,
  contar: Contar<C>,
  mais: { id?: number | null; aviso?: string | null } = {},
): Resposta<C> {
  const daOutra = (Object.keys(ficou) as C[]).filter((c) => ficou[c] !== campos[c]);
  const salvo = daOutra.length > 0 ? ficouODaOutra(contar(daOutra, ficou)) : null;
  return feito<C>({ ficou, salvo, ...mais });
}

// Por padrão, a ação recusada não faz a tela ler de novo. Quando a recusa é porque outra pessoa
// mudou alguma coisa, ela precisa mostrar o que está no banco agora.
export const relerSeMudou = ({
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean =>
  actionResult?.reler === true || defaultShouldRevalidate;
