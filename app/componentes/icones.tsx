// Ícones da Phosphor (@phosphor-icons/core 2.1.1, licença MIT,
// https://phosphoricons.com), com o desenho colado aqui para não puxar a
// biblioteca por poucos ícones. Os nomes são os de lá. Peso bold nos ícones de
// ação e fill no Play; o coração do álbum tem componente próprio (coracao.tsx).
// Decorativos: quem usa um ícone sozinho dá o nome acessível no controle.
function icone(desenho: string) {
  return function Icone({ tamanho }: { tamanho: number }) {
    return (
      <svg
        viewBox="0 0 256 256"
        width={tamanho}
        height={tamanho}
        fill="currentColor"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d={desenho} />
      </svg>
    );
  };
}

export const IconeX = icone(
  "M208.49,191.51a12,12,0,0,1-17,17L128,145,64.49,208.49a12,12,0,0,1-17-17L111,128,47.51,64.49a12,12,0,0,1,17-17L128,111l63.51-63.52a12,12,0,0,1,17,17L145,128Z",
);

export const IconeCaretLeft = icone(
  "M168.49,199.51a12,12,0,0,1-17,17l-80-80a12,12,0,0,1,0-17l80-80a12,12,0,0,1,17,17L97,128Z",
);

export const IconeCaretRight = icone(
  "M184.49,136.49l-80,80a12,12,0,0,1-17-17L159,128,87.51,56.49a12,12,0,1,1,17-17l80,80A12,12,0,0,1,184.49,136.49Z",
);

export const IconeCaretDown = icone(
  "M216.49,104.49l-80,80a12,12,0,0,1-17,0l-80-80a12,12,0,0,1,17-17L128,159l71.51-71.52a12,12,0,0,1,17,17Z",
);

export const IconeArrowLeft = icone(
  "M228,128a12,12,0,0,1-12,12H69l51.52,51.51a12,12,0,0,1-17,17l-72-72a12,12,0,0,1,0-17l72-72a12,12,0,0,1,17,17L69,116H216A12,12,0,0,1,228,128Z",
);

export const IconeArrowRight = icone(
  "M224.49,136.49l-72,72a12,12,0,0,1-17-17L187,140H40a12,12,0,0,1,0-24H187L135.51,64.48a12,12,0,0,1,17-17l72,72A12,12,0,0,1,224.49,136.49Z",
);

export const IconeDownloadSimple = icone(
  "M228,144v64a12,12,0,0,1-12,12H40a12,12,0,0,1-12-12V144a12,12,0,0,1,24,0v52H204V144a12,12,0,0,1,24,0Zm-108.49,8.49a12,12,0,0,0,17,0l40-40a12,12,0,0,0-17-17L140,115V32a12,12,0,0,0-24,0v83L96.49,95.51a12,12,0,0,0-17,17Z",
);

export const IconePlay = icone(
  "M240,128a15.74,15.74,0,0,1-7.6,13.51L88.32,229.65a16,16,0,0,1-16.2.3A15.86,15.86,0,0,1,64,216.13V39.87a15.86,15.86,0,0,1,8.12-13.82,16,16,0,0,1,16.2.3L232.4,114.49A15.74,15.74,0,0,1,240,128Z",
);
