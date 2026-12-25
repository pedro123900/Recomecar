import { contornoDoCoracao, type FundoDoCoracao } from "~/lib/coracoes";

// O ícone Heart da Phosphor em dois pesos (licença em icones.tsx): cheio, e o
// vazado, que é só o contorno, por dentro da mesma silhueta.
const CHEIO =
  "M240,102c0,70-103.79,126.66-108.21,129a8,8,0,0,1-7.58,0C119.79,228.66,16,172,16,102A62.07,62.07,0,0,1,78,40c20.65,0,38.73,8.88,50,23.89C139.27,48.88,157.35,40,178,40A62.07,62.07,0,0,1,240,102Z";
const VAZADO =
  "M178,40c-20.65,0-38.73,8.88-50,23.89C116.73,48.88,98.65,40,78,40a62.07,62.07,0,0,0-62,62c0,70,103.79,126.66,108.21,129a8,8,0,0,0,7.58,0C136.21,228.66,240,172,240,102A62.07,62.07,0,0,0,178,40ZM128,214.8C109.74,204.16,32,155.69,32,102A46.06,46.06,0,0,1,78,56c19.45,0,35.78,10.36,42.6,27a8,8,0,0,0,14.8,0c6.82-16.67,23.15-27,42.6-27a46.06,46.06,0,0,1,46,46C224,155.61,146.24,204.15,128,214.8Z";

// Coração dos álbuns. A cor vem do DADO cor do álbum (exceção decidida à
// disciplina de tokens, como a cor do card de edição), e o contorno, que a mantém
// à vista no fundo, sai de contornoDoCoracao: a regra do branco vale nas páginas
// claras, que são todas as que têm coração, e a do azul, só dentro de uma peça azul.
// Sem cor, só o vazado, na cor do texto. Emoji na interface é proibido: este
// componente é o substituto do coração que a Holly digitava no Drive.
export function Coracao({
  cor,
  fundo = "branco",
  tamanho = "1em",
}: {
  cor: string | null;
  fundo?: FundoDoCoracao;
  tamanho?: number | string;
}) {
  const contorno = cor ? contornoDoCoracao(cor, fundo) : "currentColor";
  return (
    <svg
      viewBox="0 0 256 256"
      width={tamanho}
      height={tamanho}
      aria-hidden="true"
      className="inline shrink-0 align-[-0.125em]"
    >
      {cor && <path d={CHEIO} fill={cor} />}
      {contorno && <path d={VAZADO} fill={contorno} />}
    </svg>
  );
}
