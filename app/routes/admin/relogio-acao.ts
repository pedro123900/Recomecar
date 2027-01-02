import type { Route } from "./+types/relogio-acao";
import { contextoCloudflare } from "~/lib/contexto";
import { acharEdicao } from "~/lib/edicoes.server";
import { leituraDoRetiro, type RetiroLido } from "~/lib/leitura-do-retiro.server";
import { type Gravar, lerEGravar } from "~/lib/ler-e-gravar.server";
import { edicaoSumiu } from "~/lib/outra-pessoa";
import { aplicarRetag } from "~/lib/retag.server";
import {
  agoraEmBrasilia,
  apagarAjusteSql,
  atualizarHoras,
  gravarAjuste,
  textoPrevia,
  textoLugaresPendentes,
  textoRecusaAjuste,
  textoTirarSemFoto,
  tituloDaCamera,
} from "~/lib/relogio";
import { montarPrevia, type PedidoDePrevia } from "~/lib/relogio.server";

// Resource route (sem componente): rota com componente devolve o HTML do
// documento num POST puro, então o JSON da ação vive aqui. As contas estão em
// app/lib/relogio.ts, e a leitura em app/lib/relogio.server.ts; aqui só se
// confere, grava e roda o re-tag.
export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await acharEdicao(db, params.edicao);
  // com o 400, a tela não lê a página de novo, que já não existe
  if (retiro === null) {
    return Response.json(
      { erro: edicaoSumiu("Nada foi ajustado."), edicaoSumiu: true },
      { status: 400 },
    );
  }

  const form = await request.formData();
  const texto = (campo: string) => String(form.get(campo) ?? "");
  const serialBruto = form.get("serial");
  const camera = {
    marca: texto("marca"),
    modelo: texto("modelo"),
    serial: typeof serialBruto === "string" && serialBruto !== "" ? serialBruto : null,
  };
  const nome = tituloDaCamera(camera);
  const tirando = texto("intent") === "tirar";
  const acaoBruta = texto("acao");
  const pedido: PedidoDePrevia = {
    camera,
    acao: tirando ? "tirar" : acaoBruta === "camera" ? "camera" : "foto",
    foto: texto("foto") || null,
    data: texto("data"),
    hora: texto("hora"),
    // A hora de agora que a prévia usou, só no modo câmera: a conta tem que
    // sair do mesmo par que a pessoa viu, e não de um instante novo.
    referenciaCerta: texto("referencia") || null,
    ateFoto: Number(texto("ate_foto")),
  };
  if (camera.marca === "" || camera.modelo === "") {
    return Response.json({ erro: textoRecusaAjuste({ motivo: "formulario" }) });
  }

  const agora = new Date();
  // O servidor recalcula a prévia e só grava a que a pessoa viu: se alguém
  // apagou foto ou mexeu no cronograma em outra aba, os números mudam, a
  // assinatura muda e nada é gravado. A foto que chegou depois entra no ajuste, e
  // o "Pronto" conta com ela. Devolve a resposta, quando a ação termina
  // aqui, ou a prévia gravada, que ainda pede o re-tag.
  const ajustar = async (lido: RetiroLido, gravar: Gravar) => {
    const resultado = await montarPrevia(db, retiro.id, pedido, agora, lido);
    if (!resultado.ok) {
      return Response.json({ erro: textoRecusaAjuste(resultado.recusa) });
    }

    // A prévia nova chega pelo loader: a revalidação que segue o fetcher
    // recalcula a tela com os fatos de agora, do mesmo endereço.
    //
    // A câmera que ficou sem foto não tem números a comparar, mas a marca dela
    // também é conferida, e carrega o ajuste que a prévia mostrou. Sem isso, a
    // prévia que mostrou fotos voltando à hora do arquivo gravaria a remoção
    // mesmo depois de outra aba apagar todas elas, e uma aba velha apagaria um
    // ajuste trocado no meio (achado do Gemini, 19/12/2026).
    if (texto("previa") !== resultado.assinatura) {
      return Response.json({ erro: textoRecusaAjuste({ motivo: "previa-velha" }) });
    }

    // UM UPDATE para a câmera inteira, com a conta de data no SQL: a hora nova
    // sai sempre de capturada_em_arquivo, nunca da corrigida de agora. O SQL
    // mora em relogio.ts, como o alcance, para o teste alcançar. Vai também sem
    // foto na câmera: a que entrar neste instante já vem corrigida.
    const novoAjuste = resultado.semFoto ? 0 : resultado.previa.novoAjuste;
    const horas = atualizarHoras(retiro.id, camera, novoAjuste);
    // ajuste zero é o mesmo que não ter ajuste: a linha sai (o CHECK do schema
    // também não aceitaria minutos = 0)
    const linha =
      resultado.semFoto || novoAjuste === 0
        ? apagarAjusteSql(retiro.id, camera)
        : gravarAjuste(retiro.id, camera, {
            minutos: novoAjuste,
            origem: pedido.acao === "camera" ? "camera" : "foto",
            referenciaLida: resultado.referenciaLida,
            referenciaCerta: resultado.referenciaCerta,
            criadoEm: agoraEmBrasilia(agora),
          });
    const [mudaram] = await gravar([
      db.prepare(horas.sql).bind(...horas.binds),
      db.prepare(linha.sql).bind(...linha.binds),
    ]);
    // a câmera que a prévia viu sem foto pode ter recebido uma no meio
    return { ...resultado, temFoto: !resultado.semFoto || mudaram.meta.changes > 0 };
  };

  let feito: Awaited<ReturnType<typeof ajustar>>;
  try {
    feito = await lerEGravar(db, leituraDoRetiro(retiro.id), ajustar);
  } catch {
    return Response.json({ erro: textoRecusaAjuste({ motivo: "banco" }) });
  }
  if (feito instanceof Response) return feito;
  // A hora mudou, então o lugar das fotos do motor muda junto, na mesma ação.
  // Isto não cabe no batch de cima: o re-tag lê as horas novas para recalcular.
  // Falhando aqui, a hora já está gravada e o lugar não: a tela diz o que ficou
  // pendente, em vez de um "Pronto" com destinos que não aconteceram.
  let recolocou = true;
  try {
    await aplicarRetag(db, retiro.id);
  } catch {
    recolocou = false;
  }

  if (!recolocou && feito.temFoto) {
    // `horasGravadas` diz à tela que a ação terminou mesmo sem "Pronto": a
    // prévia sai do endereço e não volta recalculada contra este aviso.
    return Response.json({
      erro: textoLugaresPendentes(nome, feito.semFoto || feito.previa.novoAjuste === 0),
      horasGravadas: true,
    });
  }
  if (feito.semFoto) {
    // `cameraFora` diz à tela que esta câmera some da lista: sem foto e agora
    // sem ajuste, ela não tem mais página (item 4 da conferência, 20/12/2026).
    return Response.json({
      ok: true,
      cameraFora: true,
      linhas: [textoTirarSemFoto(nome, "depois")],
    });
  }
  return Response.json({
    ok: true,
    linhas: textoPrevia(feito.previa, nome, "depois", tirando, feito.nomes),
  });
}
