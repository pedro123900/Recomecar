import { useEffect, useRef, useState } from "react";
import { Form, Link, data, useNavigation } from "react-router";
import type { Route } from "./+types/cronograma";
import { Dialogo } from "~/componentes/dialogo";
import { contextoCloudflare } from "~/lib/contexto";
import {
  assinaturaDaExclusao,
  assinaturaDaInsercao,
  avisosEntreDias,
  decidirExclusao,
  decidirInsercao,
  type Desfazer,
  duracaoDaEdicao,
  ehHora,
  ERRO_CONFIRMACAO_VELHA,
  ERRO_DESFAZER,
  lerDesfazer,
  lugarDaRecusa,
  type LugarDoAviso,
  lugarDoAviso,
  lugarDoAvisoDesfeito,
  type MudancaHorario,
  planejarDesfazer,
  planejarEdicao,
  planejarExclusao,
  planejarInsercao,
  previaDoNovo,
  type Recusa,
  registrarDesfazer,
  type ResumoCorrente,
  textoAvisoDaAcao,
  textoAvisoDoDia,
  textoAvisoEntreDias,
  linhaFotosAMao,
  textoExclusao,
  textoModalChoque,
} from "~/lib/corrente";
import { calcularAvisos, listarDiasLogicos } from "~/lib/cronograma";
import { agruparFotosAMao } from "~/lib/lugar";
import { aplicarRetag } from "~/lib/retag.server";
import type { Momento, Retiro } from "~/lib/tipos";

export function meta() {
  return [{ title: "Cronograma | Grupo Recomeçar" }];
}

// Por padrão, uma ação recusada (resposta 400) não recarrega a lista. Aqui
// precisa recarregar: quando a recusa é porque o cronograma mudou em outra
// aba, a tela tem que passar a mostrar o cronograma de agora.
export function shouldRevalidate() {
  return true;
}

async function carregarRetiro(db: D1Database, slug: string): Promise<Retiro> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

async function carregarMomentos(
  db: D1Database,
  retiroId: number,
): Promise<Momento[]> {
  const { results } = await db
    .prepare("SELECT * FROM momentos WHERE retiro_id = ? ORDER BY inicio, id")
    .bind(retiroId)
    .all<Momento>();
  return results;
}

// Fotos e vídeos colocados à mão ("Organizar manualmente") em cada momento:
// a confirmação de exclusão diz quantos passam para o dia.
async function carregarFotosAMao(db: D1Database, retiroId: number) {
  const { results } = await db
    .prepare(
      `SELECT momento_id, tipo, dia_manual, COUNT(*) AS n FROM fotos
        WHERE retiro_id = ? AND manual = 1 AND momento_id IS NOT NULL
        GROUP BY momento_id, tipo, dia_manual`,
    )
    .bind(retiroId)
    .all<{
      momento_id: number;
      tipo: "foto" | "video";
      dia_manual: string | null;
      n: number;
    }>();
  return agruparFotosAMao(results);
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);
  const momentos = await carregarMomentos(db, retiro.id);

  const dias = listarDiasLogicos(retiro);
  const url = new URL(request.url);
  const diaParam = url.searchParams.get("dia");
  const diaAtivo = diaParam && dias.includes(diaParam) ? diaParam : dias[0];
  const doDia = momentos.filter((m) => m.dia === diaAtivo);
  const avisos = [
    ...calcularAvisos(doDia).map(textoAvisoDoDia),
    ...avisosEntreDias(momentos, dias, diaAtivo).map(textoAvisoEntreDias),
  ];
  const aMao = await carregarFotosAMao(db, retiro.id);
  return { retiro, dias, diaAtivo, doDia, avisos, aMao };
}

