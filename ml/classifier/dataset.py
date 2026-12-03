"""Lista de imágenes, mapeo de clases y división 70/15/15 estratificada.

Este módulo no importa TensorFlow para poder probarlo con pytest en `.venv`
(Python 3.14, sin TensorFlow). El entrenamiento vive en `train.py` (`.venv-tf`).
"""

from __future__ import annotations

import json
import random
from collections import Counter
from pathlib import Path

from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parents[2]
CLASS_MAP_PATH = ROOT / "ml" / "config" / "class_map.json"
TACHOS_PATH = ROOT / "ml" / "config" / "tachos.json"
DATA_DIR = ROOT / "ml" / "classifier" / "data"

# Carpeta (dentro de DATA_DIR) donde quedó cada fuente al descomprimirla con download.py
SOURCE_DIRS = {
    "trashnet": Path("trashnet") / "dataset-resized",
    "garbage12": Path("garbage12") / "garbage_classification",
}
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


def load_class_map(path: Path = CLASS_MAP_PATH) -> dict:
    with open(path, encoding="utf-8") as f:
        cmap = json.load(f)
    validate_class_map(cmap)
    return cmap


def validate_class_map(cmap: dict, tachos_path: Path = TACHOS_PATH) -> None:
    """Falla si el mapeo no es coherente con las categorías de tachos."""
    with open(tachos_path, encoding="utf-8") as f:
        categorias = set(json.load(f)["categorias"])
    classes = cmap["classes"]
    if len(classes) != len(set(classes)):
        raise ValueError("Hay clases repetidas en class_map.json")
    if set(classes) != set(cmap["map"]):
        raise ValueError("'classes' y 'map' no tienen las mismas clases")
    bad = {c: cat for c, cat in cmap["map"].items() if cat not in categorias}
    if bad:
        raise ValueError(f"Categorías desconocidas en class_map.json: {bad}")
    sourced = {cls for src in cmap["sources"].values() for cls in src["classes"].values()}
    if sourced != set(classes):
        raise ValueError(f"Clases sin fuente o fuentes sin clase: {sourced ^ set(classes)}")
    covered = set(cmap["map"].values())
    if set(cmap.get("uncovered", [])) != categorias - covered:
        raise ValueError("'uncovered' no coincide con las categorías sin ninguna clase")


def collect_samples(cmap: dict, data_dir: Path = DATA_DIR) -> tuple[list[str], list[int]]:
    """Devuelve (rutas, índices de clase) ordenados de forma determinista."""
    index = {c: i for i, c in enumerate(cmap["classes"])}
    paths: list[str] = []
    labels: list[int] = []
    for source, spec in cmap["sources"].items():
        base = data_dir / SOURCE_DIRS[source]
        for folder, cls in spec["classes"].items():
            folder_path = base / folder
            if not folder_path.is_dir():
                raise FileNotFoundError(
                    f"No existe {folder_path}. Ejecuta primero: .venv-tf/bin/python ml/classifier/download.py"
                )
            files = sorted(
                p for p in folder_path.iterdir() if p.suffix.lower() in IMAGE_EXTENSIONS and not p.name.startswith(".")
            )
            paths.extend(str(p) for p in files)
            labels.extend([index[cls]] * len(files))
    return paths, labels


def cap_per_class(paths: list[str], labels: list[int], max_per_class: int | None, seed: int = 2841):
    """Subconjunto para el entrenamiento reducido: como máximo N imágenes por clase."""
    if not max_per_class:
        return paths, labels
    rng = random.Random(seed)
    by_class: dict[int, list[str]] = {}
    for p, y in zip(paths, labels):
        by_class.setdefault(y, []).append(p)
    out_p: list[str] = []
    out_y: list[int] = []
    for y in sorted(by_class):
        items = by_class[y][:]
        rng.shuffle(items)
        items = sorted(items[:max_per_class])
        out_p.extend(items)
        out_y.extend([y] * len(items))
    return out_p, out_y


def stratified_split(paths: list[str], labels: list[int], seed: int = 2841, val: float = 0.15, test: float = 0.15):
    """División estratificada train/val/test (por defecto 70/15/15)."""
    x_train, x_rest, y_train, y_rest = train_test_split(
        paths, labels, test_size=val + test, stratify=labels, random_state=seed
    )
    x_val, x_test, y_val, y_test = train_test_split(
        x_rest, y_rest, test_size=test / (val + test), stratify=y_rest, random_state=seed
    )
    return (x_train, y_train), (x_val, y_val), (x_test, y_test)


def class_weights(labels: list[int], n_classes: int) -> dict[int, float]:
    """Pesos inversos a la frecuencia (la clase 'trash' tiene ~4 veces menos fotos)."""
    counts = Counter(labels)
    total = len(labels)
    return {c: total / (n_classes * counts[c]) for c in range(n_classes) if counts[c]}
