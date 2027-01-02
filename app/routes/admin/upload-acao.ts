import type { Route } from "./+types/upload-acao";
import {
  contouTodas,
  lerChavesVistas,
  lerIdsParaApagar,
  textoApagado,
} from "~/lib/apagar";
import {
  apagarOriginais,
  prefixoR2,
  urlsDoArquivo,
} from "~/lib/assinatura.server";
import { abrirBilhete, selarBilhete } from "~/lib/bilhete";
import { chaveOriginal } from "~/lib/chaves-r2";
import { contextoCloudflare } from "~/lib/contexto";
import { acharEdicaoDoEnvio } from "~/lib/edicoes.server";
import { diasDoRetiro } from "~/lib/galeria";
import {
  leituraDoRetiro,
  lerRetiro,
  type RetiroLido,
} from "~/lib/leitura-do-retiro.server";
import { type Gravar, type Leitura, lerEGravar } from "~/lib/ler-e-gravar.server";
import { esquecerLista } from "~/lib/lista-do-acervo.server";
import {
  conferirEscolha,
  type LugarGravado,
  lugarDoRegistro,
  resolverLugar,
} from "~/lib/lugar";
import { extensaoDoTipo, mensagemTipoNaoSuportado } from "~/lib/tipo-arquivo";
import { ajusteDaFoto, tituloDaCamera } from "~/lib/relogio";
import { lerAjustes } from "~/lib/relogio.server";
import { ulid } from "~/lib/ulid";
import {
  destinoGravado,
  horasDoRegistro,
  lerDadosDaFoto,
  limiteImpedeRegistro,
  recusaDoLimiteNoEnvio,
  recusaPorTamanho,
  textoRecusaLimiteNoRegistro,
} from "~/lib/upload";

// As fotos da pergunta de quem apagou e ficou sem resposta. O teto por pedido é do apagar, por
// causa do R2, e a dúvida da tela pode juntar mais de um. Sem foto nenhuma ela é recusada: a
// resposta vazia quer dizer que todas saíram.
const lerChavesDaPergunta = (bruto: unknown): string[] | null =>
  Array.isArray(bruto) && bruto.length > 0 && bruto.every((c) => typeof c === "string" && c !== "")
    ? bruto
    : null;

// Quais das fotos pedidas estão em álbum. Os pares de número e chave vão num valor só: o D1 aceita
// 100 por consulta.
const fotosEmAlbum = (retiroId: number, pares: string): Leitura => ({
  sql: `SELECT json_group_array(arquivo_r2) FROM (
      SELECT arquivo_r2 FROM fotos f JOIN json_each(?2) par
          ON f.id = par.value ->> 0 AND f.arquivo_r2 = par.value ->> 1
       WHERE f.retiro_id = ?1 AND EXISTS (SELECT 1 FROM album_fotos WHERE foto_id = f.id)
       ORDER BY f.id)`,
  valores: [retiroId, pares],
});

