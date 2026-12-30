// O que a tela do cronograma faz quando o site não responde: a internet caiu, a resposta
// demorou demais ou veio de outro lugar (o login de um Wi-Fi, um erro da Cloudflare).

import { isRouteErrorResponse } from "react-router";

export const SEM_RESPOSTA =
  "O site não respondeu, e a mudança pode não ter sido salva. Confira a internet e tente de novo.";

export const PRAZO_MS = 20_000;

class PrazoEsgotado extends Error {}

export function comPrazo<T>(pedido: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const relogio = setTimeout(() => reject(new PrazoEsgotado()), PRAZO_MS);
    pedido.then(resolve, reject).finally(() => clearTimeout(relogio));
  });
}

// O que o React Router lança quando não houve resposta do site. O erro que veio do site
// é outro: a edição que não existe (404) e a falha no servidor, que ele já embrulhou.
export function naoRespondeu(erro: unknown): boolean {
  if (erro instanceof PrazoEsgotado || erro instanceof TypeError) return true;
  if (isRouteErrorResponse(erro)) return erro.status >= 500;
  return erro instanceof Error && erro.message === "Unable to decode turbo-stream response";
}

// A última leitura de cada edição. Quando a rede falha, a tela fica com ela, em vez de
// dar lugar à página de erro.
export function guardarLeituras<L extends object>() {
  const guardadas = new Map<string, L>();
  // o que veio na última resposta de uma ação
  const respondidas = new Map<string, Partial<L>>();
  let noMeio = 0;
  return {
    async ler(edicao: string, pedir: () => Promise<L>): Promise<L> {
      noMeio++;
      const antes = respondidas.get(edicao);
      try {
        const lida = await comPrazo(pedir());
        // a ação que respondeu no meio trouxe um cronograma mais novo que o desta leitura
        const agora = respondidas.get(edicao);
        const leitura = { ...lida, ...(agora !== antes && agora) };
        guardadas.set(edicao, leitura);
        return leitura;
      } catch (erro) {
        const guardada = guardadas.get(edicao);
        if (guardada === undefined || !naoRespondeu(erro)) throw erro;
        return guardada;
      } finally {
        noMeio--;
      }
    },
    // Falso para a leitura que veio com a página, mesmo igual: quem a mostra ainda vai
    // receber a cópia que o ler devolve, quando o roteador terminar de abrir.
    guardou(leitura: L): boolean {
      return [...guardadas.values()].includes(leitura);
    },
    // O que veio na resposta de uma ação é mais novo que a última leitura. Sem isto, com
    // a gravação que deu certo e a leitura que falhou, a lista voltaria à hora velha.
    trocar(edicao: string, novos: Partial<L>): void {
      respondidas.set(edicao, novos);
      const guardada = guardadas.get(edicao);
      if (guardada !== undefined) guardadas.set(edicao, { ...guardada, ...novos });
    },
    // Trocar de dia não lê nada: os momentos de todos os dias já estão na tela. Com uma
    // leitura no meio, o roteador a cancela, e quem lê é a própria troca.
    precisa(de: URL, para: URL): boolean {
      const soODia = de.pathname === para.pathname && de.search !== para.search;
      return noMeio > 0 || !soODia;
    },
  };
}
