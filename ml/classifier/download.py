"""Descarga los datasets del clasificador en ml/classifier/data/ (ignorado por git).

- TrashNet (garythung/trashnet en Hugging Face, versión reducida de 43 MB):
  cardboard, glass, metal, paper, plastic, trash.
- Garbage Classification 12 clases (copia en Hugging Face, 251 MB): de aquí solo
  se extraen `battery` y `biological`, que TrashNet no tiene.

Ninguno pide credenciales. Uso:
    .venv/bin/python ml/classifier/download.py
"""

from __future__ import annotations

import hashlib
import sys
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from dataset import DATA_DIR, load_class_map  # noqa: E402

DOWNLOADS = {
    "trashnet": {
        "url": "https://huggingface.co/datasets/garythung/trashnet/resolve/main/dataset-resized.zip",
        "zip": DATA_DIR / "download" / "dataset-resized.zip",
        "dest": DATA_DIR / "trashnet",
        "prefix": "dataset-resized/",
    },
    "garbage12": {
        "url": "https://huggingface.co/datasets/UdaraChamidu/Garbage-Classification-with-12-classes/resolve/main/garbage_classification.zip",
        "zip": DATA_DIR / "download12" / "garbage_classification.zip",
        "dest": DATA_DIR / "garbage12",
        "prefix": "garbage_classification/",
    },
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def safe_extract(zip_path: Path, dest: Path, prefix: str, folders: list[str]) -> int:
    """Extrae solo las carpetas pedidas, sin rutas que se salgan de `dest`."""
    dest = dest.resolve()
    wanted = tuple(f"{prefix}{f}/" for f in folders)
    n = 0
    with zipfile.ZipFile(zip_path) as zf:
        for info in zf.infolist():
            name = info.filename
            if info.is_dir() or not name.startswith(wanted):
                continue
            target = (dest / name).resolve()
            if not target.is_relative_to(dest) or ".." in Path(name).parts:
                raise ValueError(f"Ruta sospechosa en el zip: {name}")
            if target.name.startswith("."):  # .DS_Store y similares
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, open(target, "wb") as out:
                out.write(src.read())
            n += 1
    return n


def main() -> None:
    cmap = load_class_map()
    for source, spec in DOWNLOADS.items():
        zip_path: Path = spec["zip"]
        zip_path.parent.mkdir(parents=True, exist_ok=True)
        if not zip_path.exists():
            print(f"Descargando {source}…")
            urllib.request.urlretrieve(spec["url"], zip_path)
        expected = cmap["sources"][source].get("sha256")
        if expected and sha256(zip_path) != expected:
            raise SystemExit(f"La suma SHA-256 de {zip_path} no coincide; bórralo y vuelve a descargar.")
        folders = list(cmap["sources"][source]["classes"])
        n = safe_extract(zip_path, spec["dest"], spec["prefix"], folders)
        print(f"{source}: {n} imágenes en {spec['dest']}")


if __name__ == "__main__":
    main()
