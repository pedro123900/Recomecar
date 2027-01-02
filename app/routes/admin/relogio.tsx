import { useEffect, useRef } from "react";
import {
  Form,
  Link,
  useFetcher,
  useLocation,
  useNavigate,
  useNavigation,
  useSearchParams,
} from "react-router";
import type { Route } from "./+types/relogio";
import { FraseDoFormulario } from "~/componentes/frase-do-formulario";
import { contextoCloudflare } from "~/lib/contexto";
import {
  FOTOS_POR_PAGINA,
  itemGaleria,
  paginar,
  type LinhaFotoGaleria,
} from "~/lib/galeria";
import { COLUNAS_GRADE, ORDEM_CRONOLOGICA } from "~/lib/retiro-publico.server";
import {
  alcanceDoAjuste,
  avisoSemSerie,
  destinoDepoisDeGravar,
  linhaDaCamera,
  gravacaoTerminada,
  mostrarResultado,
  passosDaResposta,
  resultadoDispensado,
  textoDoAjusteGuardado,
  textoForaDeCamera,
  textoPrevia,
  textoRecusaAjuste,
  textoTirarSemFoto,
  tituloDaCamera,
  type Camera,
} from "~/lib/relogio";
import {
  contarForaDeCamera,
  lerCameras,
  montarPrevia,
  type CameraPedida,
} from "~/lib/relogio.server";
import type { Retiro } from "~/lib/tipos";
import { dataHoraBr } from "~/lib/formato";
import { VER_OS_RETIROS } from "~/lib/outra-pessoa";

export function meta() {
  return [{ title: "Ajustar relógio | Grupo Recomeçar" }];
}

async function carregarRetiro(db: D1Database, slug: string): Promise<Retiro> {
  const retiro = await db
    .prepare("SELECT * FROM retiros WHERE slug = ?")
    .bind(slug)
    .first<Retiro>();
  if (!retiro) throw new Response("Retiro não encontrado", { status: 404 });
  return retiro;
}

// A câmera escolhida vem na URL em campos separados, e não numa chave única: o
// endereço fica legível e não depende da ordem da lista.
function cameraDaUrl(params: URLSearchParams): CameraPedida | null {
  const marca = params.get("marca");
  const modelo = params.get("modelo");
  if (!marca || !modelo) return null;
  const serial = params.get("serial");
  return { marca, modelo, serial: serial === null || serial === "" ? null : serial };
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const { env } = context.get(contextoCloudflare);
  const retiro = await carregarRetiro(env.DB, params.edicao);
  const url = new URL(request.url);
  const cameras = await lerCameras(env.DB, retiro.id);
  const fora = await contarForaDeCamera(env.DB, retiro.id);
  const escolhida = cameraDaUrl(url.searchParams);

  const base = {
    retiro,
    cameras,
    linhasFora: textoForaDeCamera(fora.semData, fora.videos, fora.semAparelho),
    escolhida,
  };
  if (escolhida === null) {
    return { ...base, fotos: [], total: 0, pag: null, previa: null };
  }

  // Grade paginada só das fotos daquela câmera, pelo mesmo fragmento do UPDATE.
  const alcance = alcanceDoAjuste(retiro.id, escolhida, "f");
  const contagem = await env.DB.prepare(
    `SELECT COUNT(*) AS total FROM fotos f WHERE ${alcance.sql}`,
  )
    .bind(...alcance.binds)
    .first<{ total: number }>();
  const total = contagem?.total ?? 0;
  const pag = paginar(total, url.searchParams.get("pagina") ?? undefined);
  const { results } = await env.DB.prepare(
    `SELECT ${COLUNAS_GRADE}, f.capturada_em, f.capturada_em_arquivo
       FROM fotos f
       LEFT JOIN momentos m ON m.id = f.momento_id
       LEFT JOIN eventos e ON e.id = f.evento_id
      WHERE ${alcance.sql}
      ${ORDEM_CRONOLOGICA} LIMIT ? OFFSET ?`,
  )
    .bind(...alcance.binds, FOTOS_POR_PAGINA, pag.offset)
    .all<
      LinhaFotoGaleria & {
        capturada_em: string | null;
        capturada_em_arquivo: string | null;
      }
    >();
  const fotos = results.map((l) => ({
    ...itemGaleria(l, retiro.titulo, env.MIDIA_URL_PUBLICA),
    chave: l.arquivo_r2,
    capturadaEm: l.capturada_em,
    doArquivo: l.capturada_em_arquivo,
  }));

  // Prévia: sai do loader (GET), com os valores digitados na URL, para a rota de
  // recurso poder recalculá-la com a MESMA função antes de gravar.
  const acaoBruta = url.searchParams.get("acao");
  const acao =
    acaoBruta === "tirar" ? "tirar" : acaoBruta === "camera" ? "camera" : acaoBruta === "foto" ? "foto" : null;
  let previa = null;
  if (acao !== null) {
    const resultado = await montarPrevia(
      env.DB,
      retiro.id,
      {
        camera: escolhida,
        acao,
        foto: url.searchParams.get("foto"),
        data: url.searchParams.get("data") ?? "",
        hora: url.searchParams.get("hora") ?? "",
      },
      new Date(),
    );
    const nome = tituloDaCamera(escolhida);
    previa = resultado.ok
      ? resultado.semFoto
        ? {
            erro: null,
            linhas: [textoTirarSemFoto(nome, "antes")],
            assinatura: resultado.assinatura,
            ateFoto: resultado.ateFoto,
            referencia: "",
            acao,
          }
        : {
            erro: null,
            linhas: textoPrevia(
              resultado.previa,
              nome,
              "antes",
              acao === "tirar",
              resultado.nomes,
            ),
            assinatura: resultado.assinatura,
            ateFoto: resultado.ateFoto,
            // Só serve ao modo câmera, e é a hora de agora que esta prévia
            // usou: a confirmação devolve a mesma, para a conta não andar com
            // o relógio enquanto a pessoa lê.
            referencia: acao === "camera" ? resultado.referenciaCerta : "",
            acao,
          }
      : {
          erro: textoRecusaAjuste(resultado.recusa),
          linhas: [],
          assinatura: "",
          ateFoto: 0,
          referencia: "",
          acao,
        };
  }

  return { ...base, fotos, total, pag, previa };
}

