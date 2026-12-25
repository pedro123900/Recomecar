import type { Ref } from "react";
import { juntar } from "~/lib/na-tela";
import type { ColunaDoLote as OQueMostrar } from "~/lib/tela-do-lote";
import {
  textoDaLeitura,
  tituloDasBarradas,
  tituloDosRecusados,
  tituloDosRepetidos,
} from "~/lib/upload";
import { Caixa } from "./caixa";
import { IconeArrowBendDownRight, IconeImages } from "./icones";
import { Problema } from "./problema";

// A coluna do lote: escolher, o que foi lido, os problemas, os avisos e o modo à
// mão. O que aparece em cada momento vem pronto (colunaDoLote, em tela-do-lote.ts).
export function ColunaDoLote({
  mostra,
  leitura,
  leituras,
  resumo,
  fim,
  recusados,
  barradas,
  repetidos,
  avisos,
  manual,
  escolher,
  aoEscolher,
  aoOrganizar,
}: {
  mostra: OQueMostrar;
  leitura: { lidos: number; total: number };
  // quantas vezes a pessoa já escolheu arquivos: uma leitura nova fecha as listas, e a
  // curta (só vídeos ou recusados) não chega a tirá-las da tela
  leituras: number;
  resumo: { escolhidos: string; paraEnviar: string };
  fim: string | null;
  recusados: string[];
  barradas: string[];
  repetidos: string[];
  avisos: string[];
  manual: boolean;
  // fechada a janela do envio, o foco volta para este botão
  escolher: Ref<HTMLButtonElement>;
  aoEscolher: () => void;
  aoOrganizar: (manual: boolean) => void;
}) {
  return (
    <div className="coluna">
      <button
        type="button"
        ref={escolher}
        disabled={!mostra.podeEscolher}
        onClick={aoEscolher}
        className={mostra.cheio === "escolher" ? "botao botao-cheio" : "botao"}
      >
        <IconeImages tamanho={20} />
        Escolher arquivos
      </button>
      {mostra.explicacao && (
        <p className="explicacao">
          Escolher os arquivos não envia nada. Antes do envio, a tela lê a data de
          cada um e mostra para onde ele vai.
        </p>
      )}

      {mostra.frase === "leitura" && (
        <p role="status" className="coluna-lendo">
          {juntar(textoDaLeitura(leitura.lidos, leitura.total))}
        </p>
      )}
      {mostra.frase === "fim" && fim && (
        <p role="status" className="coluna-resumo">
          {juntar(fim)}
        </p>
      )}
      {mostra.frase === "resumo" && (
        <>
          <p className="coluna-resumo">{resumo.escolhidos}</p>
          <p className="coluna-para-enviar">{resumo.paraEnviar}</p>
        </>
      )}

      {mostra.problemas && (
        <>
          {recusados.length > 0 && (
            <Problema
              key={`recusados:${leituras}`}
              titulo={tituloDosRecusados(recusados.length)}
              arquivos={recusados}
            />
          )}
          {barradas.length > 0 && (
            <Problema
              key={`barradas:${leituras}`}
              titulo={tituloDasBarradas(barradas.length)}
              arquivos={barradas}
            />
          )}
          {repetidos.length > 0 && (
            <Problema
              key={`repetidos:${leituras}`}
              titulo={tituloDosRepetidos(repetidos.length)}
              arquivos={repetidos}
            />
          )}
          {avisos.length > 0 && (
            <div className="avisos">
              {avisos.map((aviso) => (
                <p key={aviso} role="status">
                  <IconeArrowBendDownRight tamanho={16} />
                  <span>{aviso}</span>
                </p>
              ))}
            </div>
          )}
        </>
      )}

      {mostra.cartoes && (
        <>
          <label className="organizar">
            <Caixa checked={manual} onChange={(e) => aoOrganizar(e.target.checked)} />
            Organizar manualmente
          </label>
          <p className="explicacao">
            Escolha o dia ou o momento de cada foto ou vídeo selecionados. O que você
            não marcar entra sozinho, pela data e hora da foto.
          </p>
        </>
      )}
    </div>
  );
}
