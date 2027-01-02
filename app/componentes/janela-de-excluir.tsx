import { useEffect, useEffectEvent, useRef } from "react";
import type { useFetcher } from "react-router";
import { levarOFoco } from "~/lib/foco";
import { juntar } from "~/lib/na-tela";
import { type Pergunta, VER_OS_RETIROS } from "~/lib/outra-pessoa";
import type { Resposta } from "~/lib/resposta-do-formulario";
import { Dialogo } from "./dialogo";
import { Aviso } from "./frase-do-formulario";
import { levarAoTituloDaPagina, Problema } from "./problema";

// A pergunta de excluir das telas do admin. Ela diz o que vai junto, e o servidor só exclui o que ela
// mostrou: se outra pessoa mudou, a janela continua aberta, com a recusa e os dados de agora. Vai
// logo em cima da lista: é ali que ela diz que outra pessoa já tinha excluído.
export function JanelaDeExcluir({
  pergunta,
  campos,
  pedido,
  aoFechar,
}: {
  // nula: nada a perguntar, e a janela está fechada
  pergunta: Pergunta | null;
  // o que o pedido leva, além do intent
  campos: Record<string, string>;
  pedido: ReturnType<typeof useFetcher<Resposta<string>>>;
  aoFechar: () => void;
}) {
  // o reset() do pedido a deixa nula
  const resposta = pedido.data ?? null;
  const excluiu = resposta !== null && "ok" in resposta ? resposta : null;
  const recusa = resposta !== null && "erro" in resposta ? resposta : null;
  const excluindo = pedido.state !== "idle";

  const saiu = useEffectEvent(aoFechar);
  useEffect(() => {
    if (excluiu !== null) saiu();
  }, [excluiu]);
  // O botão que tinha o foco saiu da tela com a linha dele. Vale depois de a janela fechar, porque
  // ela devolve o foco a ele.
  const aviso = useRef<HTMLDivElement>(null);
  const fechada = pergunta === null;
  useEffect(() => {
    if (!fechada || excluiu === null) return;
    if (excluiu.salvo !== null && aviso.current) levarOFoco(aviso.current);
    else levarAoTituloDaPagina();
  }, [fechada, excluiu]);

  return (
    <>
      <div ref={aviso} role="status" tabIndex={-1}>
        {excluiu?.salvo && <Aviso>{excluiu.salvo}</Aviso>}
      </div>
      <Dialogo
        aberto={!fechada}
        aoFechar={aoFechar}
        // não há mais o que cancelar
        travado={excluindo}
        titulo={pergunta === null ? "" : juntar(pergunta.titulo)}
      >
        {pergunta !== null && (
          <pedido.Form method="post">
            <input type="hidden" name="intent" value="excluir" />
            {Object.entries(campos).map(([nome, valor]) => (
              <input key={nome} type="hidden" name={nome} value={valor} />
            ))}
            {/* sempre montada: o leitor de tela só diz o que entra numa caixa que já estava lá */}
            <div role="alert">
              {recusa !== null && (
                <Problema
                  titulo={recusa.erro}
                  acao={recusa.sumiu === "edicao" ? VER_OS_RETIROS : null}
                />
              )}
            </div>
            <p>{juntar(pergunta.linha)}</p>
            <div className="janela-botoes">
              <button
                type="button"
                disabled={excluindo}
                onClick={aoFechar}
                className={pergunta.pode ? "botao" : "botao botao-cheio"}
              >
                {pergunta.pode ? "Cancelar" : "Fechar"}
              </button>
              {pergunta.pode && (
                // continua com o foco: o site ainda pode recusar
                <button
                  type="submit"
                  aria-disabled={excluindo || undefined}
                  onClick={(e) => excluindo && e.preventDefault()}
                  className="botao botao-cheio"
                >
                  {excluindo ? "Excluindo" : "Excluir"}
                </button>
              )}
            </div>
          </pedido.Form>
        )}
      </Dialogo>
    </>
  );
}