function enderecoDaCamera(camera: CameraPedida): string {
  const p = new URLSearchParams({ marca: camera.marca, modelo: camera.modelo });
  if (camera.serial) p.set("serial", camera.serial);
  return `?${p.toString()}`;
}

function CamposDaCamera({ camera }: { camera: CameraPedida }) {
  return (
    <>
      <input type="hidden" name="marca" value={camera.marca} />
      <input type="hidden" name="modelo" value={camera.modelo} />
      <input type="hidden" name="serial" value={camera.serial ?? ""} />
    </>
  );
}

export default function AdminRelogio({ loaderData }: Route.ComponentProps) {
  const { retiro, cameras, linhasFora, escolhida, fotos, total, pag, previa } =
    loaderData;
  const [params] = useSearchParams();
  const fetcher = useFetcher<{
    ok?: boolean;
    cameraFora?: boolean;
    horasGravadas?: boolean;
    edicaoSumiu?: boolean;
    linhas?: string[];
    erro?: string;
  }>();
  const acao = `/admin/retiros/${retiro.slug}/relogio/acao`;
  const caminhoDaRota = `/admin/retiros/${retiro.slug}/relogio`;
  const fotoEscolhida = params.get("foto");
  // A página aberta anda junto da foto escolhida: sem ela, clicar numa foto da
  // página 2 voltaria para a 1, a foto não estaria na lista e o formulário não
  // abriria (achado do Gemini, 19/12/2026).
  const paginaNaUrl = params.get("pagina") ?? "";
  const sufixoDaPagina = paginaNaUrl === "" ? "" : `&pagina=${paginaNaUrl}`;
  const daGrade = fotos.find((f) => f.chave === fotoEscolhida) ?? null;
  // contagem e intervalo da câmera INTEIRA, não os da página aberta
  const daLista =
    escolhida === null
      ? null
      : (cameras.find(
          (c) =>
            c.marca === escolhida.marca &&
            c.modelo === escolhida.modelo &&
            c.serial === escolhida.serial,
        ) ?? null);

  // Gravado o ajuste, o endereço ainda carrega a prévia que acabou de ser
  // aplicada, e a tela recalcularia logo abaixo do "Pronto" uma prévia de
  // diferença zero, contradizendo o resultado. Limpamos o endereço: o
  // resultado fica no topo e a câmera volta ao estado normal.
  // A resposta do fetcher sobrevive à navegação, então a limpeza acontece uma
  // vez por resposta: sem a marca, abrir outra prévia logo depois de gravar
  // voltaria sozinho para o endereço limpo.
  const navigate = useNavigate();
  const jaLimpo = useRef<unknown>(null);
  const enderecoLimpo =
    escolhida === null
      ? null
      : destinoDepoisDeGravar({
          temFoto: total > 0,
          ajusteSaiuSemFoto: fetcher.data?.cameraFora === true,
          pagina: enderecoDaCamera(escolhida),
          lista: caminhoDaRota,
        });
  const gravado = gravacaoTerminada({
    ocioso: fetcher.state === "idle",
    ok: fetcher.data?.ok,
    horasGravadas: fetcher.data?.horasGravadas,
  });
  const temPrevia = params.get("acao") !== null;
  const resposta = fetcher.data;
  // Quem decide se o resultado aparece é `mostrarResultado`; aqui só se juntam
  // os fatos. A chave da navegação é o que separa o caminho da limpeza de uma
  // prévia nova: ela muda a cada navegação, inclusive quando o endereço se
  // repete, que é o caso de reabrir a mesma prévia depois de gravar.
  const { key: chaveDaNavegacao } = useLocation();
  const navegacao = useNavigation();
  const chaveDaGravacao = useRef<string | null>(null);
  // a navegação em que a confirmação saiu: só a prévia dela é limpa, e só nela o
  // resultado convive com prévia no endereço
  const chaveDoEnvio = useRef<string | null>(null);
  const dispensado = useRef<unknown>(null);
  const mesmaNavegacaoDoEnvio = chaveDoEnvio.current === chaveDaNavegacao;
  const visivel = mostrarResultado({
    temResultado: gravado,
    dispensado: dispensado.current === resposta,
    previaAberta: temPrevia,
    mesmaNavegacaoDoEnvio,
    mesmaNavegacaoDaGravacao: chaveDaGravacao.current === chaveDaNavegacao,
  });
  const passos = passosDaResposta({
    gravado,
    respostaJaVista: jaLimpo.current === resposta,
    previaAberta: temPrevia,
    temEnderecoLimpo: enderecoLimpo !== null,
    mesmaNavegacaoDoEnvio,
    navegacaoPendente: navegacao.state !== "idle",
  });
  useEffect(() => {
    if (passos.marcarVista) {
      jaLimpo.current = resposta;
      // A chave do envio é esquecida junto: senão, voltar pelo histórico àquela
      // prévia faria o resultado reaparecer ao lado dela, já recalculada contra
      // ele (achado do Gemini, 20/12/2026). O trecho entre gravar e a limpeza
      // segue coberto por `chaveDaGravacao`, logo abaixo.
      chaveDoEnvio.current = null;
    }
    if (!passos.limparEndereco || enderecoLimpo === null) return;
    chaveDaGravacao.current = chaveDaNavegacao;
    navigate(enderecoLimpo, { replace: true });
  }, [
    passos.marcarVista,
    passos.limparEndereco,
    enderecoLimpo,
    resposta,
    navigate,
    chaveDaNavegacao,
    navegacao.state,
  ]);
  // O resultado que já saiu da tela por causa de uma prévia fica dispensado, e
  // não volta quando essa prévia é cancelada. Fora de prévia, a chave da
  // gravação é esquecida: nenhuma navegação seguinte conta como a da limpeza.
  useEffect(() => {
    if (resultadoDispensado({ gravado, previaAberta: temPrevia, visivel }))
      dispensado.current = resposta;
    if (!temPrevia) chaveDaGravacao.current = null;
  }, [gravado, temPrevia, visivel, resposta]);
  // Nada foi gravado: a frase fica com a prévia de onde o pedido saiu. Ela espera a leitura que vem
  // depois da resposta, para chegar junto da prévia de agora.
  const ajustando = fetcher.state !== "idle";
  const recusou = !ajustando && !gravado && resposta?.erro !== undefined && mesmaNavegacaoDoEnvio;
  // com o resultado no alto, a prévia sai
  const naTela = visivel ? null : previa;

  return (
    <main>
      <h1>Ajustar relógio no {retiro.titulo}</h1>
      <p>
        A hora de cada foto vem do relógio da câmera que a tirou. Corrigir uma
        foto corrige todas as fotos daquela câmera nesta edição.
      </p>
      <p>
        <Link to="/admin/retiros">Voltar para os retiros</Link>
      </p>

      {/* o resultado: a prévia sai da tela com o botão */}
      <FraseDoFormulario
        resposta={resposta}
        erro={visivel ? (resposta?.erro ?? null) : null}
        avisos={visivel ? resposta?.linhas : []}
        botoesSairam
      />

      {escolhida === null ? (
        <ListaDeCameras cameras={cameras} linhasFora={linhasFora} />
      ) : (
        <section>
          <h2>{tituloDaCamera(escolhida)}</h2>
          {avisoSemSerie(escolhida) && <p>{avisoSemSerie(escolhida)}</p>}
          <p>
            <Link to="?">Ver todas as câmeras</Link>
          </p>
          <p>{linhaDaCamera(daLista ?? { fotos: 0, primeira: null, ultima: null })}</p>
          {/* A hora mostrada aqui já é a corrigida: o ajuste guardado e a
              saída para tirá-lo ficam junto dela, e não só na lista. */}
          {daLista?.ajuste && (
            <p>
              {textoDoAjusteGuardado(daLista.ajuste)}{" "}
              <Link to={`${enderecoDaCamera(escolhida)}&acao=tirar`}>
                Tirar ajuste
              </Link>
            </p>
          )}

          {naTela?.erro === null && (
            <section aria-label="O que muda">
              {naTela.linhas.map((linha) => (
                <p key={linha}>{linha}</p>
              ))}
              <fetcher.Form
                method="post"
                action={acao}
                onSubmit={() => {
                  chaveDoEnvio.current = chaveDaNavegacao;
                }}
              >
                <CamposDaCamera camera={escolhida} />
                <input
                  type="hidden"
                  name="intent"
                  value={naTela.acao === "tirar" ? "tirar" : "ajustar"}
                />
                <input type="hidden" name="acao" value={naTela.acao} />
                <input type="hidden" name="foto" value={fotoEscolhida ?? ""} />
                <input type="hidden" name="data" value={params.get("data") ?? ""} />
                <input type="hidden" name="hora" value={params.get("hora") ?? ""} />
                <input type="hidden" name="previa" value={naTela.assinatura} />
                <input type="hidden" name="ate_foto" value={naTela.ateFoto} />
                <input type="hidden" name="referencia" value={naTela.referencia} />
                {/* Nesta tela, um botão desligado parece ligado: quem mostra que o clique
                    valeu é o nome. Continua com o foco: o site ainda pode recusar. */}
                <button
                  type="submit"
                  aria-disabled={ajustando || undefined}
                  onClick={(e) => ajustando && e.preventDefault()}
                >
                  {!ajustando
                    ? naTela.acao === "tirar"
                      ? "Confirmar"
                      : "Confirmar ajuste"
                    : naTela.acao === "tirar"
                      ? "Tirando"
                      : "Ajustando"}
                </button>
              </fetcher.Form>
              <Link to={`${enderecoDaCamera(escolhida)}${sufixoDaPagina}`}>
                Cancelar
              </Link>
            </section>
          )}
          {/* uma frase só: sem prévia, vale o que a leitura de agora diz */}
          <FraseDoFormulario
            resposta={recusou ? resposta : naTela}
            erro={naTela && (naTela.erro ?? (recusou ? resposta.erro! : null))}
            acao={naTela && recusou && resposta.edicaoSumiu ? VER_OS_RETIROS : null}
            botoesSairam={recusou && naTela !== null && naTela.erro !== null}
          />

          <FormularioPelaCamera camera={escolhida} rota={caminhoDaRota} />

          <h3>Escolha a foto que você sabe quando foi tirada.</h3>
          {daGrade && (
            <FormularioPelaFoto
              camera={escolhida}
              foto={daGrade}
              pagina={paginaNaUrl}
              rota={caminhoDaRota}
            />
          )}
          <ul>
            {fotos.map((foto) => (
              <li key={foto.id} style={{ width: "9rem", display: "inline-block" }}>
                <Link
                  to={`${enderecoDaCamera(escolhida)}${sufixoDaPagina}&foto=${encodeURIComponent(foto.chave)}`}
                  aria-current={foto === daGrade ? "true" : undefined}
                >
                  <img
                    src={foto.urlExibicao}
                    alt={foto.alt}
                    width={foto.largura}
                    height={foto.altura}
                    loading="lazy"
                    style={{ width: "100%", height: "auto" }}
                  />
                  <small>
                    {foto.capturadaEm ? dataHoraBr(foto.capturadaEm) : "Sem data"}
                  </small>
                </Link>
                {foto.doArquivo && foto.doArquivo !== foto.capturadaEm && (
                  <small> No arquivo: {dataHoraBr(foto.doArquivo)}.</small>
                )}
              </li>
            ))}
          </ul>
          {pag && pag.paginas > 1 && (
            <p>
              Página {pag.pagina} de {pag.paginas}.{" "}
              {pag.pagina > 1 && (
                <Link to={`${enderecoDaCamera(escolhida)}&pagina=${pag.pagina - 1}`}>
                  Página anterior
                </Link>
              )}{" "}
              {pag.pagina < pag.paginas && (
                <Link to={`${enderecoDaCamera(escolhida)}&pagina=${pag.pagina + 1}`}>
                  Próxima página
                </Link>
              )}
            </p>
          )}
        </section>
      )}
    </main>
  );
}

