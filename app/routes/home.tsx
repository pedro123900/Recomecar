import type { ComFundo } from "~/lib/fundos";

export function meta() {
  return [{ title: "Grupo Recomeçar" }];
}

// app/lib/fundos.ts
export const handle: ComFundo = { fundo: "azul" };

export default function Home() {
  return (
    <main>
      <h1>Grupo Recomeçar</h1>
      <p>Em construção.</p>
    </main>
  );
}
