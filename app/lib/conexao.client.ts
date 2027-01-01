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

// O login do admin venceu: quem respondeu foi a Cloudflare, e o pedido nem chegou ao site.
// Para a fila é uma falta de resposta como as outras, e quem diz a causa é a conferência.
export class LoginVencido extends SemResposta {
  constructor() {
    super({ tipo: "servidor" });
  }
}

const pedeLogin = (resposta: Response) =>
  resposta.type === "opaqueredirect" || resposta.status === 401;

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
    if (pedeLogin(resposta)) throw new LoginVencido();
    const dados = await resposta.json<Record<string, unknown>>();
    if (!resposta.ok && typeof dados.erro !== "string") throw new Error("não é do site");
    return dados;
  }
  try {
    return await comPrazo(pedir());
  } catch (erro) {
    throw erro instanceof LoginVencido ? erro : new SemResposta({ tipo: "servidor" });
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

// Quem tem uma frase para mostrar não espera mais que isto para saber se foi o login.
const PRAZO_DO_LOGIN_MS = 3_000;

// A leitura da lista é do roteador, e nela o login vencido falha igual a uma internet que
// caiu. Só perguntando se sabe.
export async function venceuOLogin(site: string): Promise<boolean> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const cansou = new Promise<false>((dizer) => {
    relogio = setTimeout(() => dizer(false), PRAZO_DO_LOGIN_MS);
  });
  const venceu = conferirConexao(site, null).then((causa) => causa === "login");
  return Promise.race([venceu, cansou]).finally(() => clearTimeout(relogio));
}

const ENTRE_PERGUNTAS_MS = 5_000;

// Pergunta de 5 em 5 segundos, e na hora em que o navegador avisa que a internet voltou ou a
// pessoa volta para esta aba: ela pode ter acabado de entrar de novo na outra. Essa sai também
// com outra ainda no ar, e só a última vale: a de antes pode responder pelo login que já não
// está vencido. Para quando `basta` diz que sim. Devolve o jeito de parar antes, e o de
// perguntar já.
function insistir<R>(pergunta: () => Promise<R>, basta: (resposta: R) => boolean) {
  let ultima = 0;
  let noAr = false;
  const perguntar = async () => {
    const esta = ++ultima;
    noAr = true;
    const resposta = await pergunta();
    if (esta !== ultima) return;
    noAr = false;
    if (basta(resposta)) parar();
  };
  const seVoltou = () => {
    if (!document.hidden) void perguntar();
  };
  const relogio = setInterval(() => {
    if (!noAr) void perguntar();
  }, ENTRE_PERGUNTAS_MS);
  addEventListener("online", perguntar);
  addEventListener("visibilitychange", seVoltou);
  function parar() {
    // a que ainda está no ar não conta mais
    ultima++;
    clearInterval(relogio);
    removeEventListener("online", perguntar);
    removeEventListener("visibilitychange", seVoltou);
  }
  return { parar, perguntar };
}

// Avisa uma vez, quando o site responder. A cada pergunta sem sucesso, `aindaNao` ouve a causa:
// a internet pode voltar com o login já vencido. Devolve o jeito de parar de esperar.
export function esperarOSite(
  site: string,
  voltou: () => void,
  aindaNao?: (causa: Causa) => void,
): () => void {
  return insistir(
    () => conferirConexao(site, null),
    (causa) => {
      if (causa === null) voltou();
      else aindaNao?.(causa);
      return causa === null;
    },
  ).parar;
}

// Avisa uma vez, quando o endereço das fotos responder, e diz se houve queda: alguma pergunta
// ficou sem resposta, ou a de antes ainda não voltou quando a seguinte já respondeu. A primeira
// é já. Qualquer resposta serve, também a recusa.
export function esperarAsFotos(
  origem: string,
  respondeu: (houveQueda: boolean) => void,
): () => void {
  let semResposta = 0;
  const { parar, perguntar } = insistir(
    async () => {
      semResposta++;
      const resposta = await alcancar(origem, {
        method: "HEAD",
        mode: "no-cors",
        cache: "no-store",
      });
      if (resposta !== null) semResposta--;
      return resposta;
    },
    (resposta) => {
      if (resposta !== null) respondeu(semResposta > 0);
      return resposta !== null;
    },
  );
  void perguntar();
  return parar;
}

// Uma pergunta às ações do upload que não pode ficar sem resposta: depois de uma falha, confere
// se o site voltou e pergunta de novo. `aindaNao` ouve a causa de cada uma. Devolve o jeito de
// desistir.
export function perguntarAteResponder(
  endereco: string,
  corpo: unknown,
  respondeu: (resposta: Record<string, unknown>) => void,
  aindaNao?: (causa: Causa) => void,
): () => void {
  let falhou = false;
  const { parar, perguntar } = insistir(
    async (): Promise<Record<string, unknown> | Causa> => {
      const causa = falhou ? await conferirConexao(endereco, null) : null;
      if (causa !== null) return causa;
      return pedirAoSite(endereco, corpo).catch((erro): Causa => {
        falhou = true;
        return erro instanceof LoginVencido ? "login" : "site";
      });
    },
    (resposta) => {
      if (typeof resposta === "string") {
        aindaNao?.(resposta);
        return false;
      }
      respondeu(resposta);
      return true;
    },
  );
  void perguntar();
  return parar;
}
