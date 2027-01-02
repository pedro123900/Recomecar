import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  abrirCampos,
  mandarCampos,
  relerCampos,
  responderCampos,
  type Valores,
} from "~/lib/campos";
import type { Resposta } from "~/lib/resposta-do-formulario";

// Um formulário do admin que pode estar aberto em duas telas. `noBanco` é o que a tela leu por
// último. `nomeiam` são os campos que dizem de quem é o formulário, como em juntarCampos.
export function useCampos<C extends string>(
  noBanco: Valores<C>,
  resposta: Resposta<C> | undefined,
  nomeiam: NoInfer<C>[],
) {
  const [campos, setCampos] = useState(() => abrirCampos(noBanco));
  const [visto, setVisto] = useState({ noBanco, resposta });
  const leu = JSON.stringify(noBanco) !== JSON.stringify(visto.noBanco);
  if (leu || resposta !== visto.resposta) {
    setVisto({ noBanco, resposta });
    setCampos((antes) => {
      const chegou = resposta !== undefined && resposta !== visto.resposta;
      const respondida = chegou ? responderCampos(antes, resposta) : antes;
      return leu ? relerCampos(respondida, noBanco, "leitura", nomeiam) : respondida;
    });
  }

  const mudar = (campo: C, valor: string) =>
    setCampos((antes) => ({ ...antes, valem: { ...antes.valem, [campo]: valor } }));

  // Numa internet lenta, a pessoa digita antes de o React assumir os campos.
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const { elements } = formulario.current!;
    for (const campo of Object.keys(noBanco) as C[]) {
      const naTela = elements.namedItem(campo) as HTMLInputElement | RadioNodeList | null;
      if (naTela === null) continue;
      const caixa = naTela instanceof HTMLInputElement && naTela.type === "checkbox";
      mudar(campo, caixa ? (naTela.checked ? "1" : "0") : naTela.value);
    }
  }, []);

  return {
    ...campos,
    // para o Form
    formulario: { ref: formulario, onSubmit: () => setCampos(mandarCampos) },
    mudar,
    // para pôr num input ou num select
    campo: (nome: C) => ({
      name: nome,
      value: campos.valem[nome],
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => mudar(nome, e.target.value),
    }),
    // e num input de marcar
    caixa: (nome: C) => ({
      name: nome,
      type: "checkbox",
      checked: campos.valem[nome] === "1",
      onChange: (e: ChangeEvent<HTMLInputElement>) => mudar(nome, e.target.checked ? "1" : "0"),
    }),
  };
}

// O que a tela mostrava em cada campo, para o servidor saber em qual a pessoa mexeu.
export const Eram = ({ campos }: { campos: Record<string, string> }) =>
  Object.entries(campos).map(([campo, valor]) => (
    <input key={campo} type="hidden" name={`era_${campo}`} value={valor} />
  ));
