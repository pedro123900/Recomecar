import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useMatches,
  useRouteError,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import fonte from "./fontes/baloo-2-latin-variavel.woff2?url";
import { COR_DO_FUNDO, fundoDaPagina } from "./lib/fundos";

// O mesmo endereço que o @font-face do app.css usa: a fonte é pedida junto com a
// página, e não só depois de o CSS chegar.
export const links: Route.LinksFunction = () => [
  { rel: "preload", href: fonte, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  // o fundo da página, a cor de tudo o que está sobre ele (app.css) e a da faixa do
  // navegador, que no Android vem da tag. O meta das rotas não serve: o da filha
  // substitui o da mãe
  const fundo = fundoDaPagina(useMatches(), Boolean(useRouteError()));
  return (
    <html lang="pt-BR" data-fundo={fundo}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={COR_DO_FUNDO[fundo]} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <nav>
        <ul>
          <li>
            <Link to="/">Início</Link>
          </li>
          <li>
            <Link to="/retiros">Retiros</Link>
          </li>
          <li>
            <Link to="/biblioteca">Biblioteca</Link>
          </li>
          <li>
            <Link to="/musica">Música</Link>
          </li>
        </ul>
      </nav>
      <Outlet />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Ops!";
  let details = "Ocorreu um erro inesperado.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Erro";
    details =
      error.status === 404
        ? "A página solicitada não foi encontrada."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
