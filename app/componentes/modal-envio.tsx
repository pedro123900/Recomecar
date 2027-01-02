import { memo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { Dialogo } from "~/componentes/dialogo";
import { IconeCaretRight, IconeWarningCircle } from "~/componentes/icones";
import { LinkEmOutraAba } from "~/componentes/link-em-outra-aba";
import { Mascote } from "~/componentes/mascote";
import { levarOFoco } from "~/lib/foco";
import { cortarNome, juntar } from "~/lib/na-tela";
import {
  andamentoNaJanela,
  AVISO_FECHAR_ABA,
  contagemDoEnvio,
  linhaDosArquivosEmCurso,
  linhasDaJanela,
  motivoNaLista,
  nomeDaAba,
  SO_NO_FIM,
  textoDaPausa,
  textoDosQueFicaram,
  TITULO_DA_PAUSA,
  tituloDasFalhas,
  tituloDoEnvio,
  type ArquivoEmCurso,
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

// Sempre uma linha: se um nome comprido a quebrasse, a janela cresceria e encolheria a cada
// arquivo.
function LinhaDaVez({ emCurso }: { emCurso: ArquivoEmCurso[] }) {
  const linha = linhaDosArquivosEmCurso(emCurso);
  if (linha === null) return null;
  const [inicio, fim] = cortarNome(linha.nome);
  return (
    <p className="janela-da-vez" title={linha.nome}>
      <span>{linha.verbo}: </span>
      <span className="inicio">{inicio}</span>
      <span className="fim">{fim}</span>
      <span>{linha.mais}</span>
    </p>
  );
}

// Na pausa, ou para quem já tentou sair. Eles saem da tela no meio do envio, e quem estava num
// deles pelo teclado recomeçaria do alto da página: quem usa é avisado antes.
function BotoesDoMeio({
  entrar,
  aoParar,
  aoSairComOFoco,
}: {
  // só quando o login venceu
  entrar: string | null;
  aoParar: () => void;
  aoSairComOFoco: () => void;
}) {
  const botoes = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const lugar = botoes.current;
    return () => {
      if (lugar?.contains(document.activeElement)) aoSairComOFoco();
    };
  }, [aoSairComOFoco]);
  return (
    <div ref={botoes} className="janela-botoes">
      <button type="button" onClick={aoParar} className="botao">
        Parar o envio
      </button>
      {entrar !== null && (
        <LinkEmOutraAba
          rotulo="Abrir o login"
          para={entrar}
          className="botao botao-cheio"
          aoSairComOFoco={aoSairComOFoco}
        />
      )}
    </div>
  );
}

export function ModalEnvio({
  envio,
  linhas,
  entrar,
  aoParar,
  aoTentarSair,
  aoFechar,
}: {
  envio: EstadoDoEnvio;
  // uma linha por arquivo, como antes: fica dentro de "Arquivo por arquivo"
  linhas: { id: number; nome: string; texto: string }[];
  // o endereço que pede o login do admin
  entrar: string;
  aoParar: () => void;
  // com o Esc; o Voltar quem ouve é a página
  aoTentarSair: () => void;
  aoFechar: () => void;
}) {
  const { pausa, tentativasDeSair } = envio;
  const terminou = envio.fim !== null;
  const parou = envio.ficaram > 0;
  const titulo =
    envio.fim ?? (pausa === null ? tituloDoEnvio(envio.total) : TITULO_DA_PAUSA);
  const { valor, maximo, terminados } = andamentoNaJanela(envio);
  const fraseDaPausa = pausa && textoDaPausa(pausa);
  const falhas = tituloDasFalhas(envio.falhas.length, envio.ficaram);
  const fechar = useRef<HTMLButtonElement>(null);
  // a barra é o chão do mascote: ele lê a largura dela para saber onde andar
  const barra = useRef<HTMLProgressElement>(null);

  // No fim, o foco vai para "Fechar": é o único passo que sobrou, e quem usa
  // leitor de tela ouve o botão em vez de ficar na barra parada.
  useEffect(() => {
    if (terminou && fechar.current) levarOFoco(fechar.current);
  }, [terminou]);

  // Em tela baixa a janela rola por dentro, e a resposta ficaria fora da vista.
  useEffect(() => {
    if (tentativasDeSair === 0) return;
    const janela = barra.current?.closest("dialog");
    janela?.scrollTo(0, janela.scrollHeight);
  }, [tentativasDeSair]);

  const levarAoTitulo = useCallback(() => {
    const alvo = barra.current?.closest("dialog")?.querySelector("h2");
    if (!alvo) return;
    alvo.tabIndex = -1;
    levarOFoco(alvo);
  }, []);

  // Quem foi para outra aba do navegador lê nesta o título da janela. Fechada, volta o da
  // página. Quem sai da página com ela aberta já está com o nome da outra, e ele fica.
  const naAba = useRef("");
  useEffect(() => {
    const deAntes = document.title;
    return () => {
      if (document.title === naAba.current) document.title = deAntes;
    };
  }, []);
  useEffect(() => {
    naAba.current = nomeDaAba(titulo);
    document.title = naAba.current;
  }, [titulo]);

  return (
    <Dialogo
      aberto
      travado={!terminou}
      aoTentarFechar={aoTentarSair}
      aoFechar={aoFechar}
      titulo={juntar(titulo)}
      // o mascote precisa de barra para andar: sem largura, o <progress> fica
      // nos ~150 px do navegador e não há passeio nenhum
      largura="36rem"
    >
      <div className="janela-barra">
        <Mascote
          barra={barra}
          fracao={valor / maximo}
          terminou={terminou}
          temFalha={envio.falhas.length > 0 || parou}
        />
        <progress
          ref={barra}
          aria-label="Andamento do envio"
          value={valor}
          max={maximo}
        />
      </div>
      {/* As regiões vivas são a contagem, que muda uma vez por arquivo terminado, e a
          pausa. A barra e a linha dos arquivos em curso mudam o tempo todo. */}
      <p role="status" className={parou ? "janela-ficaram" : "janela-andamento"}>
        {juntar(
          parou
            ? textoDosQueFicaram(envio.ficaram)
            : contagemDoEnvio(terminados, envio.total),
        )}
      </p>
      {pausa === null && <LinhaDaVez emCurso={envio.emCurso} />}
      <div role="status" className={fraseDaPausa ? "janela-pausa" : undefined}>
        {fraseDaPausa && (
          <>
            <IconeWarningCircle tamanho={20} />
            <p>
              <b>{fraseDaPausa.causa}</b> <span>{fraseDaPausa.depois}</span>
            </p>
          </>
        )}
      </div>
      {envio.falhas.length > 0 && (
        <>
          <h3>
            <IconeWarningCircle tamanho={20} />
            {falhas}
          </h3>
          <ul aria-label={falhas} tabIndex={0} className="janela-lista">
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
            {linhasDaJanela(linhas, envio).map((l) => (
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
        <>
          <div role="status">
            {tentativasDeSair > 0 && <p className="janela-saida">{SO_NO_FIM}</p>}
          </div>
          <p className="janela-aviso">{AVISO_FECHAR_ABA}</p>
          {(pausa !== null || tentativasDeSair > 0) && (
            <BotoesDoMeio
              entrar={pausa?.causa === "login" ? entrar : null}
              aoParar={aoParar}
              aoSairComOFoco={levarAoTitulo}
            />
          )}
        </>
      )}
    </Dialogo>
  );
}
