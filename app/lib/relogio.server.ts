// Leituras do banco para a tela de ajuste de relógio. As contas estão todas em
// relogio.ts; aqui só se lê e se monta a prévia, com as MESMAS funções que a
// rota de recurso usa para gravar: a tela e o servidor nunca podem discordar.

import { lerRetiro, type RetiroLido } from "./leitura-do-retiro.server";
import {
  CONSULTA_CAMERAS,
  agoraEmBrasilia,
  alcanceDoAjuste,
  assinaturaDoAjuste,
  assinaturaSemFoto,
  chaveDaCamera,
  dataDoCalendario,
  dataHoraDoCalendario,
  diferencaEmMinutos,
  montarCameras,
  previaDoAjuste,
  tituloDaCamera,
  type AjusteDoBanco,
  type Camera,
  type FotoDoAjuste,
  type NomesDosDestinos,
  type PreviaAjuste,
  type RecusaAjuste,
} from "./relogio";

export interface CameraPedida {
  marca: string;
  modelo: string;
  serial: string | null;
}

export async function lerAjustes(
  db: D1Database,
  retiroId: number,
): Promise<AjusteDoBanco[]> {
  const { results } = await db
    .prepare(
      `SELECT aparelho_marca, aparelho_modelo, aparelho_serial, minutos, origem,
              referencia_lida, referencia_certa, criado_em
         FROM ajustes_relogio WHERE retiro_id = ?`,
    )
    .bind(retiroId)
    .all<AjusteDoBanco>();
  return results;
}

export async function lerCameras(
  db: D1Database,
  retiroId: number,
): Promise<Camera[]> {
  const { results: grupos } = await db
    .prepare(CONSULTA_CAMERAS)
    .bind(retiroId)
    .all<Parameters<typeof montarCameras>[0][number]>();
  return montarCameras(grupos, await lerAjustes(db, retiroId));
}

// O que fica de fora de toda câmera, em grupos que não se sobrepõem: foto sem
// hora no arquivo, vídeo (que entra sempre sem data) e foto com hora mas sem
// marca ou modelo.
export async function contarForaDeCamera(db: D1Database, retiroId: number) {
  const linha = await db
    .prepare(
      `SELECT
         SUM(CASE WHEN tipo = 'foto' AND capturada_em_arquivo IS NULL
                  THEN 1 ELSE 0 END) AS sem_data,
         SUM(CASE WHEN tipo = 'video' THEN 1 ELSE 0 END) AS videos,
         SUM(CASE WHEN tipo = 'foto' AND capturada_em_arquivo IS NOT NULL
                   AND (aparelho_marca IS NULL OR aparelho_modelo IS NULL)
                  THEN 1 ELSE 0 END) AS sem_aparelho
         FROM fotos WHERE retiro_id = ?`,
    )
    .bind(retiroId)
    .first<{ sem_data: number | null; videos: number | null; sem_aparelho: number | null }>();
  return {
    semData: linha?.sem_data ?? 0,
    videos: linha?.videos ?? 0,
    semAparelho: linha?.sem_aparelho ?? 0,
  };
}

// As fotos que o ajuste alcança, pelo MESMO fragmento do UPDATE que grava: a
// prévia e a gravação enxergam exatamente o mesmo conjunto.
export async function lerFotosDaCamera(
  db: D1Database,
  retiroId: number,
  camera: CameraPedida,
): Promise<FotoDoAjuste[]> {
  const alcance = alcanceDoAjuste(retiroId, camera);
  const { results } = await db
    .prepare(
      `SELECT id, capturada_em, capturada_em_arquivo, momento_id, evento_id, manual
         FROM fotos WHERE ${alcance.sql}`,
    )
    .bind(...alcance.binds)
    .all<FotoDoAjuste>();
  return results;
}

export function acharAjuste(
  ajustes: AjusteDoBanco[],
  camera: CameraPedida,
): AjusteDoBanco | null {
  const chave = chaveDaCamera(camera.marca, camera.modelo, camera.serial);
  return (
    ajustes.find(
      (a) =>
        chaveDaCamera(a.aparelho_marca, a.aparelho_modelo, a.aparelho_serial) ===
        chave,
    ) ?? null
  );
}

