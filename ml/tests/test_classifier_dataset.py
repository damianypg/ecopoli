"""Pruebas del mapeo de clases y de la división del dataset (sin TensorFlow)."""

import json
import sys
import zipfile
from collections import Counter
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ml" / "classifier"))

from dataset import (  # noqa: E402
    cap_per_class,
    class_weights,
    collect_samples,
    load_class_map,
    stratified_split,
    validate_class_map,
)
from download import safe_extract  # noqa: E402


def test_class_map_valido():
    cmap = load_class_map()
    assert cmap["map"]["plastic"] == "reciclables"
    assert cmap["map"]["trash"] == "no_reciclables"
    assert cmap["map"]["biological"] == "organicos"
    assert cmap["map"]["battery"] == "peligrosos"
    assert cmap["uncovered"] == ["especiales"]


def test_class_map_rechaza_categoria_desconocida():
    cmap = load_class_map()
    bad = json.loads(json.dumps(cmap))
    bad["map"]["plastic"] = "amarillo"
    with pytest.raises(ValueError):
        validate_class_map(bad)


def test_labels_json_coincide_con_class_map():
    labels = json.loads((ROOT / "public" / "models" / "residuos" / "labels.json").read_text(encoding="utf-8"))
    cmap = load_class_map()
    assert labels["classes"] == cmap["classes"]
    assert labels["categories"] == cmap["map"]


def _fake_dataset(tmp_path: Path, counts: dict[str, int]) -> Path:
    cmap = load_class_map()
    dirs = {"trashnet": tmp_path / "trashnet" / "dataset-resized", "garbage12": tmp_path / "garbage12" / "garbage_classification"}
    for source, spec in cmap["sources"].items():
        for folder in spec["classes"]:
            d = dirs[source] / folder
            d.mkdir(parents=True)
            for i in range(counts.get(folder, 20)):
                (d / f"{folder}{i}.jpg").write_bytes(b"x")
            (d / ".DS_Store").write_bytes(b"x")
    return tmp_path


def test_collect_y_split_estratificado(tmp_path):
    cmap = load_class_map()
    data = _fake_dataset(tmp_path, {"trash": 40, "paper": 100})
    paths, labels = collect_samples(cmap, data_dir=data)
    assert len(paths) == 40 + 100 + 20 * 6  # sin .DS_Store
    (xtr, ytr), (xva, yva), (xte, yte) = stratified_split(paths, labels)
    n = len(paths)
    assert len(xtr) + len(xva) + len(xte) == n
    assert abs(len(xtr) / n - 0.70) < 0.02
    assert abs(len(xte) / n - 0.15) < 0.02
    assert not (set(xtr) & set(xte)) and not (set(xva) & set(xte))
    # Cada clase aparece en los tres conjuntos con proporciones parecidas
    for y in set(labels):
        total = labels.count(y)
        assert abs(Counter(ytr)[y] / total - 0.70) < 0.1
        assert Counter(yte)[y] >= 1 and Counter(yva)[y] >= 1


def test_split_determinista(tmp_path):
    cmap = load_class_map()
    paths, labels = collect_samples(cmap, data_dir=_fake_dataset(tmp_path, {}))
    assert stratified_split(paths, labels) == stratified_split(paths, labels)


def test_cap_per_class_y_pesos():
    paths = [f"a{i}" for i in range(50)] + [f"b{i}" for i in range(10)]
    labels = [0] * 50 + [1] * 10
    p, y = cap_per_class(paths, labels, 20)
    assert Counter(y) == {0: 20, 1: 10}
    assert cap_per_class(paths, labels, 0) == (paths, labels)
    w = class_weights(labels, 2)
    assert w[1] > w[0]
    assert w[1] == pytest.approx(60 / (2 * 10))


def test_collect_falla_si_no_hay_datos(tmp_path):
    with pytest.raises(FileNotFoundError):
        collect_samples(load_class_map(), data_dir=tmp_path)


def test_safe_extract_bloquea_rutas_fuera(tmp_path):
    z = tmp_path / "malo.zip"
    with zipfile.ZipFile(z, "w") as zf:
        zf.writestr("data/plastic/ok.jpg", b"x")
        zf.writestr("data/plastic/../../../fuera.jpg", b"x")
    with pytest.raises(ValueError):
        safe_extract(z, tmp_path / "dest", "data/", ["plastic"])


def test_safe_extract_solo_carpetas_pedidas(tmp_path):
    z = tmp_path / "ok.zip"
    with zipfile.ZipFile(z, "w") as zf:
        zf.writestr("data/plastic/1.jpg", b"x")
        zf.writestr("data/clothes/1.jpg", b"x")
        zf.writestr("data/plastic/.DS_Store", b"x")
    n = safe_extract(z, tmp_path / "dest", "data/", ["plastic"])
    assert n == 1
    assert (tmp_path / "dest" / "data" / "plastic" / "1.jpg").exists()
    assert not (tmp_path / "dest" / "data" / "clothes").exists()