// Horários novos dos momentos que a corrente moveu, para o mesmo db.batch da
// operação principal: ou grava tudo, ou não grava nada.
function atualizarHorarios(
  db: D1Database,
  retiroId: number,
  mudancas: MudancaHorario[],
) {
  return mudancas.map((m) =>
    db
      .prepare(
        "UPDATE momentos SET inicio = ?, fim = ? WHERE id = ? AND retiro_id = ?",
      )
      .bind(m.inicio, m.fim, m.id, retiroId),
  );
}

// Resposta de uma ação gravada: o aviso, o lugar dele na tela e, dentro dele,
// o desfazer (o retrato do dia antes e depois, que volta num campo escondido
// do botão). Ação que não mudou nada não tem aviso nem desfazer.
function respostaDaAcao(
  desfazer: Desfazer | null,
  resumo: ResumoCorrente,
  lugar: LugarDoAviso,
) {
  return {
    ok: true,
    aviso: desfazer ? textoAvisoDaAcao(desfazer, resumo) : null,
    desfazer: desfazer ? JSON.stringify(desfazer) : null,
    lugarDoAviso: lugar,
  };
}

// Onde a tela mostra a recusa: "topo", "novo" (o formulário "Novo momento")
// ou o id da linha. Decidido pelo tipo da recusa, nunca pelo texto.
type LugarDaRecusa = ReturnType<typeof lugarDaRecusa>;

function respostaDeRecusa(erro: string, lugar: LugarDaRecusa) {
  return data({ erro, lugar }, { status: 400 });
}