// O que a tela pede e o que a rota de recurso confere de novo na hora de
// gravar. `data` e `hora` são o que a pessoa digitou ('YYYY-MM-DD' e 'HH:MM').
export interface PedidoDePrevia {
  camera: CameraPedida;
  // 'foto': a hora certa de uma foto; 'camera': a hora que a câmera mostra
  // agora; 'tirar': voltar todas as fotos à hora do arquivo
  acao: "foto" | "camera" | "tirar";
  // a chave do arquivo da foto escolhida, e não o número: o banco dá à foto nova o
  // número da última apagada
  foto: string | null;
  data: string;
  hora: string;
  // Só do modo 'camera': a hora de agora que a PRÉVIA usou, devolvida pela
  // confirmação. Sem ela, o POST pegaria outro instante, a diferença mudaria
  // de minuto enquanto a pessoa lê e a gravação seria recusada como prévia
  // velha sem o acervo ter mudado (achado do Gemini e do Codex, 19/12/2026).
  // A pessoa já escolhe o outro lado da conta no campo da tela, então aceitar
  // este não lhe dá poder nenhum que ela não tivesse.
  referenciaCerta?: string | null;
  // O número da última foto que a prévia contou, devolvido pela confirmação. As que
  // chegaram depois não mudam a marca, e o ajuste vale também para elas.
  ateFoto?: number | null;
}

export type ResultadoPrevia =
  | { ok: false; recusa: RecusaAjuste }
  // tirar o ajuste de uma câmera que ficou sem foto: não há prévia a mostrar
  | { ok: true; semFoto: true; ajusteAtual: AjusteDoBanco; assinatura: string; ateFoto: number }
  | {
      ok: true;
      semFoto: false;
      previa: Extract<PreviaAjuste, { ok: true }>;
      // os nomes dos destinos que a prévia aponta, para o texto
      nomes: NomesDosDestinos;
      assinatura: string;
      ateFoto: number;
      referenciaLida: string;
      referenciaCerta: string;
    };

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

