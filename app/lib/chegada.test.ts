import { describe, expect, test } from "vitest";
import { acompanharChegada, type Chegada, type Imagem } from "./chegada";

// Uma imagem de mentira. O navegador termina de prepará-la para o desenho quando
// o teste manda: certo() ou errado().
function imagem({ complete, naturalWidth }: { complete: boolean; naturalWidth: number }) {
  let certo = () => {};
  let errado = () => {};
  const preparo = new Promise<void>((resolve, reject) => {
    certo = resolve;
    errado = () => reject(new Error("não deu para preparar"));
  });
  return { img: { complete, naturalWidth, decode: () => preparo }, certo, errado };
}

// Faz o papel do React: põe a imagem na página e passa adiante os eventos dela.
// "vistas" é o que a página mandou mostrar, na ordem.
function acompanhar() {
  const vistas: Chegada[] = [];
  const lugar: { current: Imagem | null } = { current: null };
  const { assumiu, eventos } = acompanharChegada(lugar, (chegada) => vistas.push(chegada));
  return {
    vistas,
    assumiu(img: Imagem | null) {
      eventos.ref.current = img;
      assumiu();
    },
    carregou: (img: Imagem) => eventos.onLoad({ currentTarget: img }),
    falhou: () => eventos.onError(),
  };
}

const umInstante = () => new Promise((resolve) => setTimeout(resolve));

const AINDA_NAO_CHEGOU = { complete: false, naturalWidth: 0 };
const JA_APARECENDO = { complete: false, naturalWidth: 600 };
const CHEGOU = { complete: true, naturalWidth: 600 };
const FALHOU = { complete: true, naturalWidth: 0 };

describe("o que a página encontra ao assumir a imagem", () => {
  test("dada a imagem que ainda não chegou, então ela fica esperando", () => {
    const { vistas, assumiu } = acompanhar();
    assumiu(imagem(AINDA_NAO_CHEGOU).img);
    expect(vistas).toEqual(["esperando"]);
  });

  test("dada a imagem que já começou a aparecer, então nada muda, senão ela piscaria", async () => {
    const { vistas, assumiu } = acompanhar();
    const { img, certo } = imagem(JA_APARECENDO);
    assumiu(img);
    certo();
    await umInstante();
    expect(vistas).toEqual([]);
  });

  test("dada a imagem que falhou antes, então o quadro mostra que falhou", () => {
    const { vistas, assumiu } = acompanhar();
    assumiu(imagem(FALHOU).img);
    expect(vistas).toEqual(["falhou"]);
  });

  test("dada a imagem que chegou antes, então ela só fica pronta quando já pode ser desenhada", async () => {
    const { vistas, assumiu } = acompanhar();
    const { img, certo } = imagem(CHEGOU);
    assumiu(img);
    await umInstante();
    expect(vistas).toEqual([]);
    certo();
    await umInstante();
    expect(vistas).toEqual(["pronta"]);
  });

  test("dada a imagem que chegou antes e que o navegador não conseguiu preparar, então ela fica pronta do mesmo jeito", async () => {
    const { vistas, assumiu } = acompanhar();
    const { img, errado } = imagem(CHEGOU);
    assumiu(img);
    errado();
    await umInstante();
    expect(vistas).toEqual(["pronta"]);
  });
});

describe("a imagem que não existe", () => {
  test("dada a foto aberta de um vídeo, que não tem a foto grande, então nada muda", () => {
    const { vistas, assumiu } = acompanhar();
    assumiu(null);
    expect(vistas).toEqual([]);
  });
});

describe("o que acontece com a imagem depois", () => {
  test("dada a imagem que esperava, quando ela baixa, então continua esperando até poder ser desenhada", async () => {
    const { vistas, assumiu, carregou } = acompanhar();
    assumiu(imagem(AINDA_NAO_CHEGOU).img);
    const { img, certo } = imagem(CHEGOU);
    carregou(img);
    await umInstante();
    expect(vistas).toEqual(["esperando"]);
    certo();
    await umInstante();
    expect(vistas).toEqual(["esperando", "pronta"]);
  });

  test("dada a imagem que baixou e que o navegador não conseguiu preparar, então ela fica pronta do mesmo jeito", async () => {
    const { vistas, carregou } = acompanhar();
    const { img, errado } = imagem(CHEGOU);
    carregou(img);
    errado();
    await umInstante();
    expect(vistas).toEqual(["pronta"]);
  });

  test("dada a imagem que esperava, quando ela não baixa, então o quadro mostra que falhou", () => {
    const { vistas, assumiu, falhou } = acompanhar();
    assumiu(imagem(AINDA_NAO_CHEGOU).img);
    falhou();
    expect(vistas).toEqual(["esperando", "falhou"]);
  });
});
