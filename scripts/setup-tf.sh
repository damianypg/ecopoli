#!/usr/bin/env bash
# Crea .venv-tf (Python 3.12) solo para entrenar y exportar el clasificador.
# TensorFlow no tiene ruedas para Python 3.14 (el de .venv). Ver DECISIONES-NOCHE.md §6.
set -euo pipefail
cd "$(dirname "$0")/.."
.venv/bin/pip install -q uv
.venv/bin/uv venv --python 3.12 .venv-tf
.venv/bin/uv pip install --python .venv-tf/bin/python -r ml/classifier/requirements.txt
# tensorflowjs 4.22 pide jax, flax y tensorflow-decision-forests (este último exige
# tensorflow==2.19.0 exacto). Para convertir un SavedModel no hacen falta: se instala
# sin dependencias y export_tfjs.py los reemplaza por módulos vacíos.
.venv/bin/uv pip install --python .venv-tf/bin/python --no-deps tensorflowjs==4.22.0
echo "Listo: .venv-tf"