// Monta a prévia a partir do pedido. É a função que o loader chama para mostrar
// e que a ação chama para conferir antes de gravar: as duas passam pelas mesmas
// recusas, na mesma ordem. A ação entrega o que leu, que é o que ela confere ao
// gravar.
export async function montarPrevia(
  db: D1Database,
  retiroId: number,
  pedido: PedidoDePrevia,
  agora: Date,
  lido?: RetiroLido,
): Promise<ResultadoPrevia> {
  const { ajustes, momentos, eventos } = lido ?? (await lerRetiro(db, retiroId));
  const atual = acharAjuste(ajustes, pedido.camera);
  const ajusteAtual = atual?.minutos ?? 0;
  const nome = tituloDaCamera(pedido.camera);

  let novoAjuste: number;
  let referenciaLida: string;
  let referenciaCerta: string;

  if (pedido.acao === "tirar") {
    if (atual === null) return { ok: false, recusa: { motivo: "sem-ajuste", camera: nome } };
    novoAjuste = 0;
    referenciaLida = atual.referencia_lida;
    referenciaCerta = atual.referencia_certa;
  } else {
    if (!dataDoCalendario(pedido.data) || !HORA.test(pedido.hora)) {
      return { ok: false, recusa: { motivo: "formulario" } };
    }
    const digitada = `${pedido.data} ${pedido.hora}:00`;
    if (pedido.acao === "camera") {
      // A pessoa digita o que a câmera mostra AGORA, e a referência certa é a
      // hora de agora em Brasília. Vale só se ninguém acertou o relógio da
      // câmera depois do retiro, e o texto de ajuda diz isso.
      referenciaLida = digitada;
      // A confirmação devolve a hora que a prévia usou; o loader, que monta a
      // prévia pela primeira vez, não manda nenhuma e o servidor olha o
      // relógio dele.
      const daPrevia = pedido.referenciaCerta ?? null;
      if (daPrevia !== null && !dataHoraDoCalendario(daPrevia)) {
        return { ok: false, recusa: { motivo: "formulario" } };
      }
      referenciaCerta = daPrevia ?? agoraEmBrasilia(agora);
    } else {
      // A hora certa de uma foto: a referência lida é a hora DO ARQUIVO dela,
      // não a corrigida que a tela mostra, para o ajuste novo nunca somar em
      // cima do anterior.
      const foto = await db
        .prepare(
          `SELECT retiro_id, tipo, capturada_em_arquivo, aparelho_marca,
                  aparelho_modelo, aparelho_serial
             FROM fotos WHERE arquivo_r2 = ?`,
        )
        .bind(pedido.foto)
        .first<{
          retiro_id: number;
          tipo: string;
          capturada_em_arquivo: string | null;
          aparelho_marca: string | null;
          aparelho_modelo: string | null;
          aparelho_serial: string | null;
        }>();
      if (!foto || foto.retiro_id !== retiroId) {
        return { ok: false, recusa: { motivo: "foto-de-outra-edicao" } };
      }
      // `tipo` entra na conferência em vez de depender de o vídeo nunca ter
      // hora no arquivo: o alcance do UPDATE exige tipo = 'foto', e as duas
      // consultas têm que ver o mesmo conjunto (achado do Gemini, 19/12/2026).
      const daCamera =
        foto.tipo === "foto" &&
        foto.aparelho_marca !== null &&
        foto.aparelho_modelo !== null &&
        chaveDaCamera(foto.aparelho_marca, foto.aparelho_modelo, foto.aparelho_serial) ===
          chaveDaCamera(pedido.camera.marca, pedido.camera.modelo, pedido.camera.serial);
      if (!daCamera || foto.capturada_em_arquivo === null) {
        return { ok: false, recusa: { motivo: "foto-de-outra-camera", camera: nome } };
      }
      referenciaLida = foto.capturada_em_arquivo;
      referenciaCerta = digitada;
    }
    novoAjuste = diferencaEmMinutos(referenciaLida, referenciaCerta);
  }

  const fotos = await lerFotosDaCamera(db, retiroId, pedido.camera);
  const ateFoto = pedido.ateFoto ?? fotos.reduce((maior, f) => Math.max(maior, f.id), 0);
  if (fotos.length === 0 && pedido.acao === "tirar" && atual !== null) {
    const assinatura = assinaturaSemFoto(atual);
    return { ok: true, semFoto: true, ajusteAtual: atual, assinatura, ateFoto };
  }
  // O nome de cada momento e de cada evento vem junto das janelas, porque a prévia
  // diz para onde as fotos vão: é a mesma leitura que alimenta o motor, sem
  // consulta à parte na rota (item 1 da conferência do Pedro, 20/12/2026).
  const nomes: NomesDosDestinos = {
    momentos: Object.fromEntries(momentos.map((m) => [m.id, m.nome])),
    eventos: Object.fromEntries(eventos.map((e) => [e.id, e.nome])),
  };
  const previa = previaDoAjuste(fotos, novoAjuste, ajusteAtual, momentos, eventos);
  if (!previa.ok) {
    if (previa.motivo === "sem-foto") {
      return { ok: false, recusa: { motivo: "sem-foto", camera: nome } };
    }
    if (previa.motivo === "diferenca-zero") {
      return {
        ok: false,
        recusa: { motivo: "diferenca-zero", temAjuste: previa.temAjuste },
      };
    }
    return {
      ok: false,
      recusa: {
        motivo: "fora-do-limite",
        minutos: previa.minutos,
        lidaEm: previa.lidaEm,
        cairiaEm: previa.cairiaEm,
      },
    };
  }
  // A marca sai só das fotos que a prévia contou.
  const contadas = fotos.filter((f) => f.id <= ateFoto);
  const daMarca = previaDoAjuste(contadas, novoAjuste, ajusteAtual, momentos, eventos);
  const assinatura = daMarca.ok
    ? assinaturaDoAjuste(daMarca)
    : pedido.acao === "tirar" && contadas.length === 0
      ? assinaturaSemFoto(atual!)
      : "";
  return {
    ok: true,
    semFoto: false,
    previa,
    nomes,
    assinatura,
    ateFoto,
    referenciaLida,
    referenciaCerta,
  };
}
