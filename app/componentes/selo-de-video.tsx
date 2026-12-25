import { formatarDuracaoDeVideo } from "~/lib/formato";
import { IconePlay } from "./icones";

// A marca de vídeo no canto da miniatura: o play e a duração, num selo azul. É
// a exceção à regra do scrim (DESIGN.md): com degradê, o número perdia contraste
// sobre foto clara. Vídeo sem duração gravada mostra só o play.
export function SeloDeVideo({ duracao }: { duracao: number | null }) {
  const tempo = formatarDuracaoDeVideo(duracao ?? 0);
  return (
    <span className={tempo ? "selo" : "selo selo-so-play"}>
      <IconePlay tamanho={11} />
      {tempo}
    </span>
  );
}
