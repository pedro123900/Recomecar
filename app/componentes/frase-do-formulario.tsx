import { useEffect, useRef } from "react";
import { levarOFoco } from "~/lib/foco";
import { juntar } from "~/lib/na-tela";
import { VER_OS_RETIROS } from "~/lib/outra-pessoa";
import type { Resposta } from "~/lib/resposta-do-formulario";
import { IconeArrowBendDownRight } from "./icones";
import { Problema } from "./problema";

// O que a tela responde, embaixo dos botões do formulário de que fala. A página não volta ao alto, e
// o foco fica no botão: se a frase nasce fora da vista, rola só até ela. A caixa fica sempre montada,
// porque o leitor de tela só diz com segurança o que entra numa que já estava lá.
export function FraseDoFormulario({
  resposta,
  erro = null,
  avisos = [],
  acao = null,
  botoesSairam = false,
}: {
  // a que trouxe a frase: outra igual também rola
  resposta: unknown;
  erro?: string | null;
  avisos?: string[];
  acao?: { para: string; rotulo: string } | null;
  // se o botão que saiu da tela tinha o foco, ele vem para a frase
  botoesSairam?: boolean;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const temFrase = erro !== null || avisos.length > 0;
  useEffect(() => {
    if (!temFrase || caixa.current === null) return;
    if (botoesSairam && document.activeElement === document.body) {
      levarOFoco(caixa.current, { preventScroll: true });
    }
    caixa.current.scrollIntoView({ block: "nearest" });
  }, [resposta, temFrase, botoesSairam]);
  return (
    <div ref={caixa} role="status" tabIndex={-1} className="frase-do-formulario">
      {erro !== null && <Problema titulo={erro} acao={acao} />}
      {avisos.map((aviso) => (
        <Aviso key={aviso}>{aviso}</Aviso>
      ))}
    </div>
  );
}

export const Aviso = ({ children }: { children: string }) => (
  <p className="fala">
    <IconeArrowBendDownRight tamanho={16} />
    <span>{juntar(children)}</span>
  </p>
);

// A dos formulários de edição, de evento e de álbum. Sem resposta, a caixa espera vazia.
export function FraseDaResposta({ resposta }: { resposta: Resposta<string> | undefined }) {
  if (resposta === undefined) return <FraseDoFormulario resposta={resposta} />;
  if ("erro" in resposta) {
    const acao = resposta.sumiu === "edicao" ? VER_OS_RETIROS : null;
    return (
      <FraseDoFormulario
        resposta={resposta}
        erro={resposta.erro}
        acao={acao}
        botoesSairam={foiExcluido(resposta)}
      />
    );
  }
  const avisos = [resposta.salvo, resposta.aviso].filter((frase) => frase !== null);
  return <FraseDoFormulario resposta={resposta} avisos={avisos} />;
}

// Outra pessoa excluiu o que estava sendo editado: os botões daquele formulário saem, porque não há
// mais o que salvar, e o digitado fica.
export const foiExcluido = (resposta: Resposta<string> | undefined): boolean =>
  resposta !== undefined && "erro" in resposta && resposta.sumiu === "isto";
