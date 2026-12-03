"""Convierte el SavedModel a TensorFlow.js (graph model) y escribe labels.json.

Salida: public/models/residuos/{model.json, group1-shard*.bin, labels.json}

Equivale a:
    tensorflowjs_converter --input_format=tf_saved_model --output_format=tfjs_graph_model \
        --quantize_float16="*" ml/classifier/artifacts/saved_model public/models/residuos

¿Por qué un script y no el comando directo? tensorflowjs 4.22 importa
`tensorflow_decision_forests` y `jax` al arrancar, aunque solo los usa para modelos
de árboles o de JAX. TFDF exige tensorflow==2.19.0 exacto (aquí hay 2.19.1) y JAX
pesa cientos de MB, así que se reemplazan por módulos vacíos solo durante la
conversión (MobileNetV2 no los usa).
En Colab el comando directo funciona (ver colab.ipynb).

Uso: .venv-tf/bin/python ml/classifier/export_tfjs.py
"""

from __future__ import annotations

import json
import shutil
import sys
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SAVED_MODEL = HERE / "artifacts" / "saved_model"
OUT = ROOT / "public" / "models" / "residuos"
METRICS = HERE / "reports" / "metrics.json"

sys.path.insert(0, str(HERE))
from dataset import load_class_map  # noqa: E402


def build_labels(cmap: dict, metrics: dict | None) -> dict:
    return {
        "version": 1,
        "input": {"width": 224, "height": 224, "channels": 3, "range": [0, 255], "layout": "NHWC"},
        "classes": cmap["classes"],
        "categories": cmap["map"],
        "trained_at": metrics.get("trained_at") if metrics else None,
        "reduced": metrics.get("reduced") if metrics else None,
        "test_accuracy": metrics.get("test_accuracy") if metrics else None,
        "test_accuracy_by_bin": metrics.get("test_accuracy_by_bin") if metrics else None,
        "datasets": ["TrashNet (garythung/trashnet)", "Garbage Classification 12 clases (battery, biological)"],
    }


def _stub_optional_modules() -> None:
    """Módulos que tensorflowjs importa al arrancar pero que no usa para un SavedModel normal."""
    # Keras mira si `jax` existe al importarse: hay que cargarlo ANTES de crear el módulo vacío.
    import keras  # noqa: F401
    import keras.src.callbacks  # noqa: F401
    import tensorflow  # noqa: F401

    try:
        import tensorflow_decision_forests  # noqa: F401
    except ImportError:
        sys.modules["tensorflow_decision_forests"] = types.ModuleType("tensorflow_decision_forests")
    try:
        from jax.experimental import jax2tf  # noqa: F401
    except ImportError:
        jax = types.ModuleType("jax")
        experimental = types.ModuleType("jax.experimental")
        experimental.jax2tf = types.ModuleType("jax.experimental.jax2tf")
        jax.experimental = experimental
        sys.modules.update({"jax": jax, "jax.experimental": experimental, "jax.experimental.jax2tf": experimental.jax2tf})


def main() -> None:
    _stub_optional_modules()
    from tensorflowjs.converters import tf_saved_model_conversion_v2 as conv

    if not SAVED_MODEL.exists():
        raise SystemExit(f"No existe {SAVED_MODEL}. Entrena primero con train.py")

    tmp = OUT.with_name("residuos.tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    conv.convert_tf_saved_model(
        str(SAVED_MODEL),
        str(tmp),
        signature_def="serving_default",
        saved_model_tags="serve",
        quantization_dtype_map={"float16": "*"},
    )
    metrics = json.loads(METRICS.read_text(encoding="utf-8")) if METRICS.exists() else None
    (tmp / "labels.json").write_text(
        json.dumps(build_labels(load_class_map(), metrics), indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    shutil.rmtree(OUT, ignore_errors=True)
    tmp.rename(OUT)
    size = sum(p.stat().st_size for p in OUT.iterdir()) / 1e6
    print(f"Modelo TF.js en {OUT} ({size:.1f} MB)")
    write_parity_fixture()


def write_parity_fixture(per_class: int = 1) -> None:
    """Guarda unas fotos del set de prueba (ya en 224×224) y lo que predice el SavedModel.

    scripts/check-tfjs-model.mjs carga el modelo TF.js en Node con esas mismas fotos
    y comprueba que dé lo mismo (así se detecta una conversión rota).
    """
    import base64

    import numpy as np
    import tensorflow as tf

    from dataset import collect_samples, stratified_split

    cmap = load_class_map()
    try:
        paths, labels = collect_samples(cmap)
    except FileNotFoundError:
        print("Sin datos locales: no se genera el archivo de paridad.")
        return
    _, _, (xte, yte) = stratified_split(paths, labels)
    picked: list[tuple[str, int]] = []
    for c in range(len(cmap["classes"])):
        picked += [(p, y) for p, y in zip(xte, yte) if y == c][:per_class]

    serve = tf.saved_model.load(str(SAVED_MODEL)).signatures["serving_default"]
    samples = []
    for path, y in picked:
        img = tf.io.decode_image(tf.io.read_file(path), channels=3, expand_animations=False)
        img = tf.cast(tf.clip_by_value(tf.image.resize(img, (224, 224), antialias=True), 0, 255), tf.uint8)
        pixels = img.numpy()
        out = serve(pixeles_0_255=tf.cast(pixels[None], tf.float32))
        probs = next(iter(out.values())).numpy()[0]
        samples.append(
            {
                "file": Path(path).name,
                "label": cmap["classes"][y],
                "pixels_b64": base64.b64encode(pixels.astype(np.uint8).tobytes()).decode(),
                "probs": [round(float(p), 6) for p in probs],
            }
        )
    fixture = HERE / "artifacts" / "parity.json"
    fixture.write_text(json.dumps({"classes": cmap["classes"], "samples": samples}), encoding="utf-8")
    print(f"Paridad: {len(samples)} fotos en {fixture}")


if __name__ == "__main__":
    main()
