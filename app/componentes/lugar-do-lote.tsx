import type { ReactNode } from "react";
import { milhar } from "~/lib/formato";
import { dataPorExtensoPtBr, type DiaDoRetiro } from "~/lib/galeria";
import { opcaoDeLugar, type Mostrar } from "~/lib/tela-do-lote";
import { Campo } from "./campo";

// Os controles do modo à mão. No computador ficam em cima dos cartões, e grudam no
// alto; no celular, "Mostrar" e "Selecionar todos" ficam em cima dos cartões, e o
// resto vai para o pé. Os dois arranjos estão no HTML, e o CSS deixa um só: o outro
// não existe nem para o teclado nem para o leitor de tela.
export interface ModoAMao {
  marcados: number;
  dias: DiaDoRetiro[];
  momentos: { id: number; nome: string; dia: string; inicio: string }[];
  // o valor do seletor, ou vazio
  lugar: string;
  mostrar: Mostrar;
  aoEscolherLugar: (lugar: string) => void;
  aoMostrar: (mostrar: Mostrar) => void;
  aoColocar: () => void;
  aoTirarLugar: () => void;
  aoMarcarTodos: () => void;
  aoLimpar: () => void;
}

const contagem = (n: number) => `${milhar(n)} ${n === 1 ? "selecionado" : "selecionados"}`;

function Leve({
  desligado,
  aoTocar,
  children,
}: {
  desligado?: boolean;
  aoTocar: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" disabled={desligado} onClick={aoTocar} className="leve">
      {children}
    </button>
  );
}

function SeletorDeLugar({ modo, noPe = false }: { modo: ModoAMao; noPe?: boolean }) {
  return (
    <Campo
      rotulo={noPe ? undefined : "Lugar"}
      aria-label={noPe ? "Lugar" : undefined}
      largura={252}
      value={modo.lugar}
      onChange={(e) => modo.aoEscolherLugar(e.target.value)}
    >
      <option value="">escolha</option>
      {modo.dias.map((d) => (
        <optgroup key={d.ordinal} label={`${d.rotulo} (${dataPorExtensoPtBr(d.data)})`}>
          <option value={`dia:${d.ordinal}`}>{opcaoDeLugar(d.rotulo, null)}</option>
          {modo.momentos
            .filter((m) => m.dia === d.data)
            .map((m) => (
              <option key={m.id} value={`momento:${m.id}`}>
                {opcaoDeLugar(d.rotulo, m)}
              </option>
            ))}
        </optgroup>
      ))}
    </Campo>
  );
}

function BotoesDoLugar({ modo }: { modo: ModoAMao }) {
  return (
    <>
      <button
        type="button"
        disabled={modo.marcados === 0 || modo.lugar === ""}
        onClick={modo.aoColocar}
        className="botao"
      >
        Colocar no lugar
      </button>
      <Leve desligado={modo.marcados === 0} aoTocar={modo.aoTirarLugar}>
        Tirar o lugar
      </Leve>
    </>
  );
}

function FiltroDeMostrar({ modo }: { modo: ModoAMao }) {
  return (
    <Campo
      rotulo="Mostrar"
      largura={196}
      value={modo.mostrar}
      onChange={(e) => modo.aoMostrar(e.target.value as Mostrar)}
    >
      <option value="todos">todos</option>
      <option value="sem-lugar">sem lugar escolhido</option>
      <option value="sem-data">sem data</option>
      <option value="videos">vídeos</option>
    </Campo>
  );
}

export function EmCimaDosCartoes({ modo }: { modo: ModoAMao }) {
  return (
    <>
      <div className="alto so-largo">
        <div className="alto-linha">
          <div className="alto-marcados">
            <strong className="contagem">{contagem(modo.marcados)}</strong>
            <Leve aoTocar={modo.aoMarcarTodos}>Selecionar todos</Leve>
            <Leve desligado={modo.marcados === 0} aoTocar={modo.aoLimpar}>
              Limpar seleção
            </Leve>
          </div>
          <FiltroDeMostrar modo={modo} />
        </div>
        <div className="faixa-clara">
          <SeletorDeLugar modo={modo} />
          <BotoesDoLugar modo={modo} />
        </div>
      </div>
      <div className="cima so-estreito">
        <FiltroDeMostrar modo={modo} />
        <Leve aoTocar={modo.aoMarcarTodos}>Selecionar todos</Leve>
      </div>
    </>
  );
}

export function PeDoLugar({ modo }: { modo: ModoAMao }) {
  return (
    <div className="so-estreito">
      <div className="pe-linha">
        <strong className="contagem">{contagem(modo.marcados)}</strong>
        <Leve aoTocar={modo.aoLimpar}>Limpar seleção</Leve>
      </div>
      <SeletorDeLugar modo={modo} noPe />
      <div className="pe-botoes">
        <BotoesDoLugar modo={modo} />
      </div>
    </div>
  );
}