function ListaDeCameras({
  cameras,
  linhasFora,
}: {
  cameras: Camera[];
  linhasFora: string[];
}) {
  return (
    <>
      {cameras.length === 0 ? (
        <p>Nenhuma foto desta edição tem marca e modelo de câmera no arquivo.</p>
      ) : (
        <ul>
          {cameras.map((camera) => (
            <li key={camera.chave}>
              <h2>{tituloDaCamera(camera)}</h2>
              {avisoSemSerie(camera) && <p>{avisoSemSerie(camera)}</p>}
              <p>{linhaDaCamera(camera)}</p>
              {camera.ajuste && <p>{textoDoAjusteGuardado(camera.ajuste)}</p>}
              <p>
                <Link to={enderecoDaCamera(camera)}>
                  {camera.ajuste ? "Refazer ajuste" : "Ajustar relógio"}
                </Link>
                {camera.ajuste && (
                  <>
                    {" "}
                    <Link to={`${enderecoDaCamera(camera)}&acao=tirar`}>
                      Tirar ajuste
                    </Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      {linhasFora.length > 0 && (
        <section aria-label="O que fica de fora">
          {linhasFora.map((linha) => (
            <p key={linha}>{linha}</p>
          ))}
        </section>
      )}
    </>
  );
}

// A prévia sai do loader, então os formulários são GET: o endereço com a hora
// digitada é o que mostra o que muda.
function FormularioPelaFoto({
  camera,
  foto,
  pagina,
  rota,
}: {
  camera: CameraPedida;
  // o caminho da rota, sem query, pelo mesmo motivo do outro formulário
  rota: string;
  foto: { chave: string; capturadaEm: string | null };
  pagina: string;
}) {
  return (
    <Form method="get" action={rota}>
      <CamposDaCamera camera={camera} />
      <input type="hidden" name="foto" value={foto.chave} />
      <input type="hidden" name="acao" value="foto" />
      {pagina !== "" && <input type="hidden" name="pagina" value={pagina} />}
      <fieldset>
        <legend>Hora certa desta foto</legend>
        <p>{foto.capturadaEm && `A foto marca ${dataHoraBr(foto.capturadaEm)}.`}</p>
        <p>
          <label htmlFor="data-foto">Data</label>{" "}
          <input id="data-foto" type="date" name="data" required />
        </p>
        <p>
          <label htmlFor="hora-foto">Hora</label>{" "}
          <input id="hora-foto" type="time" name="hora" required />
        </p>
        <button type="submit">Ver o que muda</button>
      </fieldset>
    </Form>
  );
}

function FormularioPelaCamera({
  camera,
  rota,
}: {
  camera: CameraPedida;
  // o caminho da rota, sem query: com o action implícito, o React Router o monta
  // a partir da URL de agora e o atributo diverge entre servidor e cliente
  rota: string;
}) {
  return (
    <Form method="get" action={rota}>
      <CamposDaCamera camera={camera} />
      <input type="hidden" name="acao" value="camera" />
      <fieldset>
        <legend>Hora que a câmera mostra agora</legend>
        <p>
          Vale só se ninguém acertou o relógio da câmera depois do retiro: a
          diferença sai do que ela mostra agora contra a hora de agora.
        </p>
        <p>
          <label htmlFor="data-camera">Data</label>{" "}
          <input id="data-camera" type="date" name="data" required />
        </p>
        <p>
          <label htmlFor="hora-camera">Hora</label>{" "}
          <input id="hora-camera" type="time" name="hora" required />
        </p>
        <button type="submit">Ver o que muda</button>
      </fieldset>
    </Form>
  );
}
