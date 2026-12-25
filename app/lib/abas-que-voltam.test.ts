import { describe, expect, test } from "vitest";
import {
  aoChegar,
  aoMudarDeAltura,
  aoRolar,
  NO_LUGAR,
  type Escolha,
  type Rolagem,
} from "./abas-que-voltam";

// Uma página de 9000px, com as abas a 200px do começo dela, numa tela em que elas
// podem voltar. Cada número é onde a pessoa parou de rolar.
const TELA = { lugar: 200, fim: 8000, podem: true, daPessoa: true };

const rolar = (inicio: Rolagem, ...paradas: number[]) =>
  paradas.reduce((antes, rolagem) => aoRolar(antes, { ...TELA, rolagem }), inicio);

const NO_MEIO: Rolagem = { ...NO_LUGAR, rolagem: 3000 };

describe("aoRolar (as abas voltam quando a pessoa sobe)", () => {
  test("dada a pessoa no meio das fotos, então as abas aparecem depois de 24px subindo", () => {
    expect(rolar(NO_MEIO, 2976).presas).toBe(false);
    expect(rolar(NO_MEIO, 2975).presas).toBe(true);
    // também em passos curtos, que é como o dedo rola
    expect(rolar(NO_MEIO, 2990, 2980, 2970).presas).toBe(true);
    // e um aviso do navegador sem a página ter andado não zera a conta
    expect(rolar(NO_MEIO, 2988, 2988, 2975).presas).toBe(true);
  });

  test("dadas as abas presas no alto, então elas somem depois de 10px descendo", () => {
    const presas = rolar(NO_MEIO, 2900);
    expect(rolar(presas, 2910).presas).toBe(true);
    expect(rolar(presas, 2911).presas).toBe(false);
  });

  test("dado um sobe e desce curto, então elas não aparecem: a conta recomeça a cada troca de sentido", () => {
    // 20 para cima, 5 para baixo, 20 para cima
    expect(rolar(NO_MEIO, 2980, 2985, 2965).presas).toBe(false);
    // e, presas, um desce e sobe curto não as tira: 8 para baixo, 2 para cima, 8 para baixo
    const presas = rolar(NO_MEIO, 2900);
    expect(rolar(presas, 2908, 2906, 2914).presas).toBe(true);
  });

  test("dadas as abas ainda no lugar delas, então elas nunca aparecem presas", () => {
    // subindo de 260 até 230: já subiu 30, mas as abas estão a 200
    const perto = { ...NO_LUGAR, rolagem: 260 };
    expect(rolar(perto, 230).presas).toBe(true);
    expect(rolar(perto, 200).presas).toBe(false);
    // e, presas, elas soltam ao chegar no lugar
    const presas = rolar(NO_MEIO, 2900);
    expect(presas.presas).toBe(true);
    expect(rolar(presas, 200)).toEqual({ rolagem: 200, andou: 0, presas: false });
  });

  test("dado o elástico do iPhone no começo e no fim da página, então ele não conta como a pessoa subindo", () => {
    // passa 90px do fim e volta sozinho
    expect(rolar({ ...NO_LUGAR, rolagem: 7990 }, 8090, 8050, 8000).presas).toBe(false);
    // passa 80px do começo e volta; a pessoa desce de novo e nada ficou contado
    const depois = rolar({ ...NO_LUGAR, rolagem: 40 }, -80, 0);
    expect(depois).toEqual(NO_LUGAR);
  });

  test("dada uma página mais baixa do que a tela, então a rolagem guardada é zero, e nunca negativa", () => {
    expect(aoRolar(NO_LUGAR, { ...TELA, fim: -1, rolagem: 0 })).toEqual(NO_LUGAR);
  });

  test("dada a barra de endereço que some no fim da página, então a página que encurtou não conta como a pessoa subindo", () => {
    // a tela ganhou 60px de altura: o fim recua, e a rolagem recua com ele
    const noFim = { ...NO_LUGAR, rolagem: 8000 };
    expect(aoRolar(noFim, { ...TELA, fim: 7940, rolagem: 7940 })).toEqual({
      rolagem: 7940,
      andou: 0,
      presas: false,
    });
  });

  test("dada uma rolagem feita pela página (fechar a foto, restaurar, trocar de filtro), então ela não conta", () => {
    const daPagina = (antes: Rolagem, rolagem: number) =>
      aoRolar(antes, { ...TELA, rolagem, daPessoa: false });
    // subiu 1000px, mas quem rolou foi a página
    const depois = daPagina(NO_MEIO, 2000);
    expect(depois).toEqual({ rolagem: 2000, andou: 0, presas: false });
    // e a conta da pessoa recomeça dali
    expect(rolar(depois, 1980).presas).toBe(false);
    expect(rolar(depois, 1970).presas).toBe(true);
    // presas, a página descer não as esconde
    expect(daPagina(rolar(NO_MEIO, 2900), 3500).presas).toBe(true);
    // e o que a pessoa já tinha subido antes de a página rolar não se soma ao que sobe depois
    expect(rolar(daPagina(rolar(NO_MEIO, 2980), 2500), 2495).presas).toBe(false);
  });

  test("dado que elas não podem voltar (computador, celular deitado, miniatura com o foco do teclado), então elas nunca aparecem, e, se estavam presas, soltam", () => {
    const naoPodem = (antes: Rolagem, rolagem: number, daPessoa = true) =>
      aoRolar(antes, { ...TELA, rolagem, podem: false, daPessoa });
    expect(naoPodem(NO_MEIO, 2000).presas).toBe(false);
    // o celular virou com elas presas: a pessoa não rolou nada
    const presas = rolar(NO_MEIO, 2900);
    expect(naoPodem(presas, 2900, false)).toEqual({ rolagem: 2900, andou: 0, presas: false });
  });
});

