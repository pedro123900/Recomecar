import { memo, useEffect, useRef } from "react";
import { Dialogo } from "~/componentes/dialogo";
import { IconeCaretRight, IconeWarningCircle } from "~/componentes/icones";
import { Mascote } from "~/componentes/mascote";
import { levarOFoco } from "~/lib/foco";
import { juntar } from "~/lib/na-tela";
import {
  AVISO_FECHAR_ABA,
  contagemDoEnvio,
  motivoNaLista,
  progressoDoEnvio,
  textoDoArquivoDaVez,
  tituloDoEnvio,
  type EstadoDoEnvio,
} from "~/lib/upload";

// O andamento do envio é este modal, e não uma lista com uma linha por arquivo:
// a equipe sobe lotes de centenas, e no meio de 200 linhas a falha de 2
// arquivos some (decisão do Pedro, 20/12/2026). A barra anda pelo tamanho dos
// arquivos; a lista arquivo por arquivo continua existindo, escondida.

const Linha = memo(function Linha({ nome, texto }: { nome: string; texto: string }) {
  return (
    <li>
      <strong>{nome}</strong>: {juntar(texto)}
    </li>
  );
});

export function ModalEnvio({
  envio,
  linhas,
  aoFechar,
}: {
  envio: EstadoDoEnvio;
  // uma linha por arquivo, como antes: fica dentro de "Arquivo por arquivo"
  linhas: { id: number; nome: string; texto: string }[];
  aoFechar: () => void;
}) {
  const terminou = envio.fim !== null;
  const { valor, maximo } = progressoDoEnvio(
    envio.totalBytes,
    envio.feitosBytes,
    envio.atual,
  );
  const fechar = useRef<HTMLButtonElement>(null);
  // a barra é o chão do mascote: ele lê a largura dela para saber onde andar
  const barra = useRef<HTMLProgressElement>(null);

  // No fim, o foco vai para "Fechar": é o único passo que sobrou, e quem usa
  // leitor de tela ouve o botão em vez de ficar na barra parada.
  useEffect(() => {
    if (terminou && fechar.current) levarOFoco(fechar.current);
  }, [terminou]);

  return (
    <Dialogo
      aberto
      travado={!terminou}
      aoFechar={aoFechar}
      titulo={juntar(envio.fim ?? tituloDoEnvio(envio.total))}
      // o mascote precisa de barra para andar: sem largura, o <progress> fica
      // nos ~150 px do navegador e não há passeio nenhum
      largura="36rem"
    >
      <div className="janela-barra">
        <Mascote
          barra={barra}
          fracao={valor / maximo}
          terminou={terminou}
          temFalha={envio.falhas.length > 0}
        />
        <progress
          ref={barra}
          aria-label="Andamento do envio"
          value={valor}
          max={maximo}
        />
      </div>
      {/* Só a contagem é região viva: ela muda uma vez por arquivo terminado,
          enquanto a barra e a linha do arquivo da vez mudam o tempo todo. */}
      <p role="status" className="janela-andamento">
        {juntar(contagemDoEnvio(envio.terminados, envio.total))}
      </p>
      {envio.atual && !terminou && (
        <p className="janela-da-vez">
          {textoDoArquivoDaVez(envio.atual.nome, envio.atual.fase)}
        </p>
      )}
      {envio.falhas.length > 0 && (
        <>
          <h3>
            <IconeWarningCircle tamanho={20} />
            Não enviados
          </h3>
          <ul aria-label="Não enviados" tabIndex={0} className="janela-lista">
            {envio.falhas.map((f) => (
              <Linha key={f.id} nome={f.nome} texto={motivoNaLista(f.texto)} />
            ))}
          </ul>
        </>
      )}
      {linhas.length > 0 && (
        <details>
          <summary>
            <IconeCaretRight tamanho={16} />
            Arquivo por arquivo
          </summary>
          <ul aria-label="Arquivo por arquivo" tabIndex={0} className="janela-lista">
            {linhas.map((l) => (
              <Linha key={l.id} nome={l.nome} texto={l.texto} />
            ))}
          </ul>
        </details>
      )}
      {terminou ? (
        <div className="janela-botoes">
          <button
            type="button"
            ref={fechar}
            onClick={aoFechar}
            className="botao botao-cheio"
          >
            Fechar
          </button>
        </div>
      ) : (
        <p className="janela-aviso">{AVISO_FECHAR_ABA}</p>
      )}
    </Dialogo>
  );
}
