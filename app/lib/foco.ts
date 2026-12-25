// O anel de foco é de quem usa o teclado, e o navegador sabe quando mostrá-lo,
// menos o Safari: ele mostra em todo foco que o site dá, mesmo depois de um
// toque. A foto aberta dá dois, no Fechar ao abrir e na miniatura ao fechar.
// Navegador antigo, que não conhece focusVisible, segue a regra dele.
let peloTeclado = false;

// no servidor não há janela
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => (peloTeclado = true), true);
  window.addEventListener("pointerdown", () => (peloTeclado = false), true);
}

export function levarOFoco(alvo: HTMLElement) {
  alvo.focus({ focusVisible: peloTeclado } as FocusOptions);
}
