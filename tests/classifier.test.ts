import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TACHOS, WASTE_CATEGORIES } from "@/config/tachos";
import { ALL_CLASSES, EXTRA_CLASSES, MODEL_CLASSES, correctionOptions } from "@/lib/classifier/classes";
import { centerSquare } from "@/lib/classifier/image";
import { CONFIDENCE_THRESHOLD, formatPercent, interpret, parseLabels, rankPredictions } from "@/lib/classifier/predict";
import { contrastRatio, readablePair } from "@/lib/color";

const classMap = JSON.parse(readFileSync("ml/config/class_map.json", "utf8"));
const labelsJson = JSON.parse(readFileSync("public/models/residuos/labels.json", "utf8"));
const LABELS = parseLabels(labelsJson);

describe("clases del modelo", () => {
  it("class_map.json, labels.json y MODEL_CLASSES tienen las mismas clases y tachos", () => {
    expect(LABELS.classes).toEqual(classMap.classes);
    expect(LABELS.categories).toEqual(classMap.map);
    expect(Object.keys(MODEL_CLASSES).sort()).toEqual([...classMap.classes].sort());
    for (const id of classMap.classes) expect(MODEL_CLASSES[id].category).toBe(classMap.map[id]);
  });

  it("cada clase tiene nombre, consejo y un tacho válido", () => {
    for (const c of Object.values(ALL_CLASSES)) {
      expect(c.label.length).toBeGreaterThan(2);
      expect(c.tip.length).toBeGreaterThan(20);
      expect(WASTE_CATEGORIES).toContain(c.category);
    }
  });

  it("las opciones de Corregir cubren los cinco tachos (incluidos los que el modelo no conoce)", () => {
    const groups = correctionOptions(WASTE_CATEGORIES);
    expect(groups.map((g) => g.category)).toEqual([...WASTE_CATEGORIES]);
    for (const g of groups) expect(g.options.length).toBeGreaterThan(0);
    // Las clases extra no se solapan con las del modelo
    for (const id of Object.keys(EXTRA_CLASSES)) expect(MODEL_CLASSES[id]).toBeUndefined();
  });

  it("labels.json describe la entrada del modelo", () => {
    expect(LABELS.input).toMatchObject({ width: 224, height: 224, channels: 3, range: [0, 255] });
  });
});

describe("interpretación de la salida", () => {
  const probs = (values: Record<string, number>) => LABELS.classes.map((c) => values[c] ?? 0);

  it("ordena de mayor a menor y agrega el tacho", () => {
    const ranked = rankPredictions(probs({ plastic: 0.7, glass: 0.2, trash: 0.1 }), LABELS);
    expect(ranked.map((r) => r.id).slice(0, 3)).toEqual(["plastic", "glass", "trash"]);
    expect(ranked[0].category).toBe("reciclables");
    expect(ranked[2].category).toBe("no_reciclables");
  });

  it("con confianza ≥ 60 % da un resultado seguro", () => {
    const v = interpret(rankPredictions(probs({ battery: 0.6, metal: 0.4 }), LABELS));
    expect(v.kind).toBe("confident");
    expect(v.top.id).toBe("battery");
    expect(CONFIDENCE_THRESHOLD).toBe(0.6);
  });

  it("con menos de 60 % dice 'no estoy seguro' y da las dos opciones más probables", () => {
    const v = interpret(rankPredictions(probs({ biological: 0.45, trash: 0.35, paper: 0.2 }), LABELS));
    expect(v.kind).toBe("unsure");
    if (v.kind !== "unsure") return;
    expect(v.options.map((o) => o.id)).toEqual(["biological", "trash"]);
    expect(v.sharedCategory).toBeNull();
  });

  it("si las dos opciones van al mismo tacho, lo indica", () => {
    const v = interpret(rankPredictions(probs({ paper: 0.5, cardboard: 0.45, trash: 0.05 }), LABELS));
    expect(v.kind === "unsure" && v.sharedCategory).toBe("reciclables");
  });

  it("falla si el modelo y labels.json no coinciden", () => {
    expect(() => rankPredictions([0.5, 0.5], LABELS)).toThrow();
    expect(() => parseLabels({ classes: ["a", "b"], categories: { a: "reciclables", b: "otra" } })).toThrow();
  });

  it("formatea porcentajes como en el mockup", () => {
    expect(formatPercent(0.9351)).toBe("94 %");
  });
});

describe("imagen y color", () => {
  it("recorta el cuadrado central", () => {
    expect(centerSquare(1280, 720)).toEqual({ sx: 280, sy: 0, size: 720 });
    expect(centerSquare(720, 1280)).toEqual({ sx: 0, sy: 280, size: 720 });
  });

  it("el texto sobre la tarjeta de cada tacho tiene contraste ≥ 4.5:1", () => {
    for (const cat of WASTE_CATEGORIES) {
      const { bg, fg } = readablePair(TACHOS[cat].hex);
      expect(contrastRatio(bg, fg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
