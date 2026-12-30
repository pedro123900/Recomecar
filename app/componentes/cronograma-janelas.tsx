import { Fragment, useEffect, useId, useRef } from "react";
import { levarOFoco } from "~/lib/foco";
import { juntar } from "~/lib/na-tela";
import {
  aJanela,
  type Evento,
  type Janela,
  type Pergunta,
} from "~/lib/tela-do-cronograma";
import { Dialogo } from "./dialogo";
import { IconeArrowBendDownRight } from "./icones";
import { Resposta } from "./resposta";

// A do choque, que o site devolve quando o momento novo cai no horário de outro, e a de
// excluir. As duas mostram o que muda antes de gravar.
export function JanelaDoCronograma({
  janela,
  aoAcontecer,
}: {
  janela: Janela | null;
  aoAcontecer: (evento: Evento) => void;
}) {
  const naTela = janela === null ? null : aJanela(janela);
  return (
    <Dialogo
      aberto={naTela !== null}
      aoFechar={() => aoAcontecer({ tipo: "fechou-janela" })}
      titulo={naTela?.titulo ?? ""}
    >
      {naTela !== null && (
        <>
          {naTela.linhas.map((linha) => (
            <p key={linha}>{juntar(linha)}</p>
          ))}
          {naTela.pergunta !== null && (
            <Respostas
              // a segunda tela é outra pergunta, e o foco vai para ela
              key={naTela.sair.faz}
              titulo={naTela.titulo}
              pergunta={naTela.pergunta}
              aoEscolher={(valor) => aoAcontecer({ tipo: "escolheu", valor })}
            />
          )}
          <div className="janela-botoes">
            <button
              type="button"
              onClick={() => aoAcontecer({ tipo: naTela.sair.faz })}
              className="botao"
            >
              {naTela.sair.rotulo}
            </button>
            <button
              type="button"
              aria-disabled={!naTela.confirmar.ligado || undefined}
              onClick={() => aoAcontecer({ tipo: "confirmou" })}
              className="botao botao-cheio"
            >
              {naTela.confirmar.rotulo}
            </button>
          </div>
        </>
      )}
    </Dialogo>
  );
}

function Respostas({
  titulo,
  pergunta: { texto, marcada, opcoes, efeito },
  aoEscolher,
}: {
  titulo: string;
  pergunta: Pergunta;
  aoEscolher: (valor: string) => void;
}) {
  const id = useId();
  const grupo = useRef<HTMLDivElement>(null);
  // Vai para a que já estava marcada ou para a primeira, sem marcar. Na janela que ainda vai
  // abrir isto não faz nada: ali quem leva o foco é o navegador.
  useEffect(() => {
    const respostas = [...grupo.current!.querySelectorAll("input")];
    levarOFoco(respostas.find((r) => r.checked) ?? respostas[0]);
  }, []);
  return (
    <>
      {texto !== null && <p id={id}>{juntar(texto)}</p>}
      <div
        ref={grupo}
        role="radiogroup"
        aria-label={texto === null ? titulo : undefined}
        aria-labelledby={texto === null ? undefined : id}
        className={texto === null ? "respostas" : "respostas lado-a-lado"}
      >
        {opcoes.map(({ valor, partes }) => (
          <Resposta
            key={valor}
            grupo={id}
            marcada={marcada === valor}
            aoEscolher={() => aoEscolher(valor)}
          >
            {/* dois momentos podem ter o mesmo nome */}
            {partes.map(({ nome, linhas }, i) => (
              <Fragment key={i}>
                <b>{nome} </b>
                {linhas.map((linha) => (
                  <span key={linha}>{juntar(linha)} </span>
                ))}
              </Fragment>
            ))}
          </Resposta>
        ))}
      </div>
      {/* sempre montada: o leitor de tela só diz o que entra numa caixa que já estava lá */}
      {efeito !== null && (
        <p aria-live="polite" className="fala">
          {efeito !== "" && (
            <>
              <IconeArrowBendDownRight tamanho={16} />
              <span>{efeito}</span>
            </>
          )}
        </p>
      )}
    </>
  );
}