describe("aoChegar (onde a página para quando as fotos de outro filtro chegam)", () => {
  // o sábado e o domingo, tocados no meio das fotos com as abas presas no alto
  const SABADO: Escolha = { endereco: "/fotos?dia=dia-2", presas: true, rolagem: 3000 };
  const DOMINGO: Escolha = { endereco: "/fotos?dia=dia-3", presas: true, rolagem: 3000 };
  // "antes" é o endereço das fotos que estavam na página
  const PAGINA = { antes: "/fotos", rolagem: 3000, lugar: 200, fim: 8000 };

  test("dado um filtro escolhido com as abas presas, quando as fotos dele chegam, então a página vai ao começo delas, e a escolha está atendida", () => {
    expect(aoChegar(SABADO, { ...PAGINA, endereco: SABADO.endereco })).toEqual({
      para: 200,
      escolha: null,
    });
  });

  test("dados dois toques seguidos com as abas presas, quando a resposta do primeiro chega depois do segundo, então a escolha do segundo continua valendo, e a página para no começo das fotos novas nas duas chegadas", () => {
    const primeira = aoChegar(DOMINGO, { ...PAGINA, endereco: SABADO.endereco });
    expect(primeira).toEqual({ para: 200, escolha: DOMINGO });
    const segunda = aoChegar(primeira.escolha, { ...PAGINA, endereco: DOMINGO.endereco });
    expect(segunda).toEqual({ para: 200, escolha: null });
  });

  test("dado um segundo toque que desfaz o primeiro, quando a resposta chega com as mesmas fotos, então a página não se mexe, e a escolha está atendida", () => {
    const nada: Escolha = { endereco: PAGINA.antes, presas: true, rolagem: 3000 };
    expect(aoChegar(nada, { ...PAGINA, endereco: PAGINA.antes })).toEqual({
      para: null,
      escolha: null,
    });
  });

  test("dada uma foto aberta ou fechada durante a espera, então a página não se mexe, e o filtro tocado continua valendo", () => {
    expect(aoChegar(SABADO, { ...PAGINA, endereco: PAGINA.antes })).toEqual({
      para: null,
      escolha: SABADO,
    });
  });

  // tocado com as abas no lugar delas, e a página um pouco rolada
  const NO_LUGAR_DELAS: Escolha = { ...SABADO, presas: false, rolagem: 190 };
  const CHEGOU = { ...PAGINA, endereco: SABADO.endereco, rolagem: 190 };

  test("dado um filtro escolhido com as abas no lugar delas, quando as fotos dele chegam, então a página não se mexe", () => {
    expect(aoChegar(NO_LUGAR_DELAS, CHEGOU)).toEqual({ para: null, escolha: null });
  });

  test("dado um filtro de poucas fotos escolhido com as abas no lugar delas, quando a página nova acaba antes de onde a pessoa está, então a página continua ali", () => {
    expect(aoChegar(NO_LUGAR_DELAS, { ...CHEGOU, fim: 120 })).toEqual({
      para: 190,
      escolha: null,
    });
  });

  test("dada a pessoa que rolou durante a espera, quando a página nova é curta, então a página não a puxa de volta, nem cresce além de onde estava no toque", () => {
    const curta = { ...CHEGOU, fim: 120 };
    // subiu até 150: fica em 150
    expect(aoChegar(NO_LUGAR_DELAS, { ...curta, rolagem: 150 }).para).toBe(150);
    // desceu até 700: para no ponto do toque, sem um vazio branco embaixo das fotos
    expect(aoChegar(NO_LUGAR_DELAS, { ...curta, rolagem: 700 }).para).toBe(190);
    // e, se a página nova passa do ponto do toque, para no fim dela
    expect(aoChegar(NO_LUGAR_DELAS, { ...curta, rolagem: 700, fim: 400 }).para).toBeNull();
  });
});

describe("aoMudarDeAltura (Extras abre ou fecha, e as fotos continuam as mesmas)", () => {
  test("dadas as abas presas no alto, então a rolagem compensa a mudança, e a pessoa não sai do lugar nas fotos", () => {
    const presas = rolar(NO_MEIO, 2900);
    expect(aoMudarDeAltura(presas, { mudou: 58, fim: 8058 })).toBe(2958);
    expect(aoMudarDeAltura(presas, { mudou: -58, fim: 7942 })).toBe(2842);
    expect(aoMudarDeAltura(presas, { mudou: 0, fim: 8000 })).toBeNull();
  });

  test("dadas as abas no lugar delas, então a página não rola, nem quando encolhe e acaba antes de onde a pessoa está", () => {
    const noFim = { ...NO_LUGAR, rolagem: 225 };
    expect(aoMudarDeAltura(noFim, { mudou: -6, fim: 219 })).toBe(225);
    expect(aoMudarDeAltura(noFim, { mudou: 58, fim: 283 })).toBeNull();
    expect(aoMudarDeAltura(noFim, { mudou: 0, fim: 225 })).toBeNull();
  });

  test("dada a pessoa no fim da página 1, quando ela passa para a página 2, que é mais curta, então as abas não mudaram de altura, e a página não cresce até onde ela estava", () => {
    const noFim = { ...NO_LUGAR, rolagem: 8000 };
    expect(aoMudarDeAltura(noFim, { mudou: 0, fim: 900 })).toBeNull();
  });
});
