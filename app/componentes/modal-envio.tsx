import { memo, useEffect, useRef } from "react";
import { Dialogo } from "~/componentes/dialogo";
import { Mascote } from "~/componentes/mascote";
import {
  AVISO_FECHAR_ABA,
  contagemDoEnvio,
  motivoNaLista,
  progressoDoEnvio,
  textoDoArquivoDaVez,
  tituloDoEnvio,
  type EstadoDoEnvio,
  type FalhaNoModal,
} from "~/lib/upload";

// O andamento do envio é este modal, e não uma lista com uma linha por arquivo:
// a equipe sobe lotes de centenas, e no meio de 200 linhas a falha de 2
// arquivos some (decisão do Pedro, 20/12/2026). A barra anda pelo tamanho dos
// arquivos; a lista arquivo por arquivo continua existindo, escondida.

const Linha = memo(function Linha({ nome, texto }: { nome: string; texto: string }) {
  return (
    <li>
      <span style={{ overflowWrap: "anywhere" }}>{nome}</span>: {texto}
    </li>
  );
});

// O título visível só no modal, onde a lista fica entre a barra e o resto: ele
// é h3 sob o h2 do Dialogo. Na tela, a frase do fim vem logo acima e diz
// quantos não foram, e as listas vizinhas também se nomeiam só por aria-label.
export function ListaDeFalhas({
  falhas,
  titulo = false,
}: {
  falhas: FalhaNoModal[];
  titulo?: boolean;
}) {
  return (
    <>
      {titulo && <h3>Não enviados</h3>}
      <ul aria-label="Não enviados">
        {falhas.map((f) => (
          <Linha key={f.id} nome={f.nome} texto={motivoNaLista(f.texto)} />
        ))}
      </ul>
    </>
  );
}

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
    if (terminou) fechar.current?.focus();
  }, [terminou]);

  return (
    <Dialogo
      aberto
      travado={!terminou}
      aoFechar={aoFechar}
      titulo={envio.fim ?? tituloDoEnvio(envio.total)}
      // o mascote precisa de barra para andar: sem largura, o <progress> fica
      // nos ~150 px do navegador e não há passeio nenhum
      largura="36rem"
    >
      <Mascote
        barra={barra}
        fracao={valor / maximo}
        terminou={terminou}
        temFalha={envio.falhas.length > 0}
      />
      <p>
        <progress
          ref={barra}
          style={{ width: "100%" }}
          aria-label="Andamento do envio"
          value={valor}
          max={maximo}
        />
      </p>
      {/* Só a contagem é região viva: ela muda uma vez por arquivo terminado,
          enquanto a barra e a linha do arquivo da vez mudam o tempo todo. */}
      <p role="status">{contagemDoEnvio(envio.terminados, envio.total)}</p>
      {envio.atual && !terminou && (
        <p>
          <span style={{ overflowWrap: "anywhere" }}>
            {textoDoArquivoDaVez(envio.atual.nome, envio.atual.fase)}
          </span>
        </p>
      )}
      {envio.falhas.length > 0 && <ListaDeFalhas falhas={envio.falhas} titulo />}
      {linhas.length > 0 && (
        <details>
          <summary>Arquivo por arquivo</summary>
          <ul aria-label="Arquivo por arquivo">
            {linhas.map((l) => (
              <Linha key={l.id} nome={l.nome} texto={l.texto} />
            ))}
          </ul>
        </details>
      )}
      {terminou ? (
        <p>
          <button type="button" ref={fechar} onClick={aoFechar}>
            Fechar
          </button>
        </p>
      ) : (
        <p>
          <small>{AVISO_FECHAR_ABA}</small>
        </p>
      )}
    </Dialogo>
  );
}
