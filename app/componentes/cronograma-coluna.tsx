import { type Ref, useId } from "react";
import {
  type Campos,
  fotosNosCampos,
  type FotosNosCampos,
  fraseDaDuracao,
  resumoDoDia,
} from "~/lib/dia-do-cronograma";
import { juntar } from "~/lib/na-tela";
import { VER_OS_RETIROS } from "~/lib/outra-pessoa";
import {
  type Botao,
  type Cena,
  type Evento,
  oPe,
  type Pe,
  setasLigadas,
  type Tela,
  temLugarNaOrdem,
} from "~/lib/tela-do-cronograma";
import { CampoDeHora } from "./campo-de-hora";
import {
  IconeArrowBendDownRight,
  IconeArrowDown,
  IconeArrowUp,
  IconePlus,
  IconeWarningCircle,
} from "./icones";
import { LinkEmOutraAba } from "./link-em-outra-aba";
import { levarAoTituloDaPagina } from "./problema";
import { Resposta } from "./resposta";

type AoAcontecer = (evento: Evento) => void;

// Os lugares da coluna para onde a tela leva o foco.
export interface RefsDaColuna {
  titulo: Ref<HTMLHeadingElement>;
  nome: Ref<HTMLTextAreaElement>;
  novo: Ref<HTMLButtonElement>;
  pe: Ref<HTMLDivElement>;
}

// A coluna à esquerda do dia e, com menos de 1024px, a barra do pé: o resumo, ou os
// campos de um momento, e embaixo o que a tela responde, com os botões.
export function ColunaDoCronograma({
  ref,
  refs,
  tela,
  cena,
  aoAcontecer,
  aoIr,
}: {
  ref: Ref<HTMLElement>;
  refs: RefsDaColuna;
  tela: Tela;
  cena: Cena;
  aoAcontecer: AoAcontecer;
  aoIr: (linha: "vago" | "problema") => void;
}) {
  const formulario = useId();
  const { aberto } = tela;
  // o que não responde enquanto o site não responde diz que está desligado
  const travado = tela.espera !== null;
  const digitando = { ...cena, aberto, agora: null };
  const titulo =
    aberto === null ? "O dia" : aberto.quem === "novo" ? "Novo momento" : "Editar momento";
  return (
    <aside ref={ref} aria-label={titulo} className="lado">
      {aberto === null ? (
        <div className="lado-alto so-largo">
          <ResumoDoDia cena={cena} gesto="Clique" aoIr={aoIr} />
        </div>
      ) : (
        <form
          // outro momento é outro formulário: hora pela metade não passa de um para o outro
          key={aberto.quem}
          id={formulario}
          // quem diz o que falta é o site, no pé
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            aoAcontecer({ tipo: "salvou" });
          }}
          className="lado-alto"
        >
          <div className="lado-titulo">
            <h2 ref={refs.titulo} tabIndex={-1}>
              {titulo}
            </h2>
            {temLugarNaOrdem(aberto.quem, cena.momentos) && (
              <SubirEDescer
                id={aberto.quem}
                ligados={setasLigadas(tela)}
                aoAcontecer={aoAcontecer}
              />
            )}
            {aberto.quem !== "novo" && (
              <button
                type="button"
                aria-disabled={travado || undefined}
                onClick={() => aoAcontecer({ tipo: "pediu-exclusao" })}
                className="leve"
              >
                Excluir
              </button>
            )}
          </div>
          <CamposDoMomento
            refNome={refs.nome}
            campos={aberto.campos}
            duracao={fraseDaDuracao(digitando)}
            fotos={fotosNosCampos(digitando)}
            travado={travado}
            aoAcontecer={aoAcontecer}
          />
        </form>
      )}
      <PeDaColuna
        ref={refs.pe}
        refNovo={refs.novo}
        pe={oPe(tela, cena)}
        formulario={formulario}
        aoAcontecer={aoAcontecer}
      />
    </aside>
  );
}

