// Comprueba que el modelo TF.js exportado (public/models/residuos) dé las mismas
// probabilidades que el SavedModel de Keras sobre unas fotos del set de prueba.
// El archivo de paridad lo genera ml/classifier/export_tfjs.py.
//
// Uso: node scripts/check-tfjs-model.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as tf from "@tensorflow/tfjs";

const MODEL_DIR = "public/models/residuos";
const FIXTURE = "ml/classifier/artifacts/parity.json";
const TOLERANCE = 0.02; // el modelo TF.js tiene pesos en float16

await tf.setBackend("cpu");
const modelJson = JSON.parse(readFileSync(join(MODEL_DIR, "model.json"), "utf8"));
const weightSpecs = modelJson.weightsManifest.flatMap((g) => g.weights);
const buffers = modelJson.weightsManifest.flatMap((g) => g.paths.map((p) => readFileSync(join(MODEL_DIR, p))));
const weightData = Buffer.concat(buffers);
const model = await tf.loadGraphModel(
  tf.io.fromMemory({
    modelTopology: modelJson.modelTopology,
    weightSpecs,
    weightData: weightData.buffer.slice(weightData.byteOffset, weightData.byteOffset + weightData.byteLength),
    format: modelJson.format,
    generatedBy: modelJson.generatedBy,
    convertedBy: modelJson.convertedBy,
    signature: modelJson.signature,
    userDefinedMetadata: modelJson.userDefinedMetadata,
  }),
);

const { classes, samples } = JSON.parse(readFileSync(FIXTURE, "utf8"));
let worst = 0;
let sameTop = 0;
let correct = 0;
for (const s of samples) {
  const pixels = Uint8Array.from(Buffer.from(s.pixels_b64, "base64"));
  const probs = tf.tidy(() => model.predict(tf.tensor4d(pixels, [1, 224, 224, 3], "int32").toFloat()).dataSync());
  const diff = Math.max(...s.probs.map((p, i) => Math.abs(p - probs[i])));
  worst = Math.max(worst, diff);
  const top = probs.indexOf(Math.max(...probs));
  const kerasTop = s.probs.indexOf(Math.max(...s.probs));
  if (top === kerasTop) sameTop++;
  if (classes[top] === s.label) correct++;
  console.log(`${s.label.padEnd(11)} → TF.js: ${classes[top].padEnd(11)} ${(probs[top] * 100).toFixed(1)} % · dif. máx. con Keras ${diff.toFixed(4)}`);
}
console.log(`\n${samples.length} fotos · misma clase que Keras: ${sameTop}/${samples.length} · aciertos: ${correct}/${samples.length} · dif. máx.: ${worst.toFixed(4)}`);
if (worst > TOLERANCE || sameTop !== samples.length) {
  console.error(`FALLÓ: la diferencia supera ${TOLERANCE} o cambia la clase.`);
  process.exit(1);
}
console.log("OK: el modelo TF.js coincide con Keras.");
