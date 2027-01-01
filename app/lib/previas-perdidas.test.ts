import { expect, test, vi } from "vitest";
import { criarPreviasPerdidas } from "./previas-perdidas";

const montar = () => {
  const esperas: ((houveQueda: boolean) => void)[] = [];
  const desistir = vi.fn();
  const pedirDeNovo = vi.fn();
  const previas = criarPreviasPerdidas((respondeu) => {
    esperas.push(respondeu);
    return desistir;
  }, pedirDeNovo);
  return { previas, esperas, desistir, pedirDeNovo };
};

test("dadas as que falharam na queda, então uma espera só serve a todas, e todas são pedidas de novo na volta", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  for (const foto of ["a", "b", "c"]) previas.perdeu(foto);
  expect(esperas).toHaveLength(1);
  expect(pedirDeNovo).not.toHaveBeenCalled();
  esperas[0](true);
  expect(pedirDeNovo).toHaveBeenCalledExactlyOnceWith(["a", "b", "c"]);
});

test("dada a foto que não está no armazenamento, então ela é pedida de novo uma vez, e não para sempre", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](false);
  expect(pedirDeNovo).toHaveBeenLastCalledWith(["a"]);
  previas.perdeu("a");
  esperas[1](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(1);
  // outra, que falha junto com ela, ainda tem a vez dela
  previas.perdeu("a");
  previas.perdeu("b");
  esperas[2](false);
  expect(pedirDeNovo).toHaveBeenLastCalledWith(["b"]);
});

test("dada a que já foi pedida de novo sem queda, quando vem uma queda, então ela é pedida outra vez, e uma só", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](false);
  previas.perdeu("a");
  esperas[1](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(1);
  // quem percebe a queda é outra foto, que falhou nela
  previas.perdeu("b");
  esperas[2](true);
  expect(pedirDeNovo).toHaveBeenLastCalledWith(["a", "b"]);
  previas.perdeu("a");
  esperas[3](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(2);
});

test("dada a que já foi pedida de novo sem queda, quando o navegador avisa que a internet caiu, então ela é pedida outra vez, sem esperar que outra falhe", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](false);
  previas.perdeu("a");
  esperas[1](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(1);
  previas.caiuAInternet();
  // o endereço das fotos ainda tem que responder
  expect(pedirDeNovo).toHaveBeenCalledTimes(1);
  esperas[2](false);
  expect(pedirDeNovo).toHaveBeenLastCalledWith(["a"]);
  previas.perdeu("a");
  esperas[3](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(2);
});

test("dada a espera que outra foto já abriu, quando o navegador avisa no meio dela que a internet caiu, então a que já tinha sido pedida de novo vai junto, e uma vez só", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](false);
  previas.perdeu("a");
  esperas[1](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(1);
  previas.perdeu("b");
  previas.caiuAInternet();
  // nenhuma pergunta ficou sem resposta: só o navegador percebeu esta queda
  esperas[2](false);
  expect(pedirDeNovo).toHaveBeenLastCalledWith(["a", "b"]);
  previas.perdeu("a");
  esperas[3](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(2);
});

test("dada a que foi pedida de novo e ainda não veio, quando a internet cai, então ela tem mais uma vez, e uma só", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](false);
  previas.caiuAInternet();
  previas.perdeu("a");
  esperas[1](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(2);
  previas.perdeu("a");
  esperas[2](false);
  expect(pedirDeNovo).toHaveBeenCalledTimes(2);
});

test("dada a internet que cai sem nenhuma prévia perdida, ou com a espera já aberta, então não se abre outra", () => {
  const { previas, esperas } = montar();
  previas.caiuAInternet();
  expect(esperas).toHaveLength(0);
  previas.perdeu("a");
  previas.caiuAInternet();
  expect(esperas).toHaveLength(1);
});

test("dada outra queda, então as que já tinham sido pedidas de novo voltam a ser", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](true);
  previas.perdeu("a");
  esperas[1](true);
  expect(pedirDeNovo.mock.calls).toEqual([[["a"]], [["a"]]]);
});

test("dada outra queda, então só as que falharam nela são pedidas, e não as que já vieram", () => {
  const { previas, esperas, pedirDeNovo } = montar();
  previas.perdeu("a");
  esperas[0](true);
  previas.perdeu("b");
  esperas[1](true);
  expect(pedirDeNovo).toHaveBeenLastCalledWith(["b"]);
});

test("dada a tela que saiu, então a espera acaba; a que volta começa outra", () => {
  const { previas, esperas, desistir, pedirDeNovo } = montar();
  previas.largar();
  expect(desistir).not.toHaveBeenCalled();
  previas.perdeu("a");
  previas.largar();
  expect(desistir).toHaveBeenCalledTimes(1);
  previas.perdeu("b");
  esperas[1](true);
  expect(pedirDeNovo).toHaveBeenCalledExactlyOnceWith(["b"]);
});
