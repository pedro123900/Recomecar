import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  AZUL,
  PALETA,
  contornoDoCoracao,
  contraste,
  opcoesDeCor,
} from "./coracoes";

// A tabela da decisão, uma família por linha.
const FAMILIAS = [
  "Branco #FFFFFF, Cinza #A3A9B0, Grafite #7B8088, Preto #000000, Marrom #B07A4F, Bege #E3CFA8",
  "Rosa-claro #F7C8D2, Rosa #F06BAA, Lilás #E6A3D6, Magenta #C64998, Vinho #7F2639, Vermelho #E53935",
  "Terracota #CC581A, Laranja #F57C1F, Coral #FF7F6E, Pêssego #F9B48A, Amarelo #F2C21F, Mostarda #B8892A",
  "Verde-oliva #8F9A3C, Verde-limão #B5D334, Pistache #D5EE9C, Verde #43A047, Verde-menta #8FD9B6, Turquesa #2BB3A8",
  "Ciano #119CB9, Azul-claro #7CC7F2, Azul #3D8BEA, Violeta #8E8CF0, Lavanda #BFB0EA, Roxo #A066D3",
];

const cor = (nome: string) => PALETA.find((c) => c.nome === nome)!.valor;
const canais = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("paleta dos corações", () => {
  test("são 30 nomes e 30 cores, sem repetição, todas #rrggbb, na ordem das famílias", () => {
    expect(PALETA).toHaveLength(30);
    expect(new Set(PALETA.map((c) => c.nome)).size).toBe(30);
    expect(new Set(PALETA.map((c) => c.valor)).size).toBe(30);
    expect(PALETA.every((c) => /^#[0-9a-f]{6}$/.test(c.valor))).toBe(true);
    const linhas = [0, 1, 2, 3, 4].map((i) =>
      PALETA.slice(i * 6, i * 6 + 6)
        .map((c) => `${c.nome} ${c.valor.toUpperCase()}`)
        .join(", "),
    );
    expect(linhas).toEqual(FAMILIAS);
  });
});

describe("contorno do coração", () => {
  test("dado o --azul do app.css, então é o mesmo azul da conta do contraste", () => {
    const css = readFileSync(join(process.cwd(), "app/app.css"), "utf8");
    expect(css.match(/--azul:\s*(#[0-9a-f]{6})/i)?.[1].toLowerCase()).toBe(AZUL);
  });

  test("dada a paleta sobre o azul, então só Preto e Vinho recebem contorno, e ele é branco", () => {
    const com = PALETA.filter((c) => contornoDoCoracao(c.valor, "azul") !== null);
    expect(com.map((c) => c.nome)).toEqual(["Preto", "Vinho"]);
    expect(com.map((c) => contornoDoCoracao(c.valor, "azul"))).toEqual(["#ffffff", "#ffffff"]);
  });

  test("dadas as cores antigas do seletor sobre o azul, então a regra dos 3:1 vale também para elas", () => {
    const antigas = ["#e02f2f", "#1e6fd9", "#8e44ad", "#e91e8c", "#8d6e63"];
    expect(antigas.filter((c) => contornoDoCoracao(c, "azul") !== null)).toEqual([
      "#1e6fd9",
      "#8e44ad",
    ]);
  });

  test("dada a paleta sobre o branco, então só Preto e Vinho ficam sem contorno, e todo contorno chega a 4,5:1 com o mínimo de preto", () => {
    const contornos = PALETA.map((c) => ({
      nome: c.nome,
      tom: contornoDoCoracao(c.valor, "branco"),
    }));
    expect(contornos.filter((c) => c.tom === null).map((c) => c.nome)).toEqual([
      "Preto",
      "Vinho",
    ]);
    for (const { nome, tom } of contornos) {
      if (tom === null) continue;
      const razao = contraste(tom, "#ffffff");
      expect(razao, nome).toBeGreaterThanOrEqual(4.5);
      // um pouco menos de preto já não chegaria
      expect(razao, nome).toBeLessThan(4.6);
    }
  });

  test("dadas Amarelo, Rosa-claro, Turquesa e Azul, então o tom fica a no máximo 2 por canal dos valores da decisão", () => {
    const decididos = {
      Amarelo: "#90720E",
      "Rosa-claro": "#8A6F75",
      Turquesa: "#1D847C",
      Azul: "#3377CA",
    };
    for (const [nome, decidido] of Object.entries(decididos)) {
      const tom = contornoDoCoracao(cor(nome), "branco");
      expect(tom, nome).not.toBeNull();
      const distancia = canais(tom!).map((c, i) => Math.abs(c - canais(decidido)[i]));
      expect(Math.max(...distancia), nome).toBeLessThanOrEqual(2);
    }
  });

  test("dada a mesma cor em maiúscula e em minúscula, então o contorno é o mesmo", () => {
    for (const { valor } of PALETA) {
      expect(contornoDoCoracao(valor.toUpperCase(), "branco")).toBe(
        contornoDoCoracao(valor, "branco"),
      );
      expect(contornoDoCoracao(valor.toUpperCase(), "azul")).toBe(
        contornoDoCoracao(valor, "azul"),
      );
    }
  });
});

describe("opcoesDeCor: o que o seletor do admin mostra", () => {
  const marcadas = (atual: string | null) => opcoesDeCor(atual).filter((o) => o.marcada);

  test("dado um álbum com cor da paleta, então as 30 vêm na ordem, a dele marcada, também quando está gravada em maiúscula", () => {
    for (const atual of ["#7f2639", "#7F2639"]) {
      expect(marcadas(atual)).toEqual([{ nome: "Vinho", valor: "#7f2639", marcada: true }]);
      const nomes = opcoesDeCor(atual).map((o) => o.nome);
      expect(nomes.slice(0, 30)).toEqual(PALETA.map((c) => c.nome));
      expect(nomes).not.toContain("Cor atual");
    }
  });

  test("dado um álbum com cor fora da paleta, quando o formulário abre, então ela está marcada como Cor atual, com o valor que o álbum já tem", () => {
    expect(marcadas("#1e6fd9")).toEqual([
      { nome: "Cor atual", valor: "#1e6fd9", marcada: true },
    ]);
  });

  test("dado um álbum sem cor, então Sem cor vem marcada; ela é sempre a última opção, e envia vazio", () => {
    expect(marcadas(null)).toEqual([{ nome: "Sem cor", valor: "", marcada: true }]);
    for (const atual of [null, "#7f2639", "#1e6fd9"]) {
      expect(opcoesDeCor(atual).at(-1)).toMatchObject({ nome: "Sem cor", valor: "" });
      expect(marcadas(atual)).toHaveLength(1);
    }
  });
});
