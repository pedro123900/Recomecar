// Os formulários do admin com duas pessoas na mesma página. O que vale (Pedro, 01/01/2027): o campo
// em que a pessoa não mexeu fica como a outra deixou, e, no campo em que as duas mexeram, nada é
// salvo antes de a tela perguntar. A tela manda, junto de cada campo, o que ela mostrava.

export type Valores<C extends string> = Record<C, string>;

export interface Juntou<C extends string> {
  ficam: Valores<C>;
  choques: C[];
  // falso quando só mudou de quem é o formulário
  mexeuNeles: boolean;
  // um dos choques é o nome: o que está no banco pode ser outra coisa
  mudouONome: boolean;
}

// Com o que está no banco agora. `nomeiam` são os campos que dizem de quem é o formulário: o banco dá
// a um álbum novo o número do último excluído, e o nome que mudou pode ser de outro álbum. Por isso
// ele é choque também quando a pessoa não mexeu nele.
export function juntarCampos<C extends string>(
  campos: Valores<C>,
  era: Valores<C>,
  agora: Valores<C>,
  nomeiam: NoInfer<C>[] = [],
): Juntou<C> {
  const todos = Object.keys(campos) as C[];
  const mexeu = (c: C) => campos[c] !== era[c];
  const choques = todos.filter(
    (c) => agora[c] !== era[c] && agora[c] !== campos[c] && (mexeu(c) || nomeiam.includes(c)),
  );
  return {
    ficam: Object.fromEntries(
      todos.map((c) => [c, mexeu(c) ? campos[c] : agora[c]]),
    ) as Valores<C>,
    choques,
    mexeuNeles: choques.some(mexeu),
    mudouONome: choques.some((c) => nomeiam.includes(c)),
  };
}

// Um formulário aberto: o que está em cada campo, e o que a tela mostrava quando a pessoa começou a
// mexer nele.
export interface Campos<C extends string> {
  valem: Valores<C>;
  eram: Valores<C>;
  // O que estava nos campos quando ela clicou em Salvar, até a resposta chegar. O campo que passa a
  // mostrar o que veio do banco muda aqui também: só difere de `valem` o que ela mudou na espera.
  mandou?: Valores<C>;
}

export const abrirCampos = <C extends string>(valores: Valores<C>): Campos<C> => ({
  valem: valores,
  eram: valores,
});

export const mandarCampos = <C extends string>(campos: Campos<C>): Campos<C> => ({
  ...campos,
  mandou: campos.valem,
});

// Chegou o que está no banco: todos os campos ou só os que a recusa contou, e os outros continuam
// como estavam. O campo intocado mostra o de agora, e o digitado fica. Enquanto a tela não disser o
// que a outra pessoa pôs, ela guarda o que mostrava: é o que faz o salvar perguntar.
//
// Depois de salvar, o campo mostra o que o site guardou, sem o espaço do fim e com o zero na ordem
// vazia: com o que a pessoa tinha posto, ele pareceria mexido, e o salvar seguinte passaria por cima
// da outra pessoa. O que ela digitou enquanto esperava fica.
export function relerCampos<C extends string>(
  { valem, eram, mandou }: Campos<C>,
  lidos: Partial<Valores<C>>,
  veio: "leitura" | "salvo" | "recusa" = "leitura",
  nomeiam: NoInfer<C>[] = [],
): Campos<C> {
  const agora = { ...eram, ...lidos };
  const todos = Object.keys(valem) as C[];
  // foi ela que pôs, e a resposta se perdeu
  const ehDela = (c: C) => mandou?.[c].trim() === agora[c];
  const guardado = (c: C) => valem[c] === mandou?.[c] && (veio === "salvo" || ehDela(c));
  // também o que voltou, na espera, ao que a tela mostrava antes de ela salvar
  const naEspera = (c: C) => mandou !== undefined && valem[c] !== mandou[c];
  const digitado = (c: C) =>
    (valem[c] !== eram[c] || naEspera(c)) && valem[c] !== agora[c] && !guardado(c);
  // O nome mudou, e pode ser outra coisa com o mesmo número: o que ela digitou era para a de antes.
  // O nome antigo fica no campo, e o salvar pergunta (juntarCampos).
  const temDigitado = todos.some(digitado);
  const deOutra = (c: C) =>
    veio === "leitura" && temDigitado && nomeiam.includes(c) && !digitado(c) && !guardado(c) && !ehDela(c);
  const de = (valor: (c: C) => string) =>
    Object.fromEntries(todos.map((c) => [c, valor(c)])) as Valores<C>;
  const fica = (c: C) => digitado(c) || deOutra(c);
  const semDizer = (c: C) => deOutra(c) || (digitado(c) && veio === "leitura" && !ehDela(c));
  // no que voltou ao de antes, a mudança é sobre o que ela mandou, e é isso que faz o salvar perguntar
  const mostrava = (c: C) => (digitado(c) && valem[c] === eram[c] ? mandou![c] : eram[c]);
  return {
    valem: de((c) => (fica(c) ? valem[c] : agora[c])),
    eram: de((c) => (semDizer(c) ? mostrava(c) : agora[c])),
    ...(veio === "leitura" &&
      mandou && { mandou: de((c) => (fica(c) || naEspera(c) ? mandou[c] : agora[c])) }),
  };
}

// Chegou a resposta de um salvar. O `ficou` é o que está no banco depois da gravação ou, na recusa, só
// o que a outra pessoa pôs nos campos em que as duas mexeram, que a tela acabou de dizer. A recusa
// sem ele também conta: nada foi salvo, e o que a pessoa mandou deixa de valer como posto por ela.
export function responderCampos<C extends string>(
  campos: Campos<C>,
  resposta: { ficou: Partial<Valores<C>> | null } & ({ ok: true } | { erro: string }),
): Campos<C> {
  if ("erro" in resposta) return relerCampos(campos, resposta.ficou ?? {}, "recusa");
  return resposta.ficou === null ? campos : relerCampos(campos, resposta.ficou, "salvo");
}
