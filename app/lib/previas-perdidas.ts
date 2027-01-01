// As prévias da segunda aba que não vieram: quando o endereço das fotos volta a responder, elas
// são pedidas de novo. Sem isto, só recarregar a página as traria, e o lote montado na outra
// aba se perderia.

// Uma foto que não está no armazenamento falha sempre. Sem queda nenhuma, cada uma é pedida de
// novo uma vez só: a conexão pode ter caído e voltado antes da pergunta. Se falha outra vez, ela
// espera a próxima queda que a tela perceber.
export function criarPreviasPerdidas(
  // chama quando as fotos voltam a responder, e diz se houve queda; devolve o jeito de desistir
  esperar: (respondeu: (houveQueda: boolean) => void) => () => void,
  pedirDeNovo: (chaves: string[]) => void,
) {
  const perdidas = new Set<string>();
  // as que já tiveram a vez: cada queda dá outra a todas
  const jaPedidas = new Set<string>();
  let desistir: (() => void) | null = null;
  // uma espera só serve a todas
  function esperarAVolta() {
    desistir ??= esperar((houveQueda) => {
      desistir = null;
      if (houveQueda) jaPedidas.clear();
      const chaves = [...perdidas].filter((c) => !jaPedidas.has(c));
      for (const c of chaves) {
        perdidas.delete(c);
        jaPedidas.add(c);
      }
      if (chaves.length > 0) pedirDeNovo(chaves);
    });
  }
  return {
    perdeu(chave: string) {
      perdidas.add(chave);
      esperarAVolta();
    },
    // O navegador avisou. Conta a queda, e não a volta: o aviso da volta pode chegar depois da
    // resposta das fotos, e a mesma queda contaria duas vezes.
    caiuAInternet() {
      jaPedidas.clear();
      if (perdidas.size > 0) esperarAVolta();
    },
    largar() {
      desistir?.();
      desistir = null;
      perdidas.clear();
    },
  };
}