// No celular, para trocar a ordem sem arrastar. No computador, as setas do teclado na alça
// fazem o mesmo.
function SubirEDescer({
  id,
  ligados,
  aoAcontecer,
}: {
  id: number;
  ligados: boolean;
  aoAcontecer: AoAcontecer;
}) {
  return (
    <div className="subir-e-descer so-estreito">
      <button
        type="button"
        aria-label="Subir"
        aria-disabled={!ligados || undefined}
        onClick={() => aoAcontecer({ tipo: "moveu", id, para: -1 })}
        className="botao botao-redondo"
      >
        <IconeArrowUp tamanho={18} />
      </button>
      <button
        type="button"
        aria-label="Descer"
        aria-disabled={!ligados || undefined}
        onClick={() => aoAcontecer({ tipo: "moveu", id, para: 1 })}
        className="botao botao-redondo"
      >
        <IconeArrowDown tamanho={18} />
      </button>
    </div>
  );
}

// No computador, em cima na coluna; com menos de 1024px, antes da lista.
export function ResumoDoDia({
  cena: { dia, momentos },
  gesto,
  aoIr,
}: {
  cena: Cena;
  gesto: "Clique" | "Toque";
  aoIr: (linha: "vago" | "problema") => void;
}) {
  const { titulo, pontas, vagos, cruzados } = resumoDoDia(dia, momentos);
  const link = (texto: string, linha: "vago" | "problema") => (
    <>
      {" "}
      <button type="button" onClick={() => aoIr(linha)} className="leve">
        {juntar(texto)}
      </button>
      .
    </>
  );
  return (
    <>
      <h2>{titulo}</h2>
      {pontas !== null && (
        <>
          <p className="resumo-frase">
            {juntar(pontas)}
            {vagos !== null && link(vagos, "vago")}
            {cruzados !== null && link(cruzados, "problema")}
          </p>
          <div className="avisos">
            <p>
              <IconeArrowBendDownRight tamanho={16} />
              <span>
                {gesto} num momento para mudar nome, hora ou música. Arraste a alça para mudar
                a ordem.
              </span>
            </p>
            <p>
              <IconeArrowBendDownRight tamanho={16} />
              <span>Quando o fim de um momento muda, os seguintes do dia andam junto.</span>
            </p>
          </div>
        </>
      )}
    </>
  );
}