// As contas são todas de corrente.ts: aqui só se lê, chama o plano, grava num
// db.batch e roda o re-tag.
export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await carregarRetiro(db, params.edicao);

  const form = await request.formData();
  const bruto = form.get("intent");
  const intent = typeof bruto === "string" ? bruto : null;
  const idDoForm = Number(form.get("id"));
  const recusada = (recusa: Pick<Recusa, "erro" | "tipo">) =>
    respostaDeRecusa(recusa.erro, lugarDaRecusa(intent, idDoForm, recusa.tipo));

  try {
    const momentos = await carregarMomentos(db, retiro.id);

    if (intent === "desfazer") {
      const texto = form.get("desfazer");
      const lido = lerDesfazer(typeof texto === "string" ? texto : null);
      // Desfazer a criação de um momento que já recebeu foto à mão é recusado,
      // apontando o "Excluir" (Pedro, 19/12/2026): a mesma contagem que a
      // confirmação de exclusão usa.
      const aMaoDoCriado =
        lido !== null && lido.tipo === "insercao"
          ? ((await carregarFotosAMao(db, retiro.id))[lido.id] ?? null)
          : null;
      const plano = planejarDesfazer(
        momentos,
        listarDiasLogicos(retiro),
        lido,
        aMaoDoCriado,
      );
      if (!plano.ok) return recusada(plano);
      // planejarDesfazer já recusa o desfazer nulo; aqui é só para o tipo
      if (lido === null) return recusada({ erro: ERRO_DESFAZER, tipo: "desfazer" });
      await db.batch([
        ...(plano.excluir === null
          ? []
          : [
              db
                .prepare("DELETE FROM momentos WHERE id = ? AND retiro_id = ?")
                .bind(plano.excluir, retiro.id),
            ]),
        ...(plano.inserir === null
          ? []
          : [
              db
                .prepare(
                  `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim, musica)
                   VALUES (?, ?, ?, ?, ?, ?)`,
                )
                .bind(
                  retiro.id,
                  plano.inserir.nome,
                  plano.dia,
                  plano.inserir.inicio,
                  plano.inserir.fim,
                  plano.inserir.musica,
                ),
            ]),
        ...plano.atualizar.map((x) =>
          db
            .prepare(
              `UPDATE momentos SET nome = ?, inicio = ?, fim = ?, musica = ?
               WHERE id = ? AND retiro_id = ?`,
            )
            .bind(x.nome, x.inicio, x.fim, x.musica, x.id, retiro.id),
        ),
      ]);
      await aplicarRetag(db, retiro.id);
      // sem desfazer na resposta: não há refazer
      return {
        ok: true,
        aviso: plano.aviso,
        desfazer: null,
        lugarDoAviso: lugarDoAvisoDesfeito(lido),
      };
    }

    if (intent === "excluir") {
      const id = idDoForm;
      const plano = planejarExclusao(momentos, id);
      if (!plano.ok) return recusada(plano);
      // Só exclui o plano que a confirmação mostrou, com as fotos à mão que
      // ela contou.
      const previaVista = form.get("previa");
      const aMao = (await carregarFotosAMao(db, retiro.id))[id] ?? null;
      const decisao = decidirExclusao(
        plano,
        typeof previaVista === "string" ? previaVista : null,
        aMao,
      );
      if (decisao === "recusar") {
        return recusada({
          erro: ERRO_CONFIRMACAO_VELHA,
          tipo: "confirmacao-velha",
        });
      }
      await db.batch([
        db
          .prepare("DELETE FROM momentos WHERE id = ? AND retiro_id = ?")
          .bind(id, retiro.id),
        ...atualizarHorarios(db, retiro.id, plano.mudancas),
      ]);
      await aplicarRetag(db, retiro.id);
      return respostaDaAcao(
        registrarDesfazer(momentos, { tipo: "exclusao", id }, plano.mudancas),
        plano.resumo,
        lugarDoAviso(intent, id, momentos),
      );
    }

    const dia = String(form.get("dia") ?? "");
    const nome = String(form.get("nome") ?? "").trim();
    const horaInicio = String(form.get("hora_inicio") ?? "");
    const horaFim = String(form.get("hora_fim") ?? "");
    const musicaBruta = String(form.get("musica") ?? "").trim();
    const musica = musicaBruta === "" ? null : musicaBruta;
    if (!nome || !ehHora(horaInicio) || !ehHora(horaFim)) {
      return recusada({
        erro: "Nada foi salvo. Preencha nome, hora de início e hora de fim (HH:MM).",
        tipo: "formulario",
      });
    }

    if (intent === "adicionar") {
      const plano = planejarInsercao(momentos, listarDiasLogicos(retiro), {
        dia,
        nome,
        horaInicio,
        horaFim,
      });
      if (!plano.ok) return recusada(plano);

      const resposta = form.get("resposta");
      const previaVista = form.get("previa");
      const decisao = decidirInsercao(
        plano,
        typeof resposta === "string" ? resposta : null,
        typeof previaVista === "string" ? previaVista : null,
      );
      if (decisao === "recusar") {
        return recusada({
          erro: ERRO_CONFIRMACAO_VELHA,
          tipo: "confirmacao-velha",
        });
      }
      if (decisao === "perguntar" && plano.previa) {
        // Nada é gravado: a tela abre o modal com o que vai mudar.
        return {
          choque: {
            ...textoModalChoque(plano.previa),
            previa: assinaturaDaInsercao(plano),
            valores: { dia, nome, horaInicio, horaFim, musica: musicaBruta },
          },
        };
      }

      const resultados = await db.batch([
        db
          .prepare(
            `INSERT INTO momentos (retiro_id, nome, dia, inicio, fim, musica)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(retiro.id, nome, dia, plano.inicio, plano.fim, musica),
        ...atualizarHorarios(db, retiro.id, plano.mudancas),
      ]);
      await aplicarRetag(db, retiro.id);
      const adicionado = resultados[0].meta.last_row_id;
      return {
        ...respostaDaAcao(
          registrarDesfazer(
            momentos,
            {
              tipo: "insercao",
              id: adicionado,
              dia,
              nome,
              musica,
              inicio: plano.inicio,
              fim: plano.fim,
            },
            plano.mudancas,
          ),
          plano.resumo,
          lugarDoAviso(intent, adicionado, momentos),
        ),
        // muda a cada inclusão: é o que faz o formulário "Novo momento" limpar
        adicionado,
      };
    }

    if (intent === "editar") {
      const id = idDoForm;
      const plano = planejarEdicao(momentos, { id, horaInicio, horaFim });
      if (!plano.ok) return recusada(plano);
      await db.batch([
        db
          .prepare(
            `UPDATE momentos SET nome = ?, inicio = ?, fim = ?, musica = ?
             WHERE id = ? AND retiro_id = ?`,
          )
          .bind(nome, plano.inicio, plano.fim, musica, id, retiro.id),
        ...atualizarHorarios(db, retiro.id, plano.mudancas),
      ]);
      await aplicarRetag(db, retiro.id);
      return respostaDaAcao(
        registrarDesfazer(
          momentos,
          {
            tipo: "edicao",
            id,
            nome,
            musica,
            inicio: plano.inicio,
            fim: plano.fim,
          },
          plano.mudancas,
        ),
        plano.resumo,
        lugarDoAviso(intent, id, momentos),
      );
    }

    return respostaDeRecusa("Ação desconhecida.", "topo");
  } catch (e) {
    return respostaDeRecusa(`Erro do banco: ${String(e)}`, "topo");
  }
}

// Os envios não voltam ao topo (preventScrollReset), e a tela só rola o
// necessário para a mensagem aparecer, se ela tiver ficado fora da área
// visível. Rola só com a navegação terminada: a resposta da ação chega antes
// da lista recarregada, e uma linha que entra depois empurraria a mensagem
// para fora da tela. Cada resposta é um objeto novo, então a mesma mensagem
// enviada de novo rola outra vez.
function useMostrarQuandoPronto<T extends HTMLElement>(resposta: unknown) {
  const ref = useRef<T>(null);
  const pronto = useNavigation().state === "idle";
  useEffect(() => {
    if (pronto) ref.current?.scrollIntoView({ block: "nearest" });
  }, [resposta, pronto]);
  return ref;
}

// A recusa aparece onde a pessoa está olhando (Pedro, 19/12/2026): logo
// abaixo da linha ou do formulário que a causou.
function MensagemDeRecusa({ recusa }: { recusa: { erro: string } }) {
  const ref = useMostrarQuandoPronto<HTMLParagraphElement>(recusa);
  return (
    <p role="alert" ref={ref}>
      {recusa.erro}
    </p>
  );
}

// O aviso de uma ação salva, com o botão "Desfazer", aparece com quem o
// causou (Pedro, 19/12/2026), como as recusas. A tela rola só o necessário
// para a frase e o botão aparecerem juntos. O desfazer vale para a última
// ação salva e mora no aviso: some junto com ele (troca de aba, recarregar,
// outra ação).
function AvisoDaAcao({
  resposta,
}: {
  resposta: { aviso: string | null; desfazer: string | null };
}) {
  const ref = useMostrarQuandoPronto<HTMLDivElement>(resposta);
  const { aviso, desfazer } = resposta;
  return (
    <div role="status" ref={ref}>
      {aviso && <p>{aviso}</p>}
      {desfazer && (
        <Form method="post" preventScrollReset>
          <input type="hidden" name="intent" value="desfazer" />
          <input type="hidden" name="desfazer" value={desfazer} />
          <button type="submit">Desfazer</button>
        </Form>
      )}
    </div>
  );
}

type RespostaDaAcao = { aviso: string | null; desfazer: string | null };

function LinhaMomento({
  momento,
  recusa,
  avisoAqui,
  aoExcluir,
}: {
  momento: Momento;
  // a recusa do último envio desta linha, mostrada logo abaixo dela
  recusa: { erro: string } | null;
  // o aviso da edição desta linha, mostrado logo abaixo dela
  avisoAqui: RespostaDaAcao | null;
  // true quando a confirmação abriu
  aoExcluir: () => boolean;
}) {
  const [horaInicio, setHoraInicio] = useState(momento.inicio.slice(11, 16));
  const [horaFim, setHoraFim] = useState(momento.fim.slice(11, 16));
  const duracao = duracaoDaEdicao(momento, horaInicio, horaFim);

  return (
    <tr>
      <td>
        <Form method="post" preventScrollReset style={{ display: "inline" }}>
          <input type="hidden" name="intent" value="editar" />
          <input type="hidden" name="id" value={momento.id} />
          <input type="hidden" name="dia" value={momento.dia} />
          <input
            name="nome"
            aria-label="Nome"
            defaultValue={momento.nome}
            required
          />
          <input
            name="hora_inicio"
            aria-label="Início"
            type="time"
            required
            value={horaInicio}
            onChange={(e) => setHoraInicio(e.target.value)}
          />
          <input
            name="hora_fim"
            aria-label="Fim"
            type="time"
            required
            value={horaFim}
            onChange={(e) => setHoraFim(e.target.value)}
          />
          <output>{duracao && `Duração: ${duracao}`}</output>{" "}
          <input
            name="musica"
            aria-label="Música"
            defaultValue={momento.musica ?? ""}
          />
          <button type="submit">Salvar</button>
        </Form>{" "}
        {/* A confirmação mostra antes o que a exclusão muda, e é ela que
            exclui. Este formulário só chega ao servidor quando não há o que
            confirmar: se a exclusão seria recusada, a recusa vem de lá; sem
            JavaScript, o envio vai sem a marca da confirmação e nada é
            gravado. */}
        <Form
          method="post"
          preventScrollReset
          style={{ display: "inline" }}
          onSubmit={(e) => {
            if (aoExcluir()) e.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="excluir" />
          <input type="hidden" name="id" value={momento.id} />
          <button type="submit">Excluir</button>
        </Form>
        <br />
        <small>
          {momento.inicio} → {momento.fim}
        </small>
        {recusa && <MensagemDeRecusa recusa={recusa} />}
        {avisoAqui && <AvisoDaAcao resposta={avisoAqui} />}
      </td>
    </tr>
  );
}

function FormNovoMomento({
  dia,
  doDia,
  recusa,
}: {
  dia: string;
  doDia: Momento[];
  // a recusa do último envio deste formulário, mostrada logo abaixo dele
  recusa: { erro: string } | null;
}) {
  const [horaInicio, setHoraInicio] = useState("");
  const [horaFim, setHoraFim] = useState("");
  const previa = previaDoNovo(dia, doDia, horaInicio, horaFim);

  return (
    <Form method="post" preventScrollReset>
      <input type="hidden" name="intent" value="adicionar" />
      <input type="hidden" name="dia" value={dia} />
      <p>
        <label>
          Nome <input name="nome" required />
        </label>{" "}
        <label>
          Início{" "}
          <input
            name="hora_inicio"
            type="time"
            required
            value={horaInicio}
            onChange={(e) => setHoraInicio(e.target.value)}
          />
        </label>{" "}
        <label>
          Fim{" "}
          <input
            name="hora_fim"
            type="time"
            required
            value={horaFim}
            onChange={(e) => setHoraFim(e.target.value)}
          />
        </label>{" "}
        <label>
          Música <input name="musica" />
        </label>{" "}
        <button type="submit">Adicionar</button>
      </p>
      <p>
        <output>
          {previa.duracao && `Duração: ${previa.duracao}`}
          {previa.duracao && previa.madrugada && " "}
          {previa.madrugada}
        </output>
      </p>
      {recusa && <MensagemDeRecusa recusa={recusa} />}
    </Form>
  );
}

export default function AdminCronograma({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { retiro, dias, diaAtivo, doDia, avisos, aMao } = loaderData;
  const recusa = actionData && "erro" in actionData ? actionData : null;
  // Recusa de uma linha que não está nesta aba (o cronograma mudou em outra
  // aba) não tem onde aparecer embaixo: vai para o topo.
  const lugar =
    recusa === null
      ? null
      : typeof recusa.lugar === "number" &&
          !doDia.some((m) => m.id === recusa.lugar)
        ? "topo"
        : recusa.lugar;
  // A resposta de uma ação salva que tem o que contar, e onde ela aparece. O
  // lugar que não está nesta aba (o cronograma mudou em outra aba) vira topo.
  const resposta =
    actionData &&
    "lugarDoAviso" in actionData &&
    (actionData.aviso || actionData.desfazer)
      ? actionData
      : null;
  const estaNaAba = (id: number) => doDia.some((m) => m.id === id);
  const lugarAviso: LugarDoAviso | null =
    resposta === null
      ? null
      : typeof resposta.lugarDoAviso === "number"
        ? estaNaAba(resposta.lugarDoAviso)
          ? resposta.lugarDoAviso
          : "topo"
        : typeof resposta.lugarDoAviso === "object" &&
            resposta.lugarDoAviso.depoisDe !== null &&
            !estaNaAba(resposta.lugarDoAviso.depoisDe)
          ? "topo"
          : resposta.lugarDoAviso;
  const depoisDe =
    typeof lugarAviso === "object" && lugarAviso !== null
      ? lugarAviso.depoisDe
      : undefined;
  // a linha do aviso de uma exclusão, no lugar da linha que saiu
  const linhaDoAviso = resposta && (
    <tr key="aviso">
      <td>
        <AvisoDaAcao resposta={resposta} />
      </td>
    </tr>
  );
  const choque = actionData && "choque" in actionData ? actionData.choque : null;
  const adicionado =
    actionData && "adicionado" in actionData
      ? (actionData.adicionado ?? null)
      : null;

  // Cancelar o modal de choque guarda qual prévia foi dispensada: a mesma
  // não reabre, mas um novo envio com choque abre o modal outra vez.
  const [choqueDispensado, setChoqueDispensado] = useState<typeof choque>(null);
  const [excluindoId, setExcluindoId] = useState<number | null>(null);

  // O formulário "Novo momento" só limpa depois de uma inclusão gravada: a
  // resposta seguinte (choque, erro, edição de outra linha) não pode apagar o
  // que a pessoa digitou justo quando ela precisa corrigir. Cada inclusão é
  // reconhecida pela resposta em si, não pelo id do momento: a tabela reusa
  // o id do último momento quando ele sai (por exemplo, pelo Desfazer).
  const [ultimaInclusao, setUltimaInclusao] = useState<typeof actionData>();
  const [inclusoes, setInclusoes] = useState(0);
  if (adicionado !== null && actionData !== ultimaInclusao) {
    setUltimaInclusao(actionData);
    setInclusoes(inclusoes + 1);
  }

  const planoExclusao =
    excluindoId === null ? null : planejarExclusao(doDia, excluindoId);
  const aMaoDoAlvo = excluindoId === null ? null : (aMao[excluindoId] ?? null);
  const exclusao =
    planoExclusao && planoExclusao.ok
      ? {
          ...textoExclusao(planoExclusao),
          linhaAMao: linhaFotosAMao(planoExclusao.alvo.nome, aMaoDoAlvo),
          previa: assinaturaDaExclusao(planoExclusao, aMaoDoAlvo),
        }
      : null;

  return (
    <main>
      <h1>Cronograma do {retiro.titulo}</h1>
      <p>
        <Link to="/admin/retiros">← Retiros</Link>
      </p>
      {recusa && lugar === "topo" && <MensagemDeRecusa recusa={recusa} />}
      {resposta && lugarAviso === "topo" && <AvisoDaAcao resposta={resposta} />}

      <nav>
        {dias.map((d) => {
          const rotulo = d === retiro.data_pre ? `Pré-retiro (${d})` : d;
          return (
            <Link key={d} to={`?dia=${d}`}>
              {d === diaAtivo ? <strong>[{rotulo}]</strong> : rotulo}
            </Link>
          );
        })}
      </nav>

      {avisos.length > 0 && (
        <ul>
          {avisos.map((texto) => (
            <li key={texto}>{texto}</li>
          ))}
        </ul>
      )}

      <table border={1}>
        <thead>
          <tr>
            <th>Momento (nome, início, fim, duração, música)</th>
          </tr>
        </thead>
        <tbody>
          {depoisDe === null && linhaDoAviso}
          {doDia.flatMap((m) => [
            // key com os valores atuais: os campos só leem o valor inicial na
            // montagem; sem remontar, um Salvar depois de a corrente andar
            // regravaria horários obsoletos
            <LinhaMomento
              key={`${m.id}|${m.inicio}|${m.fim}|${m.nome}|${m.musica}`}
              momento={m}
              recusa={recusa && lugar === m.id ? recusa : null}
              avisoAqui={resposta && lugarAviso === m.id ? resposta : null}
              aoExcluir={() => {
                if (!planejarExclusao(doDia, m.id).ok) return false;
                setExcluindoId(m.id);
                return true;
              }}
            />,
            ...(depoisDe === m.id ? [linhaDoAviso] : []),
          ])}
        </tbody>
      </table>

      <h2>Novo momento ({diaAtivo})</h2>
      {/* key: trocar de aba ou adicionar com sucesso remonta o formulário
          vazio; erro e choque mantêm o que foi digitado, para corrigir */}
      <FormNovoMomento
        key={`${diaAtivo}|${inclusoes}`}
        dia={diaAtivo}
        doDia={doDia}
        recusa={recusa && lugar === "novo" ? recusa : null}
      />
      {resposta && lugarAviso === "novo" && <AvisoDaAcao resposta={resposta} />}

      <Dialogo
        aberto={choque !== null && choque !== choqueDispensado}
        aoFechar={() => setChoqueDispensado(choque)}
        titulo={choque?.titulo ?? ""}
      >
        {choque && (
          <Form method="post" preventScrollReset>
            {choque.linhas.map((linha) => (
              <p key={linha}>{linha}</p>
            ))}
            <input type="hidden" name="intent" value="adicionar" />
            <input type="hidden" name="dia" value={choque.valores.dia} />
            <input type="hidden" name="nome" value={choque.valores.nome} />
            <input
              type="hidden"
              name="hora_inicio"
              value={choque.valores.horaInicio}
            />
            <input type="hidden" name="hora_fim" value={choque.valores.horaFim} />
            <input type="hidden" name="musica" value={choque.valores.musica} />
            <input type="hidden" name="resposta" value="sequencia" />
            <input type="hidden" name="previa" value={choque.previa} />
            <div className="janela-botoes">
              <button
                type="button"
                onClick={() => setChoqueDispensado(choque)}
                className="botao"
              >
                Cancelar
              </button>
              <button type="submit" className="botao botao-cheio">
                Colocar um depois do outro
              </button>
            </div>
          </Form>
        )}
      </Dialogo>

      <Dialogo
        aberto={exclusao !== null}
        aoFechar={() => setExcluindoId(null)}
        titulo={exclusao?.titulo ?? ""}
      >
        {exclusao && (
          <Form
            method="post"
            preventScrollReset
            onSubmit={() => setExcluindoId(null)}
          >
            <p>{exclusao.linha}</p>
            {exclusao.linhaAMao && <p>{exclusao.linhaAMao}</p>}
            <input type="hidden" name="intent" value="excluir" />
            <input type="hidden" name="id" value={excluindoId ?? ""} />
            <input type="hidden" name="previa" value={exclusao.previa} />
            <div className="janela-botoes">
              <button type="button" onClick={() => setExcluindoId(null)} className="botao">
                Cancelar
              </button>
              <button type="submit" className="botao botao-cheio">
                Excluir
              </button>
            </div>
          </Form>
        )}
      </Dialogo>
    </main>
  );
}
