import { useId } from "react";
import { IconeMinus, IconePlus } from "./icones";

// A hora do navegador, sem o relógio dele, entre um botão de menos e um de mais. Quem
// faz a conta dos 5 minutos é tela-do-cronograma.ts.
export function CampoDeHora({
  rotulo,
  valor,
  travado,
  aoMudar,
  aoAndar,
}: {
  rotulo: string;
  valor: string;
  travado: boolean;
  aoMudar: (valor: string) => void;
  aoAndar: (minutos: 5 | -5) => void;
}) {
  const id = useId();
  return (
    <div className="hora">
      <label htmlFor={id}>{rotulo}</label>
      <div className="hora-caixa">
        <button
          type="button"
          aria-label={`${rotulo} 5 min antes`}
          aria-disabled={travado || undefined}
          onClick={() => aoAndar(-5)}
        >
          <IconeMinus tamanho={18} />
        </button>
        <input
          id={id}
          type="time"
          value={valor}
          readOnly={travado}
          onChange={(e) => aoMudar(e.target.value)}
        />
        <button
          type="button"
          aria-label={`${rotulo} 5 min depois`}
          aria-disabled={travado || undefined}
          onClick={() => aoAndar(5)}
        >
          <IconePlus tamanho={18} />
        </button>
      </div>
    </div>
  );
}
