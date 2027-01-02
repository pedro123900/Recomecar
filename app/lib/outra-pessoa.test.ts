import { describe, expect, test } from "vitest";
import type { CampoDoMomento, RetratoMomento } from "./corrente";
import {
  asDuasMexeram,
  edicaoSumiu,
  ficouODaOutra,
  mudou,
  mudouAPergunta,
  outraExcluiu,
  recusaDoCampoMudado,
} from "./outra-pessoa";

describe("o que a pessoa lê quando outra mexeu na mesma coisa", () => {
  test("dadas as duas no mesmo campo, então diz o que a outra pôs e como ficar com o seu", () => {
    expect(asDuasMexeram([mudou("a ordem", "2")], true)).toBe(
      "Nada foi salvo. Outra pessoa mudou a ordem para 2. Para trocar pelo que está no campo, salve de novo.",
    );
    expect(asDuasMexeram([mudou("o título", "97 de teste"), "tirou a edição do ar"], true)).toBe(
      "Nada foi salvo. Outra pessoa mudou o título para 97 de teste e tirou a edição do ar. Para trocar pelo que está nos campos, salve de novo.",
    );
  });

  test("dado só o nome mudado pela outra, então não fala do que a pessoa pôs", () => {
    expect(asDuasMexeram([mudou("o nome", "Papagaio")], false)).toBe(
      "Nada foi salvo. Outra pessoa mudou o nome para Papagaio. Confira e salve de novo.",
    );
  });

  test("dado o outro campo, então diz que salvou, e o que ficou como a outra deixou", () => {
    expect(ficouODaOutra([mudou("a data", "11/02/2099")])).toBe(
      "Salvo. Outra pessoa mudou a data para 11/02/2099, e a mudança dela ficou.",
    );
    expect(ficouODaOutra([mudou("o pré-retiro", ""), mudou("a ordem", "2")])).toBe(
      "Salvo. Outra pessoa tirou o pré-retiro e mudou a ordem para 2, e as mudanças dela ficaram.",
    );
  });

  test("dado o que a outra excluiu, então diz o nome do que não existe mais", () => {
    expect(outraExcluiu("o álbum Pipa azul")).toBe(
      "Nada foi salvo. Outra pessoa excluiu o álbum Pipa azul.",
    );
  });

  test("dada a pergunta que já não diz a verdade, então nada sai, e ela volta", () => {
    expect(mudouAPergunta("este álbum")).toBe(
      "Nada foi excluído. Outra pessoa mudou este álbum. A janela mostra como ele está agora.",
    );
    expect(mudouAPergunta("esta edição")).toMatch(/A janela mostra como ela está agora\.$/);
  });
});

test("dada a edição que sumiu do endereço, então cada tela começa com a frase dela", () => {
  expect(edicaoSumiu("Nada foi ajustado.")).toBe(
    "Nada foi ajustado. Outra pessoa excluiu esta edição ou trocou o endereço dela.",
  );
});

describe("recusaDoCampoMudado: a tela do cronograma aberta desde antes", () => {
  // o momento como está no banco, e a tela mostrava outra coisa
  const agora: RetratoMomento = {
    id: 1, nome: "Origami", musica: "Canção nova", inicio: "2099-01-04 11:15:00",
    fim: "2099-01-04 11:35:00", ao_mesmo_tempo: 0, recebe_fotos: 1,
  };
  const leu = (
    pos: Partial<Record<CampoDoMomento, string>>,
    mostrava: Partial<Record<CampoDoMomento, string>>,
    momento = agora,
  ) => recusaDoCampoMudado(pos, mostrava, momento)?.replace("Nada foi salvo. ", "");

  test("a hora que andou: o horário inteiro de agora, e a que a pessoa pôs", () => {
    expect(recusaDoCampoMudado({ hora_fim: "11:30" }, { hora_fim: "11:25" }, agora)).toBe(
      "Nada foi salvo. Origami agora vai das 11:15 às 11:35. Para terminar às 11:30, salve de novo.",
    );
    expect(leu({ hora_inicio: "11:10" }, { hora_inicio: "11:05" })).toBe(
      "Origami agora vai das 11:15 às 11:35. Para começar às 11:10, salve de novo.",
    );
    expect(
      leu(
        { hora_inicio: "11:10", hora_fim: "11:30" },
        { hora_inicio: "11:05", hora_fim: "11:25" },
      ),
    ).toBe("Origami agora vai das 11:15 às 11:35. Para ficar das 11:10 às 11:30, salve de novo.");
  });

  test("o nome, a música e quem recebe as fotos", () => {
    expect(leu({ nome: "Dobradura" }, { nome: "Origami de papel" })).toBe(
      "Outra pessoa mudou o nome para Origami. Para trocar pelo que está no campo, salve de novo.",
    );
    expect(leu({ musica: "Outra" }, { musica: "" })).toMatch(
      /^Outra pessoa mudou a música para Canção nova\./,
    );
    expect(leu({ musica: "Outra" }, { musica: "Uma" }, { ...agora, musica: null })).toMatch(
      /^Outra pessoa tirou a música\./,
    );
  });

  test("a hora junto de outro campo: as duas coisas, e um fim só", () => {
    expect(
      leu({ nome: "Dobradura", hora_fim: "11:30" }, { nome: "Origami de papel", hora_fim: "11:25" }),
    ).toBe(
      "Origami de papel agora vai das 11:15 às 11:35. Outra pessoa mudou o nome para Origami. Para trocar pelo que está nos campos, salve de novo.",
    );
  });

  test("não pergunta quando só outro campo mudou, quando ninguém mexeu neste, nem quando as duas puseram o mesmo", () => {
    expect(leu({ nome: "Dobradura" }, { nome: "Origami" })).toBeUndefined();
    expect(leu({ hora_fim: "11:30" }, { hora_fim: "11:35" })).toBeUndefined();
    expect(leu({ hora_fim: "11:35" }, { hora_fim: "11:25" })).toBeUndefined();
    expect(leu({}, {})).toBeUndefined();
  });

  test("dada a hora apagada, então a frase não fica sem ela", () => {
    expect(leu({ hora_fim: "" }, { hora_fim: "11:25" })).toMatch(
      /Para trocar pelo que está no campo, salve de novo\.$/,
    );
  });
});
