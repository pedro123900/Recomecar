// As abas da página de fotos que voltam ao alto da tela quando a pessoa sobe
// (decisão do Pedro em 24/12/2026): a página tem até 120 fotos, e trocar de filtro
// não pode pedir a volta até o começo. Aqui fica só a decisão de mostrar ou
// esconder, que é função pura; quem mede e prende é o componente das abas.

// Quanto a pessoa precisa andar num sentido só, em px.
const PARA_MOSTRAR = 24;
const PARA_ESCONDER = 10;

export interface Rolagem {
  // onde a página estava, sem o elástico do iPhone
  rolagem: number;
  // quanto a pessoa andou desde a última troca de sentido: negativo é subindo
  andou: number;
  presas: boolean;
}

export const NO_LUGAR: Rolagem = { rolagem: 0, andou: 0, presas: false };

// O filtro tocado por último, enquanto as fotos dele não chegam, e como a página estava no
// toque: com as abas presas no alto da tela, ou no lugar delas.
export interface Escolha {
  endereco: string;
  presas: boolean;
  rolagem: number;
}

export function aoRolar(
  antes: Rolagem,
  agora: {
    rolagem: number;
    // até aqui as abas ainda estão no lugar delas na página
    lugar: number;
    // a maior rolagem que a página tem
    fim: number;
    // só no celular em pé, e nunca por cima da miniatura com o foco do teclado
    podem: boolean;
    // falso = quem rolou foi a página: fechar a foto, restaurar, trocar de filtro
    daPessoa: boolean;
  },
): Rolagem {
  // o elástico do iPhone passa do começo e do fim da página, e volta sozinho
  const rolagem = Math.max(Math.min(agora.rolagem, agora.fim), 0);
  if (!agora.podem || rolagem <= agora.lugar) return { rolagem, andou: 0, presas: false };
  if (!agora.daPessoa) return { rolagem, andou: 0, presas: antes.presas };
  // a página que encurtou por baixo de quem está no fim dela não é a pessoa subindo
  const passo = rolagem - Math.min(antes.rolagem, agora.fim);
  // virou o sentido, a conta recomeça: um tremor do dedo não mostra nem esconde
  const andou = passo * antes.andou < 0 ? passo : antes.andou + passo;
  return {
    rolagem,
    andou,
    presas: antes.presas ? andou <= PARA_ESCONDER : andou < -PARA_MOSTRAR,
  };
}

// Chegou uma resposta: onde a página para, ou nulo se ela não se mexe. O lugar pode estar
// depois do fim da página nova, e aí ela precisa crescer até lá. Quem manda é o último
// toque, e não a resposta: em dois toques seguidos, a do primeiro pode chegar depois do
// segundo.
export function aoChegar(
  escolha: Escolha | null,
  agora: {
    // o endereço dos filtros das fotos que chegaram, e o das que estavam na página: abrir
    // foto e virar a página também são respostas, com os mesmos filtros
    endereco: string;
    antes: string;
    rolagem: number;
    lugar: number;
    fim: number;
  },
): { para: number | null; escolha: Escolha | null } {
  const falta = escolha?.endereco === agora.endereco ? null : escolha;
  if (!escolha || agora.endereco === agora.antes) return { para: null, escolha: falta };
  // presas, elas levam ao começo das fotos novas
  if (escolha.presas) return { para: agora.lugar, escolha: falta };
  // no lugar delas, a página não rola, nem quando a nova é mais curta; quem desceu durante
  // a espera não fica diante de um vazio: a página cresce só até o ponto do toque
  const onde = Math.min(agora.rolagem, escolha.rolagem);
  return { para: onde > agora.fim ? onde : null, escolha: falta };
}

// As abas mudaram de altura em cima das mesmas fotos: Extras abriu, ou um filtro foi
// tocado e as fotos dele ainda não chegaram. Onde a página para, ou nulo se ela não se
// mexe, como em aoChegar. "mudou" é quanto as fotos andaram na página, em px.
export function aoMudarDeAltura(
  antes: Rolagem,
  { mudou, fim }: { mudou: number; fim: number },
): number | null {
  if (mudou === 0) return null;
  // presas, a rolagem compensa: as fotos não andam na tela, e a pessoa não sai do lugar
  if (antes.presas) return antes.rolagem + mudou;
  return antes.rolagem > fim ? antes.rolagem : null;
}
