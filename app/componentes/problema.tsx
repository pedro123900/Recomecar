import { useState } from "react";
import { levarOFoco } from "~/lib/foco";
import { juntar, listaDoProblema } from "~/lib/na-tela";
import { IconeWarningCircle } from "./icones";
import { LinkEmOutraAba } from "./link-em-outra-aba";

export function levarAoTituloDaPagina() {
  const titulo = document.querySelector("h1");
  if (!titulo) return;
  titulo.tabIndex = -1;
  levarOFoco(titulo, { preventScroll: true });
}

// Um problema e os arquivos dele, na coluna do lote e na faixa da edição. Até 3, a
// lista fica à vista; de 4 em diante, "Ver quais" abre ali mesmo.
export function Problema({
  titulo,
  arquivos = [],
  acao = null,
}: {
  titulo: string;
  arquivos?: string[];
  // o que a pessoa faz agora: entrar de novo, quando o login venceu, ou ver a lista
  acao?: { para: string; rotulo: string } | null;
}) {
  const [abertaPelaPessoa, setAberta] = useState(false);
  const { aberta, botao } = listaDoProblema(arquivos.length, abertaPelaPessoa);
  return (
    <div className="problema">
      <IconeWarningCircle tamanho={20} />
      <div>
        <p>
          {juntar(titulo)}
          {acao !== null && (
            <>
              {" "}
              <LinkEmOutraAba
                {...acao}
                className="leve"
                aoSairComOFoco={levarAoTituloDaPagina}
              />
            </>
          )}
          {botao && (
            <>
              {" "}
              <button
                type="button"
                aria-expanded={aberta}
                onClick={() => setAberta(!aberta)}
                className="leve"
              >
                {botao}
              </button>
            </>
          )}
        </p>
        {aberta && (
          <ul
            className={botao ? "rola" : undefined}
            // rola por dentro: precisa do foco para ser lida com o teclado
            tabIndex={botao ? 0 : undefined}
            aria-label={botao ? titulo : undefined}
          >
            {arquivos.map((arquivo, i) => (
              // o mesmo nome pode vir duas vezes
              <li key={`${i}:${arquivo}`}>{arquivo}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
