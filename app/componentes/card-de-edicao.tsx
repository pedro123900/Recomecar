import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { Card } from "~/lib/card-de-edicao";
import { useChegada } from "./chegada";

// O card inteiro é o link. O que leva ao Google Drive abre em outra aba, e só o leitor de tela
// é avisado (DESIGN.md, "Card de edição").
export function CardDeEdicao({ card }: { card: Card }) {
  const { chegada, eventos } = useChegada();
  // o nome nasce na cor que se lê sem a arte, e fica branco no instante em que ela aparece
  const azul = card.letraSemArte === "azul" && chegada !== "pronta";
  return (
    <Link
      to={card.url}
      {...(card.noDrive && { target: "_blank", rel: "noreferrer" })}
      data-chegada={chegada ?? undefined}
      data-letra={azul ? "azul" : undefined}
      className={card.cor ? "card" : "card card-sem-cor"}
      style={{ "--cor": card.cor, "--altura": `${card.alturaDoNome}%` } as CSSProperties}
    >
      {card.urlDaArte && <img {...eventos} src={card.urlDaArte} alt="" />}
      <span className="card-nome">
        {card.nome}
        {card.noDrive && (
          <span className="sr-only">, no Google Drive, abre em outra aba</span>
        )}
      </span>
    </Link>
  );
}
