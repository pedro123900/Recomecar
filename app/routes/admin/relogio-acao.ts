import type { Route } from "./+types/relogio-acao";
import { contextoCloudflare } from "~/lib/contexto";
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
import type { Retiro } from "~/lib/tipos";

// Resource route (sem componente): rota com componente devolve o HTML do
// documento num POST puro, então o JSON da ação vive aqui. As contas estão em
// app/lib/relogio.ts, e a leitura em app/lib/relogio.server.ts; aqui só se
// confere, grava e roda o re-tag.
export async function action({ request, context, params }: Route.ActionArgs) {
  const db = context.get(contextoCloudflare).env.DB;
  const retiro = await db
    .prepare("SELECT id FROM retiros WHERE slug = ?")
    .bind(params.edicao)
    .first<Pick<Retiro, "id">>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });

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
    fotoId: Number(form.get("foto")) || null,
    data: texto("data"),
    hora: texto("hora"),
    // A hora de agora que a prévia usou, só no modo câmera: a conta tem que
    // sair do mesmo par que a pessoa viu, e não de um instante novo.
    referenciaCerta: texto("referencia") || null,
  };
  if (camera.marca === "" || camera.modelo === "") {
    return Response.json({ erro: textoRecusaAjuste({ motivo: "formulario" }) });
  }

  const agora = new Date();
  // O servidor recalcula a prévia e só grava a que a pessoa viu: se alguém
  // apagou foto ou mexeu no cronograma em outra aba, os números mudam, a
  // assinatura muda e nada é gravado.
  const resultado = await montarPrevia(db, retiro.id, pedido, agora);
  if (!resultado.ok) {
    return Response.json({ erro: textoRecusaAjuste(resultado.recusa) });
  }

  // Câmera que ficou sem foto: não há números a comparar, mas a marca da
  // prévia é conferida do mesmo jeito, e ela carrega o ajuste que a prévia
  // mostrou. Sem isso, a prévia que mostrou fotos voltando à hora do arquivo
  // gravaria a remoção mesmo depois de outra aba apagar todas elas, e uma aba
  // velha apagaria um ajuste trocado no meio (achado do Gemini, 19/12/2026).
  if (resultado.semFoto) {
    if (texto("previa") !== resultado.assinatura) {
      return Response.json({ erro: textoRecusaAjuste({ motivo: "previa-velha" }) });
    }
    try {
      await apagarAjuste(db, retiro.id, camera);
    } catch {
      return Response.json({ erro: textoRecusaAjuste({ motivo: "banco" }) });
    }
    // `cameraFora` diz à tela que esta câmera some da lista: sem foto e agora
    // sem ajuste, ela não tem mais página (item 4 da conferência, 20/12/2026).
    return Response.json({
      ok: true,
      cameraFora: true,
      linhas: [textoTirarSemFoto(nome, "depois")],
    });
  }

  // A prévia nova chega pelo loader: a revalidação que segue o fetcher
  // recalcula a tela com os fatos de agora, do mesmo endereço.
  if (texto("previa") !== resultado.assinatura) {
    return Response.json({ erro: textoRecusaAjuste({ motivo: "previa-velha" }) });
  }

  const { previa, nomes } = resultado;
  try {
    // UM UPDATE para a câmera inteira, com a conta de data no SQL: a hora nova
    // sai sempre de capturada_em_arquivo, nunca da corrigida de agora. O SQL
    // mora em relogio.ts, como o alcance, para o teste alcançar.
    const horas = atualizarHoras(retiro.id, camera, previa.novoAjuste);
    // ajuste zero é o mesmo que não ter ajuste: a linha sai (o CHECK do schema
    // também não aceitaria minutos = 0)
    const linha =
      previa.novoAjuste === 0
        ? apagarAjusteSql(retiro.id, camera)
        : gravarAjuste(retiro.id, camera, {
            minutos: previa.novoAjuste,
            origem: pedido.acao === "camera" ? "camera" : "foto",
            referenciaLida: resultado.referenciaLida,
            referenciaCerta: resultado.referenciaCerta,
            criadoEm: agoraEmBrasilia(agora),
          });
    await db.batch([
      db.prepare(horas.sql).bind(...horas.binds),
      db.prepare(linha.sql).bind(...linha.binds),
    ]);
  } catch {
    return Response.json({ erro: textoRecusaAjuste({ motivo: "banco" }) });
  }
  // A hora mudou, então o lugar das fotos do motor muda junto, na mesma ação.
  // Isto não cabe no batch de cima: o re-tag lê as horas novas para recalcular.
  // Falhando aqui, a hora já está gravada e o lugar não: a tela diz o que ficou
  // pendente, em vez de um "Pronto" com destinos que não aconteceram.
  try {
    await aplicarRetag(db, retiro.id);
  } catch {
    // `horasGravadas` diz à tela que a ação terminou mesmo sem "Pronto": a
    // prévia sai do endereço e não volta recalculada contra este aviso.
    return Response.json({
      erro: textoLugaresPendentes(nome, previa.novoAjuste === 0),
      horasGravadas: true,
    });
  }

  return Response.json({
    ok: true,
    linhas: textoPrevia(previa, nome, "depois", tirando, nomes),
  });
}

function apagarAjuste(
  db: D1Database,
  retiroId: number,
  camera: { marca: string; modelo: string; serial: string | null },
) {
  const f = apagarAjusteSql(retiroId, camera);
  return db.prepare(f.sql).bind(...f.binds).run();
}
