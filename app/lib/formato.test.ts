import { describe, expect, test } from "vitest";
import { contarMidia, formatarDuracaoDeVideo } from "./formato";

describe("contarMidia", () => {
  test("contagem de fotos e vídeos, com singular e plural", () => {
    expect(contarMidia(12, 2)).toBe("12 fotos e 2 vídeos");
    expect(contarMidia(1, 0)).toBe("1 foto");
    expect(contarMidia(0, 1)).toBe("1 vídeo");
    expect(contarMidia(1, 1)).toBe("1 foto e 1 vídeo");
    expect(contarMidia(1240, 0)).toBe("1.240 fotos");
  });
});

describe("formatarDuracaoDeVideo", () => {
  test("duração em minutos e segundos", () => {
    expect(formatarDuracaoDeVideo(42.4)).toBe("0:42");
    expect(formatarDuracaoDeVideo(125)).toBe("2:05");
    expect(formatarDuracaoDeVideo(3725)).toBe("1:02:05");
  });

  test("dadas as durações 66, 3599.9, 3600 e 3725 segundos, então saem 1:06, 59:59, 1:00:00 e 1:02:05", () => {
    expect([66, 3599.9, 3600, 3725].map(formatarDuracaoDeVideo)).toEqual([
      "1:06",
      "59:59",
      "1:00:00",
      "1:02:05",
    ]);
  });

  test("duração desconhecida não aparece", () => {
    expect(formatarDuracaoDeVideo(Infinity)).toBeNull();
    expect(formatarDuracaoDeVideo(NaN)).toBeNull();
    expect(formatarDuracaoDeVideo(0)).toBeNull();
  });
});
