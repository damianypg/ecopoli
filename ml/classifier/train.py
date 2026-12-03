"""Entrena el clasificador de residuos (MobileNetV2 + transfer learning).

Pasos:
  1. Lista las imágenes (TrashNet + pilas y orgánicos) y las divide 70/15/15 estratificado.
  2. Fase A: base MobileNetV2 (ImageNet) congelada; se entrena solo la cabeza.
  3. Fase B: fine-tuning de las últimas capas de la base con una tasa de aprendizaje baja.
  4. Evalúa en el set de prueba: accuracy por clase y por tacho, matrices de confusión (PNG).
  5. Exporta un SavedModel que luego se convierte a TensorFlow.js (export_tfjs.py).

El modelo recibe píxeles 0–255 (224×224×3) y hace la normalización por dentro,
así el navegador no tiene que replicar el preprocesado de MobileNetV2.

Uso (entorno .venv-tf, Python 3.12):
    .venv-tf/bin/python ml/classifier/train.py                      # completo
    .venv-tf/bin/python ml/classifier/train.py --max-per-class 150 --epochs-head 2 --epochs-ft 1   # reducido
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import tensorflow as tf  # noqa: E402
from sklearn.metrics import classification_report, confusion_matrix  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from dataset import cap_per_class, class_weights, collect_samples, load_class_map, stratified_split  # noqa: E402

HERE = Path(__file__).resolve().parent
ARTIFACTS = HERE / "artifacts"
REPORTS = HERE / "reports"
IMG = 224
SEED = 2841

# Colores del proyecto (mockup): primario y texto
PRIMARY = "#1F5E43"
ACCENT = "#D9622B"
INK = "#16181D"
MUTED = "#5E6168"


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--epochs-head", type=int, default=6)
    p.add_argument("--epochs-ft", type=int, default=6)
    p.add_argument("--fine-tune-at", type=int, default=100, help="Se descongelan las capas de la base desde esta (de 154)")
    p.add_argument("--batch", type=int, default=32)
    p.add_argument("--max-per-class", type=int, default=0, help="0 = todas las imágenes")
    p.add_argument("--data-dir", type=Path, default=None)
    return p.parse_args()


def load_image(path, label):
    raw = tf.io.read_file(path)
    img = tf.io.decode_image(raw, channels=3, expand_animations=False)
    img = tf.image.resize(img, (IMG, IMG), antialias=True)
    return tf.cast(tf.clip_by_value(img, 0, 255), tf.uint8), label


augment = tf.keras.Sequential(
    [
        tf.keras.layers.RandomFlip("horizontal"),
        tf.keras.layers.RandomRotation(0.08),
        tf.keras.layers.RandomZoom((-0.15, 0.1)),
        tf.keras.layers.RandomTranslation(0.08, 0.08),
        tf.keras.layers.RandomBrightness(0.15, value_range=(0, 255)),
        tf.keras.layers.RandomContrast(0.15),
    ],
    name="aumentos",
)


def make_ds(paths, labels, training: bool, batch: int):
    ds = tf.data.Dataset.from_tensor_slices((paths, labels))
    ds = ds.map(load_image, num_parallel_calls=tf.data.AUTOTUNE).cache()
    if training:
        ds = ds.shuffle(len(paths), seed=SEED, reshuffle_each_iteration=True)
    ds = ds.batch(batch)
    ds = ds.map(lambda x, y: (tf.cast(x, tf.float32), y), num_parallel_calls=tf.data.AUTOTUNE)
    if training:
        ds = ds.map(lambda x, y: (tf.clip_by_value(augment(x, training=True), 0, 255), y),
                    num_parallel_calls=tf.data.AUTOTUNE)
    return ds.prefetch(tf.data.AUTOTUNE)


def build_model(n_classes: int):
    base = tf.keras.applications.MobileNetV2(input_shape=(IMG, IMG, 3), include_top=False, weights="imagenet")
    base.trainable = False
    inputs = tf.keras.Input((IMG, IMG, 3), name="pixeles_0_255")
    x = tf.keras.layers.Rescaling(1 / 127.5, offset=-1, name="a_menos1_1")(inputs)
    # training=False: las BatchNorm de la base quedan en modo inferencia incluso en el fine-tuning.
    x = base(x, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.3)(x)
    outputs = tf.keras.layers.Dense(n_classes, activation="softmax", name="probabilidades")(x)
    return tf.keras.Model(inputs, outputs, name="ecopoli_residuos"), base


def plot_confusion(cm: np.ndarray, labels: list[str], title: str, path: Path) -> None:
    """Mapa de calor de una sola tonalidad (verde del proyecto), con el conteo en cada celda."""
    cmap = matplotlib.colors.LinearSegmentedColormap.from_list("ecopoli", ["#FFFFFF", "#9FD3B4", PRIMARY])
    n = len(labels)
    fig, ax = plt.subplots(figsize=(1.0 * n + 2.4, 1.0 * n + 1.6), dpi=150)
    ax.imshow(cm, cmap=cmap, vmin=0, vmax=max(cm.max(), 1))
    ax.set_xticks(range(n), labels, rotation=35, ha="right", color=INK)
    ax.set_yticks(range(n), labels, color=INK)
    ax.set_xlabel("Predicción del modelo", color=MUTED)
    ax.set_ylabel("Clase real", color=MUTED)
    ax.set_title(title, color=INK, fontsize=12, fontweight="bold", loc="left")
    threshold = cm.max() * 0.55
    for i in range(n):
        for j in range(n):
            ax.text(j, i, str(cm[i, j]), ha="center", va="center", fontsize=9,
                    color="#FFFFFF" if cm[i, j] > threshold else INK)
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.tick_params(length=0)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def plot_curves(history: dict, split_epoch: int, path: Path) -> None:
    fig, ax = plt.subplots(figsize=(7, 4), dpi=150)
    epochs = range(1, len(history["accuracy"]) + 1)
    ax.plot(epochs, history["accuracy"], color=PRIMARY, lw=2, marker="o", ms=4, label="Entrenamiento")
    ax.plot(epochs, history["val_accuracy"], color=ACCENT, lw=2, marker="o", ms=4, label="Validación")
    ax.axvline(split_epoch + 0.5, color=MUTED, lw=1, ls="--")
    ax.text(split_epoch + 0.6, 0.02, "inicio del fine-tuning", color=MUTED, fontsize=8, transform=ax.get_xaxis_transform())
    ax.set_ylim(0, 1)
    ax.set_xlabel("Época", color=MUTED)
    ax.set_ylabel("Accuracy", color=MUTED)
    ax.set_title("Accuracy por época", color=INK, fontsize=12, fontweight="bold", loc="left")
    ax.grid(axis="y", color="#E2E0DB", lw=0.8)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.legend(frameon=False, loc="lower right")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def main() -> None:
    args = parse_args()
    tf.keras.utils.set_random_seed(SEED)
    ARTIFACTS.mkdir(exist_ok=True)
    REPORTS.mkdir(exist_ok=True)

    cmap = load_class_map()
    classes: list[str] = cmap["classes"]
    n_classes = len(classes)
    kwargs = {"data_dir": args.data_dir} if args.data_dir else {}
    paths, labels = collect_samples(cmap, **kwargs)
    paths, labels = cap_per_class(paths, labels, args.max_per_class, seed=SEED)
    (xtr, ytr), (xva, yva), (xte, yte) = stratified_split(paths, labels, seed=SEED)
    print(f"Imágenes: {len(paths)} · train {len(xtr)} · val {len(xva)} · test {len(xte)}")

    train_ds = make_ds(xtr, ytr, True, args.batch)
    val_ds = make_ds(xva, yva, False, args.batch)
    test_ds = make_ds(xte, yte, False, args.batch)
    weights = class_weights(ytr, n_classes)

    model, base = build_model(n_classes)
    t0 = time.time()

    # Fase A: solo la cabeza
    model.compile(optimizer=tf.keras.optimizers.Adam(1e-3), loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    h1 = model.fit(train_ds, validation_data=val_ds, epochs=args.epochs_head, class_weight=weights, verbose=2)

    # Fase B: fine-tuning de las últimas capas
    history = {k: list(v) for k, v in h1.history.items()}
    if args.epochs_ft > 0:
        base.trainable = True
        for layer in base.layers[: args.fine_tune_at]:
            layer.trainable = False
        model.compile(optimizer=tf.keras.optimizers.Adam(1e-5), loss="sparse_categorical_crossentropy", metrics=["accuracy"])
        ckpt = ARTIFACTS / "best.weights.h5"
        h2 = model.fit(
            train_ds,
            validation_data=val_ds,
            epochs=args.epochs_ft,
            class_weight=weights,
            verbose=2,
            callbacks=[
                tf.keras.callbacks.ModelCheckpoint(ckpt, monitor="val_accuracy", save_best_only=True, save_weights_only=True),
                tf.keras.callbacks.EarlyStopping(monitor="val_accuracy", patience=3, restore_best_weights=True),
            ],
        )
        for k, v in h2.history.items():
            history[k].extend(v)
    minutes = (time.time() - t0) / 60

    # Evaluación en el set de prueba (nunca visto)
    probs = model.predict(test_ds, verbose=0)
    pred = probs.argmax(1)
    y_true = np.array(yte)
    acc = float((pred == y_true).mean())
    cm = confusion_matrix(y_true, pred, labels=range(n_classes))

    cats = sorted(set(cmap["map"].values()), key=list(cmap["map"].values()).index)
    to_cat = np.array([cats.index(cmap["map"][c]) for c in classes])
    cat_true, cat_pred = to_cat[y_true], to_cat[pred]
    acc_cat = float((cat_true == cat_pred).mean())
    cm_cat = confusion_matrix(cat_true, cat_pred, labels=range(len(cats)))
    top2 = float(np.mean([y in np.argsort(p)[-2:] for p, y in zip(probs, y_true)]))
    report = classification_report(y_true, pred, labels=range(n_classes), target_names=classes, output_dict=True, zero_division=0)

    reduced = bool(args.max_per_class) or args.epochs_head + args.epochs_ft < 6
    suffix = " (entrenamiento reducido)" if reduced else ""
    plot_confusion(cm, classes, f"Matriz de confusión por clase · test{suffix}", REPORTS / "confusion_matrix.png")
    plot_confusion(cm_cat, cats, f"Matriz de confusión por tacho · test{suffix}", REPORTS / "confusion_matrix_tachos.png")
    plot_curves(history, args.epochs_head, REPORTS / "training_curves.png")

    metrics = {
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "reduced": reduced,
        "args": {k: (str(v) if isinstance(v, Path) else v) for k, v in vars(args).items()},
        "n_images": {"total": len(paths), "train": len(xtr), "val": len(xva), "test": len(xte)},
        "minutes": round(minutes, 1),
        "test_accuracy": round(acc, 4),
        "test_top2_accuracy": round(top2, 4),
        "test_accuracy_by_bin": round(acc_cat, 4),
        "per_class": {c: {k: round(v, 4) for k, v in report[c].items()} for c in classes},
        "confusion_matrix": cm.tolist(),
        "bin_categories": cats,
        "confusion_matrix_bins": cm_cat.tolist(),
        "history": {k: [round(float(x), 4) for x in v] for k, v in history.items()},
    }
    (REPORTS / "metrics.json").write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Accuracy test: {acc:.3f} · top-2: {top2:.3f} · por tacho: {acc_cat:.3f} · {minutes:.1f} min")

    model.export(str(ARTIFACTS / "saved_model"))
    print(f"SavedModel en {ARTIFACTS / 'saved_model'}")


if __name__ == "__main__":
    main()
