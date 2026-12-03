"""Genera ml/classifier/colab.ipynb (así el notebook se edita como texto normal).

Uso: python3 scripts/make-colab-notebook.py
"""

import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "ml" / "classifier" / "colab.ipynb"


def md(text: str) -> dict:
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)}


def code(text: str) -> dict:
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": text.strip("\n").splitlines(keepends=True),
    }


cells = [
    md("""
# EcoPoli · Entrenamiento completo del clasificador de residuos (Google Colab)

Este notebook entrena el mismo modelo que `ml/classifier/train.py` (MobileNetV2 + transfer
learning), pero con GPU gratis de Colab, y devuelve un `.zip` listo para copiar en
`public/models/residuos/`.

**Pasos (una sola vez, ~20 min):**

1. Menú **Entorno de ejecución → Cambiar tipo de entorno de ejecución → GPU (T4)** → Guardar.
2. En tu computadora, dentro de la carpeta del proyecto, crea el zip con el código del clasificador:
   ```bash
   zip -r ecopoli-ml.zip ml/classifier/*.py ml/classifier/requirements.txt ml/config
   ```
   (Si el proyecto ya está en GitHub, puedes poner su URL en `REPO_URL` en la celda 2 y no hace falta el zip.)
3. Ejecuta las celdas en orden con **Shift + Enter**. La celda 2 te pedirá subir `ecopoli-ml.zip`.
4. Al final se descarga `modelo-residuos.zip`. Descomprímelo en la raíz del proyecto
   (reemplaza `public/models/residuos/` y `ml/classifier/reports/`) y comprueba la conversión con:
   ```bash
   node scripts/check-tfjs-model.mjs
   npm run build
   ```

Datos: TrashNet (garythung/trashnet, MIT) + las clases `battery` y `biological` de
"Garbage Classification (12 classes)" (copia pública en Hugging Face). Ninguno pide credenciales.
"""),
    code("""
# 1. Comprobar que hay GPU
import tensorflow as tf
print("TensorFlow", tf.__version__)
print("GPU:", tf.config.list_physical_devices("GPU") or "NO HAY GPU: cambia el tipo de entorno (paso 1)")
"""),
    code("""
# 2. Traer el código del clasificador
import os, zipfile
REPO_URL = ""  # opcional: "https://github.com/<usuario>/ecopoli.git"

os.makedirs("/content/ecopoli", exist_ok=True)
os.chdir("/content/ecopoli")
if REPO_URL:
    !git clone --depth 1 {REPO_URL} /content/ecopoli-repo
    !cp -r /content/ecopoli-repo/ml /content/ecopoli/
else:
    from google.colab import files
    subido = files.upload()  # elige ecopoli-ml.zip
    nombre = next(iter(subido))
    with zipfile.ZipFile(nombre) as zf:
        zf.extractall("/content/ecopoli")
!ls ml/classifier ml/config
"""),
    code("""
# 3. Dependencias: Colab ya trae TensorFlow. tensorflowjs se instala sin dependencias
#    (pide tensorflow-decision-forests, que exige una versión exacta de TensorFlow);
#    export_tfjs.py se encarga de que no haga falta.
!pip install -q --no-deps tensorflowjs==4.22.0 tensorflow-hub==0.16.1
!pip install -q tf-keras importlib_resources
"""),
    code("""
# 4. Descargar los datasets (~300 MB) en ml/classifier/data/
!python ml/classifier/download.py
"""),
    md("""
## 5. Entrenar

Con GPU cada época tarda segundos. Valores recomendados para el entrenamiento completo:
8 épocas solo de la cabeza y hasta 15 de fine-tuning (se detiene solo si la validación deja de mejorar).
"""),
    code("""
!python ml/classifier/train.py --epochs-head 8 --epochs-ft 15 --fine-tune-at 100
"""),
    code("""
# 6. Resultados en el set de prueba
import json
from IPython.display import Image, display
m = json.load(open("ml/classifier/reports/metrics.json"))
print(f"Accuracy por clase: {m['test_accuracy']:.1%} · top-2: {m['test_top2_accuracy']:.1%} · por tacho: {m['test_accuracy_by_bin']:.1%}")
for f in ["confusion_matrix.png", "confusion_matrix_tachos.png", "training_curves.png"]:
    display(Image(f"ml/classifier/reports/{f}"))
"""),
    code("""
# 7. Exportar a TensorFlow.js y descargar
!python ml/classifier/export_tfjs.py
!cd /content/ecopoli && zip -r /content/modelo-residuos.zip public/models/residuos ml/classifier/reports ml/classifier/artifacts/parity.json
from google.colab import files
files.download("/content/modelo-residuos.zip")
"""),
    md("""
## 8. Después

- Descomprime `modelo-residuos.zip` en la raíz del proyecto y ejecuta `node scripts/check-tfjs-model.mjs`.
- Para **reentrenar con fotos propias** (correcciones de la app, pilas, medicamentos, electrónicos),
  ver `ml/classifier/README.md`, sección "Completar las categorías que faltan".
"""),
]

nb = {
    "cells": cells,
    "metadata": {
        "accelerator": "GPU",
        "colab": {"provenance": [], "gpuType": "T4"},
        "kernelspec": {"display_name": "Python 3", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 0,
}

OUT.write_text(json.dumps(nb, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"Escrito {OUT}")
