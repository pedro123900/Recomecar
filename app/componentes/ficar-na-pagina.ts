import { useEffect, useEffectEvent, useRef } from "react";
import { useBlocker, useLocation, useNavigate, useNavigation } from "react-router";
import { guardarOLugar, lerOLugar } from "~/lib/lugar-na-historia";

// Ninguém sai da página no meio do envio sem querer. Fechar a aba perde o resto do lote, e o
// navegador pergunta. O Voltar não sai: a tela levaria o lote embora, e quem voltasse o
// acharia vazio e enviaria tudo de novo. Se mesmo assim a tela sair, o envio para junto, em
// vez de seguir sem janela.
export function useFicarNaPagina(enviando: boolean, aoTentarSair: () => void) {
  useEffect(() => {
    if (!enviando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [enviando]);

  const tentou = useEffectEvent(aoTentarSair);
  // Voltar para esta mesma página não é sair: é o endereço que volta ao lugar dele.
  const saida = useBlocker(
    ({ currentLocation, nextLocation }) =>
      enviando && nextLocation.pathname !== currentLocation.pathname,
  );
  useEffect(() => {
    if (saida.state !== "blocked") return;
    saida.reset();
    tentou();
  }, [saida]);

  // O lugar se lê quando a página chega: com o Voltar já pedido, o endereço é o da outra.
  const agora = useLocation();
  const lugar = useRef<number | string>(0);
  useEffect(() => {
    lugar.current = lerOLugar();
  }, [agora]);
  const guarda = useRef<ReturnType<typeof guardarOLugar>>(null);
  useEffect(() => {
    if (!enviando) return;
    guarda.current?.largar();
    const esta = (guarda.current = guardarOLugar(lugar.current));
    return () => esta.terminar();
  }, [enviando]);
  useEffect(() => () => guarda.current?.largar(), []);

  // A saída pedida por um link antes do envio, numa rede lenta: vale o que a pessoa pediu por
  // último. O aviso do roteador pode chegar com o envio já andando.
  const { location: indoPara } = useNavigation();
  const saindo = indoPara !== undefined && indoPara.pathname !== agora.pathname;
  const navegar = useNavigate();
  const ficar = useEffectEvent(() => {
    // pelo Voltar, quem corrige é a guarda: aqui, esta página seria gravada em cima da outra
    if (lerOLugar() !== lugar.current) return;
    void navegar(agora, {
      replace: true,
      preventScrollReset: true,
      defaultShouldRevalidate: false,
    });
  });
  useEffect(() => {
    if (enviando && saindo) ficar();
  }, [enviando, saindo]);
}
