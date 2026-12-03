/**
 * Carga del modelo TF.js y clasificación en el navegador (la foto no sale del teléfono).
 * TensorFlow.js se importa de forma dinámica para no cargarlo en las otras pantallas.
 */
import type { GraphModel } from "@tensorflow/tfjs";
import { withBase } from "@/lib/base-path";
import { parseLabels, rankPredictions, type ModelLabels, type RankedClass } from "./predict";

export const MODEL_URL = withBase("/models/residuos/model.json");
export const LABELS_URL = withBase("/models/residuos/labels.json");

interface Loaded {
  tf: typeof import("@tensorflow/tfjs");
  model: GraphModel;
  labels: ModelLabels;
}

let loading: Promise<Loaded> | null = null;

async function load(): Promise<Loaded> {
  const [tf, labelsRes] = await Promise.all([import("@tensorflow/tfjs"), fetch(LABELS_URL)]);
  if (!labelsRes.ok) throw new Error("No se encontró la lista de clases del modelo.");
  const labels = parseLabels(await labelsRes.json());
  await tf.ready();
  const model = await tf.loadGraphModel(MODEL_URL);
  // Primera pasada en vacío: compila los shaders para que la primera foto sea rápida.
  tf.tidy(() => {
    const out = model.predict(tf.zeros([1, labels.input.height, labels.input.width, 3])) as import("@tensorflow/tfjs").Tensor;
    out.dataSync();
  });
  return { tf, model, labels };
}

/** Carga (una sola vez) el modelo y sus etiquetas. */
export function loadClassifier(): Promise<Loaded> {
  if (!loading) {
    loading = load().catch((err) => {
      loading = null; // permite reintentar
      throw err;
    });
  }
  return loading;
}

/**
 * Clasifica un canvas ya recortado y escalado al tamaño de entrada (224×224).
 * El modelo recibe píxeles 0–255 y normaliza por dentro.
 */
export async function classifyCanvas(canvas: HTMLCanvasElement): Promise<{ ranked: RankedClass[]; labels: ModelLabels }> {
  const { tf, model, labels } = await loadClassifier();
  const probs = tf.tidy(() => {
    const input = tf.browser.fromPixels(canvas).toFloat().expandDims(0);
    const out = model.predict(input) as import("@tensorflow/tfjs").Tensor;
    return out.dataSync();
  });
  return { ranked: rankPredictions(probs, labels), labels };
}