function CamposDoMomento({
  refNome,
  campos,
  duracao,
  fotos,
  travado,
  aoAcontecer,
}: {
  refNome: Ref<HTMLTextAreaElement>;
  campos: Campos;
  duracao: string;
  fotos: FotosNosCampos | null;
  travado: boolean;
  aoAcontecer: AoAcontecer;
}) {
  const id = useId();
  const digitou = (campo: keyof Campos) => (valor: string) =>
    aoAcontecer({ tipo: "digitou", campo, valor });
  const hora = (campo: "inicio" | "fim", rotulo: string) => (
    <CampoDeHora
      rotulo={rotulo}
      valor={campos[campo]}
      travado={travado}
      aoMudar={digitou(campo)}
      aoAndar={(minutos) => aoAcontecer({ tipo: "andou", campo, minutos })}
    />
  );
  return (
    <>
      <div className="escrever">
        <label htmlFor={`${id}-nome`}>Nome</label>
        {/* cresce com o texto: a cópia invisível, no ::after, dá a altura */}
        <div className="cresce" data-texto={campos.nome}>
          <textarea
            ref={refNome}
            id={`${id}-nome`}
            rows={1}
            autoComplete="off"
            value={campos.nome}
            readOnly={travado}
            onChange={(e) => digitou("nome")(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
          />
        </div>
      </div>
      <div className="horas">
        {hora("inicio", "Início")}
        {hora("fim", "Fim")}
      </div>
      <p aria-live="polite" className="duracao">
        {juntar(duracao)}
      </p>
      <div className="escrever">
        <label htmlFor={`${id}-musica`}>Música, se tiver</label>
        <input
          id={`${id}-musica`}
          type="text"
          autoComplete="off"
          value={campos.musica}
          readOnly={travado}
          onChange={(e) => digitou("musica")(e.target.value)}
        />
      </div>
      {fotos !== null && (
        <FotosDoHorario
          fotos={fotos}
          recebe={campos.recebe}
          travado={travado}
          aoEscolher={digitou("recebe")}
        />
      )}
    </>
  );
}

// Com dois ao mesmo tempo, quem recebe as fotos do horário que eles dividem. Quem está do
// lado escolhe, e quem está na fila só fica sabendo.
function FotosDoHorario({
  fotos,
  recebe,
  travado,
  aoEscolher,
}: {
  fotos: FotosNosCampos;
  recebe: string;
  travado: boolean;
  aoEscolher: (valor: string) => void;
}) {
  const id = useId();
  const resposta = (valor: string, nome: string) => (
    <Resposta
      grupo={id}
      marcada={recebe === valor}
      aoEscolher={() => aoEscolher(valor)}
    >
      {nome}
    </Resposta>
  );
  return (
    <div className="fotos-do-horario">
      {fotos.tipo === "escolha" && (
        <div role="radiogroup" aria-labelledby={id} aria-disabled={travado || undefined}>
          <p id={id}>{fotos.pergunta}</p>
          {resposta("0", fotos.fila)}
          {resposta("1", fotos.lado)}
        </div>
      )}
      {fotos.frases.map((frase, i) => (
        <p key={i} className="fala">
          <IconeArrowBendDownRight tamanho={16} />
          <span>{frase}</span>
        </p>
      ))}
    </div>
  );
}

// É onde a tela responde a tudo. As três caixas de fala ficam sempre montadas: o leitor
// de tela só diz com segurança o que entra numa que já estava lá. O botão desligado
// continua com o foco (aria-disabled), porque o site ainda pode recusar.
function PeDaColuna({
  ref,
  refNovo,
  pe: { recado, desfazer, botoes },
  formulario,
  aoAcontecer,
}: {
  ref: Ref<HTMLDivElement>;
  refNovo: Ref<HTMLButtonElement>;
  pe: Pe;
  formulario: string;
  aoAcontecer: AoAcontecer;
}) {
  const fala = (tipo: "problema" | "aviso" | "efeito") =>
    recado?.tipo === tipo && (
      <p className={tipo === "problema" ? "problema" : "fala"}>
        {tipo === "problema" ? (
          <IconeWarningCircle tamanho={20} />
        ) : (
          <IconeArrowBendDownRight tamanho={16} />
        )}
        <span>
          {juntar(recado.texto)}
          {recado.edicaoSumiu && (
            <>
              {" "}
              <LinkEmOutraAba
                {...VER_OS_RETIROS}
                className="leve"
                aoSairComOFoco={levarAoTituloDaPagina}
              />
            </>
          )}
        </span>
      </p>
    );
  return (
    <div ref={ref} className="pe">
      <div className="falas">
        <div role="alert">{fala("problema")}</div>
        <div role="status">{fala("aviso")}</div>
        <div aria-live="polite">{fala("efeito")}</div>
        {desfazer !== null && (
          <button
            type="button"
            aria-disabled={!desfazer.ligado || undefined}
            onClick={() => aoAcontecer({ tipo: "desfez" })}
            className="leve"
          >
            {desfazer.rotulo}
          </button>
        )}
      </div>
      <div className="pe-lado-a-lado">
        {botoes.map((botao) => (
          <BotaoDoPe
            key={botao.faz}
            ref={botao.faz === "novo" ? refNovo : undefined}
            botao={botao}
            formulario={formulario}
            aoAcontecer={aoAcontecer}
          />
        ))}
      </div>
    </div>
  );
}

function BotaoDoPe({
  ref,
  botao: { faz, rotulo, ligado },
  formulario,
  aoAcontecer,
}: {
  ref?: Ref<HTMLButtonElement>;
  botao: Botao;
  formulario: string;
  aoAcontecer: AoAcontecer;
}) {
  if (faz === "salvar") {
    return (
      <button
        type="submit"
        form={formulario}
        aria-disabled={!ligado || undefined}
        className="botao botao-cheio"
      >
        {rotulo}
      </button>
    );
  }
  const novo = faz === "novo";
  return (
    <button
      ref={ref}
      type="button"
      aria-disabled={!ligado || undefined}
      onClick={() =>
        aoAcontecer(novo ? { tipo: "clicou", destino: { tipo: "novo" } } : { tipo: "saiu" })
      }
      className={novo ? "botao botao-cheio" : "botao"}
    >
      {novo && <IconePlus tamanho={18} />}
      {rotulo}
    </button>
  );
}