// A tela pergunta aqui se o site está no ar e se o login vale: é o que decide a pausa do
// envio e a hora de continuar (conexao.client.ts). A consulta não lê linha nenhuma, e falha
// quando o banco está fora.
export async function loader({ context }: Route.LoaderArgs) {
  await context.get(contextoCloudflare).env.DB.prepare("SELECT 1").first();
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

// Resource route (sem componente): rota com componente devolve o HTML do
// documento num POST puro, então o JSON das ações precisa viver aqui.
//
// O cliente (envio.client.ts) trabalha arquivo por arquivo: assinar -> PUTs no
// R2 -> gravar. Nenhuma ação trata o lote inteiro: um lote longo não perde
// arquivo por URL vencida, e fechar a aba no meio só deixa no R2 os três que
// estavam subindo e os que esperavam a vez de gravar. As regras vivem nas
// funções puras de app/lib; aqui só se lê, chama e grava.
export async function action({ request, context, params }: Route.ActionArgs) {
  const { env } = context.get(contextoCloudflare);
  const corpo = (await request.json()) as Record<string, unknown>;
  const retiro = await acharEdicaoDoEnvio(env.DB, params.edicao, new URL(request.url));
  // cada arquivo diz isso e falha na hora, em vez de esperar pelo site
  if (retiro === null) {
    const nada = corpo.intent === "apagar" ? "Nada foi apagado" : "Não enviado";
    const erro = `${nada}: outra pessoa excluiu esta edição.`;
    return Response.json({ erro, edicaoSumiu: true }, { status: 404 });
  }
  const segredo = env.R2_SECRET_ACCESS_KEY;

  // Assina as três URLs de UM arquivo, logo antes do envio dele. A escolha de
  // lugar é conferida aqui, antes de qualquer PUT: recusa nunca deixa arquivo
  // no R2 sem registro. O que foi conferido segue selado no bilhete.
  if (corpo.intent === "assinar") {
    const nome = String(corpo.nome ?? "");
    const mime = String(corpo.mime ?? "");
    const ext = extensaoDoTipo(mime);
    if (!ext) {
      return Response.json({ erro: mensagemTipoNaoSuportado(nome, mime) });
    }
    const grande = recusaPorTamanho(nome, Number(corpo.tamanho) || 0);
    if (grande) return Response.json({ erro: grande });

    let lugar = null;
    if (corpo.escolha !== null && corpo.escolha !== undefined) {
      const { results: momentos } = await env.DB.prepare(
        "SELECT id, dia FROM momentos WHERE retiro_id = ?",
      )
        .bind(retiro.id)
        .all<{ id: number; dia: string }>();
      const conferida = conferirEscolha(
        corpo.escolha,
        momentos,
        diasDoRetiro(retiro),
      );
      if (!conferida.ok) return Response.json({ recusa: conferida.recusa });
      lugar = conferida.lugar;
    }

    const tipo = mime.startsWith("video/") ? "video" : "foto";
    // O limite da data de captura, antes de qualquer PUT: a foto cuja hora
    // corrigida pelo ajuste da câmera não cabe em capturada_em só entra com
    // lugar escolhido à mão (decisão do Pedro, 20/12/2026). A conferência é a
    // mesma do cartão, com os ajustes lidos do banco.
    const recusaLimite = recusaDoLimiteNoEnvio(
      tipo,
      corpo,
      await lerAjustes(env.DB, retiro.id),
      lugar !== null,
    );
    if (recusaLimite) return Response.json({ erro: recusaLimite });

    const chave = chaveOriginal(prefixoR2(), retiro.slug, ulid(), ext);
    return Response.json({
      bilhete: await selarBilhete(segredo, {
        chave,
        retiroId: retiro.id,
        tipo,
        lugar,
      }),
      urls: await urlsDoArquivo(env, chave, tipo),
    });
  }

  // As demais ações de envio só valem com um bilhete que este servidor selou.
  if (
    corpo.intent === "renovar" ||
    corpo.intent === "gravar" ||
    corpo.intent === "descartar"
  ) {
    const bilhete = await abrirBilhete(segredo, corpo.bilhete, retiro.id);
    if (!bilhete) {
      return Response.json({ erro: "Bilhete inválido." }, { status: 400 });
    }

    // URL vencida (403 no PUT): URLs novas para as mesmas chaves.
    if (corpo.intent === "renovar") {
      return Response.json({
        urls: await urlsDoArquivo(env, bilhete.chave, bilhete.tipo),
      });
    }

    // Para onde foi o arquivo, com os nomes que a tela diz: a mesma conta para o
    // gravar e para o descartar que acha o registro.
    const destinoDe = (
      lugar: LugarGravado,
      capturadaEm: string | null,
      { datas, momentos, eventos }: RetiroLido,
    ) =>
      destinoGravado(
        lugar,
        bilhete.tipo,
        capturadaEm,
        momentos,
        eventos,
        diasDoRetiro(datas ?? retiro),
      );

    // O arquivo que já está no banco: a resposta do gravar se perdeu no caminho, e
    // a tela pede de novo. Nulo se ele não está lá.
    const destinoDoQueJaEntrou = async () => {
      const gravada = await env.DB.prepare(
        `SELECT momento_id, evento_id, manual, dia_manual, capturada_em
           FROM fotos WHERE arquivo_r2 = ?`,
      )
        .bind(bilhete.chave)
        .first<{
          momento_id: number | null;
          evento_id: number | null;
          manual: number;
          dia_manual: string | null;
          capturada_em: string | null;
        }>();
      return (
        gravada &&
        destinoDe(
          lugarDoRegistro(gravada, bilhete.lugar),
          gravada.capturada_em,
          await lerRetiro(env.DB, retiro.id),
        )
      );
    };

    // Envio que falhou no meio: tira do R2 o que já tinha subido deste
    // arquivo. Nunca de um arquivo que chegou a ser gravado no banco.
    if (corpo.intent === "descartar") {
      const destino = await destinoDoQueJaEntrou();
      if (destino) return Response.json({ ok: false, destino });
      // Um gravar deste arquivo ficou sem resposta, e pode chegar depois desta pergunta: o que
      // subiu fica, para o registro não nascer sem arquivo.
      if (corpo.soPerguntar === true) return Response.json({ ok: true });
      const sobraram = await apagarOriginais(env, [bilhete.chave], prefixoR2());
      return Response.json({ ok: sobraram.length === 0 });
    }

    // Grava UM arquivo, logo depois dos PUTs dele. Sem resposta, a tela manda o mesmo
    // pedido outra vez: a chave é única, e o segundo recebe o destino do primeiro.
    const dados = lerDadosDaFoto(corpo.foto, bilhete.tipo);
    if (!dados) return Response.json({ falha: "banco" });
    // Se o cronograma, um evento ou o ajuste da câmera muda entre a leitura e o registro, a conta
    // recomeça: a foto ficaria no lugar de antes até a próxima mudança.
    const registrar = async (cronograma: RetiroLido, gravar: Gravar) => {
      // Foto de câmera já ajustada entra corrigida: capturada_em_arquivo guarda
      // o que veio do arquivo, capturada_em guarda a corrigida, e é dela que o
      // lugar pela data sai. O cartão na tela faz a mesma conta, com os mesmos
      // ajustes que o loader manda, para os dois dizerem o mesmo.
      const minutos = ajusteDaFoto(
        cronograma.ajustes,
        dados.marca,
        dados.modelo,
        dados.serial,
      );
      const horas = horasDoRegistro(dados.capturadaEm, minutos);
      // A exigência de lugar à mão conferida de novo: o ajuste da câmera pode
      // ter mudado entre assinar e gravar, inclusive durante os PUTs, e a foto
      // entraria em Geral sem a escolha que a regra exige. Recusando aqui, o
      // cartão diz por quê, e o navegador apaga do R2 o que este arquivo subiu, a
      // não ser que um gravar dele tenha ficado sem resposta (achado do CodeRabbit
      // no PR #17).
      if (
        limiteImpedeRegistro({
          tipo: bilhete.tipo,
          temLugarEscolhido: bilhete.lugar !== null,
          horas,
        })
      ) {
        // o ajuste pode ter mudado depois de um gravar que entrou e ficou sem resposta
        const destino = await destinoDoQueJaEntrou();
        if (destino) return Response.json({ destino });
        return Response.json({
          erro: textoRecusaLimiteNoRegistro(
            tituloDaCamera({
              marca: dados.marca ?? "",
              modelo: dados.modelo ?? "",
              serial: dados.serial,
            }),
          ),
        });
      }
      const lugar = resolverLugar(
        bilhete.lugar,
        horas.corrigida,
        cronograma.momentos,
        cronograma.eventos,
      );
      await gravar([
        env.DB.prepare(
          `INSERT INTO fotos (retiro_id, arquivo_r2, tipo, capturada_em,
             capturada_em_arquivo, momento_id, evento_id, largura, altura, duracao,
             aparelho_marca, aparelho_modelo, aparelho_serial, manual, dia_manual)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          retiro.id,
          bilhete.chave,
          bilhete.tipo,
          horas.corrigida,
          horas.arquivo,
          lugar.momentoId,
          lugar.eventoId,
          dados.largura,
          dados.altura,
          dados.duracao,
          dados.marca,
          dados.modelo,
          dados.serial,
          lugar.manual,
          lugar.diaManual,
        ),
      ]);
      return Response.json({ destino: destinoDe(lugar, horas.corrigida, cronograma) });
    };
    try {
      return await lerEGravar(env.DB, leituraDoRetiro(retiro.id), registrar);
    } catch {
      const destino = await destinoDoQueJaEntrou().catch(() => null);
      return Response.json(destino ? { destino } : { falha: "banco" });
    }
  }

  // A conta que a janela de excluir a edição mostra, na lista de retiros.
  if (corpo.intent === "contar") {
    const conta = await env.DB.prepare(
      `SELECT COUNT(*) - COALESCE(SUM(tipo = 'video'), 0) AS fotos,
              COALESCE(SUM(tipo = 'video'), 0) AS videos FROM fotos WHERE retiro_id = ?`,
    )
      .bind(retiro.id)
      .first();
    return Response.json(conta);
  }

  // A pergunta de quem apagou e ficou sem resposta: quais das fotos pedidas ainda existem. É
  // pela chave, que não se repete: o número da que saiu pode já ser de outra.
  if (corpo.intent === "restam") {
    const chaves = lerChavesDaPergunta(corpo.chaves);
    if (chaves === null) {
      return Response.json({ erro: "A pergunta não trouxe a lista das fotos." }, { status: 400 });
    }
    // a lista vai num parâmetro só (json_each): o D1 aceita 100 por consulta
    const { results } = await env.DB.prepare(
      `SELECT arquivo_r2 FROM fotos
        WHERE retiro_id = ? AND arquivo_r2 IN (SELECT value FROM json_each(?))`,
    )
      .bind(retiro.id, JSON.stringify(chaves))
      .all<{ arquivo_r2: string }>();
    return Response.json({ restam: results.map((f) => f.arquivo_r2) });
  }

  // Apagar foto: as chaves saem do banco, nunca do navegador, e só de fotos
  // deste retiro. Registro primeiro (album_fotos vai na cascata), arquivo
  // depois: nunca sobra registro apontando para arquivo apagado. Arquivo que
  // não sair do R2 volta na resposta, para a tela listar.
  if (corpo.intent === "apagar") {
    const pedido = lerIdsParaApagar(corpo.ids);
    if (!pedido.ok) return Response.json({ erro: pedido.erro }, { status: 400 });
    // A chave que a grade mostrou vai junto de cada id, só para conferir: a
    // linha sai se o id ainda for da mesma foto (lerChavesVistas, em apagar.ts).
    const vistas = lerChavesVistas(corpo.chaves, pedido.ids);
    if (!vistas.ok) return Response.json({ erro: vistas.erro }, { status: 400 });
    const pares = JSON.stringify(vistas.pares);
    let fotos: { id: number; arquivo_r2: string; tipo: "foto" | "video" }[];
    try {
      const saiu = await lerEGravar(
        env.DB,
        fotosEmAlbum(retiro.id, pares),
        async (emAlbum: string[], gravar) => {
          // Outra pessoa pôs foto em álbum depois que a tela abriu, e a pergunta não contou: a
          // janela volta com o número de agora (Pedro, 01/01/2027).
          if (!contouTodas(emAlbum, corpo.emAlbum)) return { emAlbum };
          // Um comando só: as chaves voltam das mesmas linhas que saíram, e dois
          // pedidos ao mesmo tempo nunca apagam nem contam a mesma foto. A lista
          // pronta sai junto: os números e as abas do site acompanham na hora.
          const [{ results }] = await gravar([
            env.DB.prepare(
              `DELETE FROM fotos
                WHERE retiro_id = ?
                  AND (id, arquivo_r2) IN (
                    SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]')
                      FROM json_each(?))
                RETURNING id, arquivo_r2, tipo`,
            ).bind(retiro.id, pares),
            esquecerLista(env.DB, retiro.id),
          ]);
          return { fotos: results as typeof fotos };
        },
      );
      if ("emAlbum" in saiu) return Response.json(saiu);
      ({ fotos } = saiu);
    } catch {
      return Response.json(
        {
          erro: "Nada foi apagado: o banco recusou o pedido. Tente de novo; se o erro voltar, avise quem cuida do painel da Cloudflare.",
        },
        { status: 500 },
      );
    }
    const sobraram = await apagarOriginais(
      env,
      fotos.map((f) => f.arquivo_r2),
      prefixoR2(),
    );
    const videos = fotos.filter((f) => f.tipo === "video").length;
    return Response.json({
      apagadas: fotos.length,
      texto: textoApagado(fotos.length - videos, videos, sobraram.length),
      sobraram,
    });
  }

  return Response.json({ erro: "Ação desconhecida." }, { status: 400 });
}
