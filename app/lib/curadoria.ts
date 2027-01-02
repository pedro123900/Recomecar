// As regras da curadoria de um álbum, sem banco e sem React.

import { listarNomes } from "./corrente";
import { mudou } from "./outra-pessoa";

// A tela manda de cada foto o número e a chave do arquivo que ela mostrou: o banco dá à foto nova o
// número da última apagada, e a chave nunca se repete. Este é o valor de cada caixa de marcar.
export const fotoMarcada = ({ id, chave }: { id: number; chave: string }): string =>
  JSON.stringify([id, chave]);

export function lerFotosMarcadas(brutas: unknown[]): [id: number, chave: string][] {
  return brutas.flatMap((bruta) => {
    try {
      const lida: unknown = JSON.parse(String(bruta));
      if (!Array.isArray(lida)) return [];
      const [id, chave] = lida;
      return Number.isInteger(id) && id > 0 && typeof chave === "string" ? [[id, chave]] : [];
    } catch {
      return [];
    }
  });
}

interface Album {
  nome: string;
  exclusivo: number;
}

export const albumExcluido = (nome: string): string =>
  `Nada mudou. Outra pessoa excluiu o álbum ${nome}.`;

// Pôr foto pela página aberta desde antes: o que ela mostrava do álbum, e o que ele é agora. O nome
// que mudou pode ser de outro álbum, que ficou com o número do excluído. Mover e tirar não perguntam.
export function recusaDeAdicionar(mostrava: Album, agora: Album): string | null {
  const fez = [
    ...(agora.nome === mostrava.nome ? [] : [mudou("o nome", agora.nome)]),
    ...(agora.exclusivo === mostrava.exclusivo
      ? []
      : agora.exclusivo === 1
        ? ["marcou o álbum como exclusivo: a foto que entra nele só aparece dentro dele"]
        : ["desmarcou o exclusivo: a foto que entra nele continua junto das outras do retiro"]),
  ];
  if (fez.length === 0) return null;
  return `Nada mudou. Outra pessoa ${listarNomes(fez)}. Para pôr mesmo assim, adicione de novo.`;
}
