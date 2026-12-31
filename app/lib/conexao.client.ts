// Os pedidos que a tela de upload faz ao site, e como ela sabe o que caiu: a internet, só o
// site ou o login do admin.

import { SemResposta, type Causa } from "./fila-do-envio";
import { comPrazo } from "./resposta-do-site";

// Com o login vencido, a Cloudflare manda o navegador para a página de entrar, e um fetch
// comum falha igual a uma internet que caiu. Com o cabeçalho ela responde 401, e com o
// "manual" o redirecionamento chega aqui como o que ele é.
const AO_SITE = {
  headers: { "X-Requested-With": "XMLHttpRequest" },
  redirect: "manual",
  cache: "no-store",
} as const;

const PRAZO_DA_CONFERENCIA_MS = 15_000;

// Um pedido às ações do upload, uma vez só: quem repete é a fila. Resposta é o JSON do site, e
// a recusa dele diz sempre o `erro`. A página de erro do servidor, a da Cloudflare e a do login
// contam como nenhuma, também quando vêm em JSON.
export async function pedirAoSite(
  endereco: string,
  corpo: unknown,
  sinal?: AbortSignal,
): Promise<Record<string, unknown>> {
  async function pedir() {
    const resposta = await fetch(endereco, {
      ...AO_SITE,
      method: "POST",
      headers: { ...AO_SITE.headers, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: sinal,
    });
    const dados = await resposta.json<Record<string, unknown>>();
    if (!resposta.ok && typeof dados.erro !== "string") throw new Error("não é do site");
    return dados;
  }
  try {
    return await comPrazo(pedir());
  } catch {
    throw new SemResposta({ tipo: "servidor" });
  }
}

// O que o site respondeu à conferência: o status, o redirecionamento para o login, ou nada.
type RespostaDoSite = number | "redirecionou" | null;

export function causaDaQueda({
  site,
  armazenamento,
  online,
}: {
  site: RespostaDoSite;
  // nulo enquanto o endereço dele não apareceu: vem na primeira assinatura
  armazenamento: boolean | null;
  online: boolean;
}): Causa | null {
  if (site === "redirecionou" || site === 401) return "login";
  if (site === 204) {
    if (armazenamento !== false) return null;
    // no dev o site é o próprio computador, e responde também sem internet
    return online ? "site" : "internet";
  }
  if (site !== null || armazenamento === true) return "site";
  // Nenhum dos dois respondeu. Sem o segundo endereço, sobra o que o navegador acha.
  return armazenamento === false || !online ? "internet" : "site";
}

async function alcancar(endereco: string, opcoes: RequestInit): Promise<Response | null> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), PRAZO_DA_CONFERENCIA_MS);
  try {
    return await fetch(endereco, { ...opcoes, signal: controle.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

// `armazenamento` é a origem do bucket. O pedido a ele vai sem CORS: basta saber que alguém
// respondeu, e a recusa dele também serve.
export async function conferirConexao(
  site: string,
  armazenamento: string | null,
): Promise<Causa | null> {
  const [doSite, doArmazenamento] = await Promise.all([
    alcancar(site, AO_SITE),
    armazenamento === null
      ? null
      : alcancar(armazenamento, { method: "HEAD", mode: "no-cors", cache: "no-store" }),
  ]);
  return causaDaQueda({
    site: doSite && (doSite.type === "opaqueredirect" ? "redirecionou" : doSite.status),
    armazenamento: armazenamento === null ? null : doArmazenamento !== null,
    online: navigator.onLine,
  });
}

const ENTRE_PERGUNTAS_MS = 5_000;

// Avisa uma vez, quando o site responder. Devolve o jeito de parar de esperar.
export function esperarOSite(site: string, voltou: () => void): () => void {
  let esperando = true;
  let perguntando = false;
  const perguntar = async () => {
    if (perguntando) return;
    perguntando = true;
    const causa = await conferirConexao(site, null);
    perguntando = false;
    if (!esperando || causa !== null) return;
    parar();
    voltou();
  };
  const relogio = setInterval(perguntar, ENTRE_PERGUNTAS_MS);
  addEventListener("online", perguntar);
  function parar() {
    esperando = false;
    clearInterval(relogio);
    removeEventListener("online", perguntar);
  }
  return parar;
}

// Uma pergunta às ações do upload que não pode ficar sem resposta: a cada falha, espera o
// site voltar e pergunta de novo. Devolve o jeito de desistir.
export function perguntarAteResponder(
  endereco: string,
  corpo: unknown,
  respondeu: (resposta: Record<string, unknown>) => void,
): () => void {
  let desistiu = false;
  let pararDeEsperar = () => {};
  const perguntar = async () => {
    const resposta = await pedirAoSite(endereco, corpo).catch(() => null);
    if (desistiu) return;
    if (resposta !== null) respondeu(resposta);
    else pararDeEsperar = esperarOSite(endereco, perguntar);
  };
  void perguntar();
  return () => {
    desistiu = true;
    pararDeEsperar();
  };
}
