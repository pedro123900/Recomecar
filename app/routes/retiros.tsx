import type { ComFundo } from "~/lib/fundos";

export function meta() {
  return [{ title: "Retiros | Grupo Recomeçar" }];
}

// app/lib/fundos.ts
export const handle: ComFundo = { fundo: "azul" };

export default function Retiros() {
  return (
    <main>
      <h1>Retiros</h1>
      <p>Em construção.</p>
    </main>
  );
}
