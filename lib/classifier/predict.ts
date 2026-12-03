/**
 * Interpretación de la salida del modelo (sin TensorFlow, para poder probarla).
 */
import type { WasteCategory } from "@/config/tachos";
import { isWasteCategory } from "@/config/tachos";

/** Por debajo de este valor la app dice "No estoy seguro". */
export const CONFIDENCE_THRESHOLD = 0.6;

export interface ModelLabels {
  version: number;
  input: { width: number; height: number; channels: number; range: [number, number] };
  classes: string[];
  categories: Record<string, WasteCategory>;
  trained_at: string | null;
  reduced: boolean | null;
  test_accuracy: number | null;
  test_accuracy_by_bin: number | null;
}

export interface RankedClass {
  id: string;
  probability: number;
  category: WasteCategory;
}

export type Verdict =
  | { kind: "confident"; top: RankedClass; ranked: RankedClass[] }
  | {
      kind: "unsure";
      top: RankedClass;
      options: [RankedClass, RankedClass];
      /** Si las dos opciones van al mismo tacho, cuál es (se puede decir igual a qué tacho va). */
      sharedCategory: WasteCategory | null;
      ranked: RankedClass[];
    };

export function parseLabels(raw: unknown): ModelLabels {
  const l = raw as ModelLabels;
  if (!l || !Array.isArray(l.classes) || l.classes.length < 2 || typeof l.categories !== "object") {
    throw new Error("labels.json no tiene el formato esperado");
  }
  for (const c of l.classes) {
    if (!isWasteCategory(l.categories[c])) throw new Error(`La clase "${c}" no tiene un tacho válido en labels.json`);
  }
  return l;
}

export function rankPredictions(probs: ArrayLike<number>, labels: Pick<ModelLabels, "classes" | "categories">): RankedClass[] {
  if (probs.length !== labels.classes.length) {
    throw new Error(`El modelo devolvió ${probs.length} valores y labels.json tiene ${labels.classes.length} clases`);
  }
  return labels.classes
    .map((id, i) => ({ id, probability: Number(probs[i]) || 0, category: labels.categories[id] }))
    .sort((a, b) => b.probability - a.probability);
}

export function interpret(ranked: RankedClass[], threshold = CONFIDENCE_THRESHOLD): Verdict {
  const [top, second] = ranked;
  if (!top) throw new Error("No hay predicciones");
  if (top.probability >= threshold || !second) return { kind: "confident", top, ranked };
  return {
    kind: "unsure",
    top,
    options: [top, second],
    sharedCategory: top.category === second.category ? top.category : null,
    ranked,
  };
}

export function formatPercent(p: number): string {
  return `${Math.round(p * 100)} %`;
}
