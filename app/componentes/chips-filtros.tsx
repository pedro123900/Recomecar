import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  rolagemAteOChip,
  type ChipDeFiltro,
  type LinhaDeChips,
} from "~/lib/filtros-da-grade";
import { Coracao } from "./coracao";
import { IconeCaretDown, IconeX } from "./icones";

// O respiro da linha até a borda da tela no celular (app.css, "filtros").
const FOLGA = 16;

// Os filtros da grade, já arranjados por arranjarFiltros. Os chips são links GET
// que reescrevem a query: SSR, URL compartilhável, e o chip ligado é o link que
// tira o filtro. Trocam a URL no lugar, sem passo novo no histórico: na grade, o
// voltar leva à tela de onde a pessoa veio, não ao filtro anterior.
// O único estado daqui é qual dos grupos (Álbuns, Preparação, Música) está
// aberto. Ele começa no grupo do filtro ligado, já no HTML do servidor, e daí em
// diante é da pessoa: tirar o filtro não fecha o grupo.
export function ChipsFiltros({
  linhas,
  grupos,
  abertoDeInicio,
}: {
  linhas: LinhaDeChips[];
  grupos: LinhaDeChips[];
  abertoDeInicio: string | null;
}) {
  const [aberto, setAberto] = useState(abertoDeInicio);
  return (
    <nav aria-label="Filtros" className="filtros">
      {linhas.map((linha) => (
        <Linha key={linha.id} {...linha} />
      ))}
      {grupos.length > 0 && (
        <div className="filtros-grupos">
          {grupos.map((grupo) => (
            <button
              key={grupo.id}
              type="button"
              aria-expanded={aberto === grupo.id}
              aria-controls={grupo.id}
              onClick={() => setAberto(aberto === grupo.id ? null : grupo.id)}
            >
              <span>{grupo.nome}</span>
              <IconeCaretDown tamanho={13} />
            </button>
          ))}
        </div>
      )}
      {grupos.map((grupo) => (
        <Linha key={grupo.id} {...grupo} fechada={aberto !== grupo.id} />
      ))}
    </nav>
  );
}

function Linha({
  id,
  nome,
  chips,
  fechada = false,
}: LinhaDeChips & { fechada?: boolean }) {
  const linha = useRef<HTMLDivElement>(null);
  const ligado = chips.find((c) => c.ligado)?.id;

  // no celular a linha rola de lado: o chip ligado entra na vista sozinho
  useEffect(() => {
    const caixa = linha.current;
    const chip = caixa?.querySelector<HTMLElement>("[aria-current]");
    if (!caixa || !chip) return;
    caixa.scrollLeft = rolagemAteOChip(
      { inicio: chip.offsetLeft, fim: chip.offsetLeft + chip.offsetWidth },
      { rolagem: caixa.scrollLeft, largura: caixa.clientWidth },
      FOLGA,
    );
  }, [ligado, fechada]);

  return (
    <div ref={linha} id={id} hidden={fechada} className="filtros-linha">
      <ul aria-label={nome}>
        {chips.map((chip) => (
          <li key={chip.id}>
            <Chip chip={chip} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chip({ chip }: { chip: ChipDeFiltro }) {
  return (
    <Link
      to={chip.url}
      replace
      aria-current={chip.ligado ? "true" : undefined}
      className={chip.ligado ? "chip chip-ligado" : "chip"}
    >
      {chip.coracao && (
        <Coracao
          cor={chip.coracao.cor}
          fundo={chip.ligado ? "branco" : "azul"}
          tamanho={15}
        />
      )}
      {chip.rotulo}
      {chip.ligado && (
        <>
          <IconeX tamanho={13} />
          <span className="sr-only">, tirar filtro</span>
        </>
      )}
    </Link>
  );
}
