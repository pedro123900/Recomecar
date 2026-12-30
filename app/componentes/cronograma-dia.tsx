import type { ReactNode } from "react";
import { horaDe } from "~/lib/corrente";
import type { BlocoDoLado, Linha, Quem, TurnoDaLista } from "~/lib/dia-do-cronograma";
import { juntar } from "~/lib/na-tela";
import type { Destino } from "~/lib/tela-do-cronograma";
import { Alca, type GestosDaAlca } from "./cronograma-arraste";
import { IconeMusicNote, IconeWarningCircle } from "./icones";

// O dia, com os turnos lado a lado. Quem decide o que cada linha mostra é
// dia-do-cronograma.ts. O data-linha é por onde a tela acha a linha para rolar até ela.
export function DiaDoCronograma({
  turnos,
  nomeDoDia,
  aberto,
  esperando,
  gestos,
  aoClicar,
}: {
  turnos: TurnoDaLista[];
  nomeDoDia: string;
  aberto: Quem | null;
  // o site ainda não respondeu: até lá, as alças não pegam
  esperando: boolean;
  gestos: GestosDaAlca;
  aoClicar: (destino: Destino) => void;
}) {
  const desenhar = (linha: Linha, dividida: boolean) => (
    <LinhaDaLista
      key={chaveDa(linha)}
      linha={linha}
      dividida={dividida}
      aberta={linha.tipo === "momento" && linha.id === aberto}
      gestos={gestos}
      aoClicar={aoClicar}
    />
  );
  return (
    <section
      aria-label="Momentos"
      data-espera={esperando || undefined}
      className="dia"
    >
      {turnos.length === 0 && (
        <p className="vazio">{nomeDoDia} ainda não tem momento.</p>
      )}
      {turnos.map((doTurno) => (
        <div key={doTurno.turno} data-turno={doTurno.turno} className="turno">
          <h3>{doTurno.rotulo}</h3>
          <ol>
            {comQuemEstaDoLado(doTurno, desenhar, (bloco) => (
              <Bloco
                key={bloco.id}
                bloco={bloco}
                cedo={doTurno.turno === "manha"}
                aberto={bloco.id === aberto}
                aoClicar={aoClicar}
              />
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

// O trecho da fila que tem gente do lado é uma linha só da lista, com as linhas dele à
// esquerda e os blocos à direita.
function comQuemEstaDoLado(
  { linhas, duplas }: TurnoDaLista,
  desenhar: (linha: Linha, dividida: boolean) => ReactNode,
  desenharBloco: (bloco: BlocoDoLado) => ReactNode,
): ReactNode[] {
  const trecho = (de: number, ate: number, dividida: boolean) =>
    linhas.slice(de, ate).map((linha) => desenhar(linha, dividida));
  // onde cada dupla acaba, e a lista continua
  const fins = [0, ...duplas.map((d) => d.ate + 1)];
  return [
    ...duplas.flatMap(({ de, lado }, i) => [
      ...trecho(fins[i], de, false),
      <li key={`dupla:${lado[0].id}`} className="linha dupla">
        <ol>{trecho(de, fins[i + 1], true)}</ol>
        <ol aria-label="Ao mesmo tempo" className="blocos">
          {lado.map(desenharBloco)}
        </ol>
      </li>,
    ]),
    ...trecho(fins.at(-1)!, linhas.length, false),
  ];
}

function chaveDa(linha: Linha): string {
  if (linha.tipo === "momento") return `${linha.id}`;
  if (linha.tipo === "vago") return `vago:${linha.antes}:${linha.depois}`;
  return linha.texto;
}

// Os espaços entre as partes não aparecem: são do nome que o leitor de tela diz.
function LinhaDaLista({
  linha,
  dividida,
  aberta,
  gestos,
  aoClicar,
}: {
  linha: Linha;
  // com um bloco do lado, ela fica com menos da largura
  dividida: boolean;
  aberta: boolean;
  gestos: GestosDaAlca;
  aoClicar: (destino: Destino) => void;
}) {
  if (linha.tipo === "problema") {
    return (
      <li data-linha="problema" tabIndex={-1} className="linha linha-do-problema">
        <p className="problema">
          <IconeWarningCircle tamanho={20} />
          <span>{juntar(linha.texto)}</span>
        </p>
      </li>
    );
  }
  if (linha.tipo === "vago") {
    const { antes, depois } = linha;
    return (
      <li data-dividida={dividida || undefined} className="linha linha-vaga">
        <button
          type="button"
          data-linha="vago"
          onClick={() => aoClicar({ tipo: "vago", antes, depois })}
          className="linha-botao"
        >
          <time>{horaDe(linha.inicio)}</time>{" "}
          <span className="linha-nome">
            <span>Sem momento até {horaDe(linha.fim)}</span>
          </span>{" "}
          <span className="linha-duracao">{juntar(linha.duracao)}</span>
        </button>
      </li>
    );
  }
  const { id } = linha;
  return (
    <li
      // o momento novo ainda não tem lugar na ordem
      data-momento={id === "novo" ? undefined : id}
      data-dividida={dividida || undefined}
      data-aberta={aberta || undefined}
      data-anda={linha.anda || undefined}
      data-corta={linha.corta || undefined}
      className="linha"
    >
      {id !== "novo" && <Alca id={id} nome={linha.nome} gestos={gestos} />}
      <button
        type="button"
        data-linha={id}
        aria-current={aberta || undefined}
        // a do momento novo já está aberta, e ainda não existe para fechar
        onClick={() => id !== "novo" && aoClicar({ tipo: "momento", id })}
        className="linha-botao"
      >
        <time>{horaDe(linha.inicio)}</time>{" "}
        <span className="linha-nome">
          {linha.agora !== null && <b>Agora, até {horaDe(linha.agora)} </b>}
          <span>{linha.nome}</span>{" "}
          {linha.musica !== null && (
            <span className="linha-musica">
              <IconeMusicNote tamanho={15} />
              <span>{linha.musica}</span>
            </span>
          )}
        </span>{" "}
        <span className="linha-duracao">{juntar(linha.duracao)}</span>
      </button>
    </li>
  );
}

// Quem acontece ao mesmo tempo que a fila. Não tem alça: vai na mão com o momento em que
// começa, que é o do data-preso.
function Bloco({
  bloco: { id, preso, nome, inicio, fim, duracao, anda, comecaDepois, terminaAntes },
  cedo,
  aberto,
  aoClicar,
}: {
  bloco: BlocoDoLado;
  // na Manhã, que é branca, ele tem outro fundo
  cedo: boolean;
  aberto: boolean;
  aoClicar: (destino: Destino) => void;
}) {
  return (
    <li
      data-momento={id}
      data-preso={preso ?? undefined}
      data-cedo={cedo || undefined}
      data-aberta={aberto || undefined}
      data-anda={anda || undefined}
      data-comeca-depois={comecaDepois || undefined}
      data-termina-antes={terminaAntes || undefined}
      className="bloco"
    >
      <button
        type="button"
        data-linha={id}
        aria-current={aberto || undefined}
        onClick={() => aoClicar({ tipo: "momento", id })}
      >
        <span>
          <time>{horaDe(inicio)}</time>{" "}
          <span className="linha-nome">
            <span>{nome}</span>
          </span>
        </span>{" "}
        <span className="bloco-pe">{`${juntar(duracao)}, até\u00a0${horaDe(fim)}`}</span>
      </button>
    </li>
  );
}
