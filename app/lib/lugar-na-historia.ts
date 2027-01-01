// O lugar desta página na história do navegador, com um envio no meio. O roteador segura o Voltar
// desfazendo o passo. Com vários toques seguidos, o navegador pode largar o desfazer no caminho,
// e o endereço fica no de outra página, com esta na tela.

const CONFERIR_MS = 500;

interface Navegador {
  history: Pick<History, "state" | "go">;
  location: Pick<Location, "href">;
}

type Lugar = number | string;

// A posição, que o roteador grava em cada página. Um filtro que termina no meio do envio troca o
// endereço, e ela não muda. É um detalhe interno dele: se não vier, vale o endereço.
export function lerOLugar({ history, location }: Navegador = window): Lugar {
  const posicao: unknown = history.state?.idx;
  return typeof posicao === "number" ? posicao : location.href;
}

// quantos passos dar para voltar ao lugar; só pelo endereço, supõe que a pessoa voltou uma página
function passosAte(lugar: Lugar, agora: Lugar): number {
  if (agora === lugar) return 0;
  return typeof agora === "number" && typeof lugar === "number" ? lugar - agora : 1;
}

// Começa junto com o envio. `lugar` é o desta página, lido quando ela chegou. Numa rede lenta, a
// pessoa pode ter pedido o Voltar antes de enviar: o endereço já é o da outra, que ainda vem e
// levaria esta embora. Vale o que ela pediu por último, e a volta é na hora.
export function guardarOLugar(lugar: Lugar, navegador: Navegador = window) {
  const faltam = () => passosAte(lugar, lerOLugar(navegador));
  let estavaFora = false;
  let terminou = false;
  const jaFaltam = faltam();
  if (jaFaltam !== 0) navegador.history.go(jaFaltam);
  // Só corrige na segunda conferida seguida: na primeira, o roteador pode estar desfazendo.
  const relogio = setInterval(() => {
    const passos = faltam();
    if (passos !== 0 && estavaFora) navegador.history.go(passos);
    estavaFora = passos !== 0;
    if (terminou && !estavaFora) largar();
  }, CONFERIR_MS);
  const largar = () => clearInterval(relogio);
  return {
    // Com o envio terminado, o Voltar é livre. Se o endereço ficou fora do lugar, falta a volta
    // dele: sem ela, o próximo Voltar mudaria o endereço, e não a tela.
    terminar() {
      terminou = true;
      if (faltam() === 0) largar();
    },
    largar,
  };
}
