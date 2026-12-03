# Clasificador de residuos

Modelo que mira la foto de un residuo y dice a qué tacho va (colores NTE INEN 2841,
por confirmar con la norma y el municipio). Se entrena en Python y se ejecuta **en el
navegador** con TensorFlow.js: la foto no sale del teléfono.

## Resumen

| | |
|---|---|
| Arquitectura | MobileNetV2 preentrenado en ImageNet + cabeza nueva (pooling, dropout 0,3, softmax) |
| Entrada | Foto cuadrada 224 × 224, píxeles 0–255 (el modelo normaliza por dentro) |
| Entrenamiento | Fase A: solo la cabeza (base congelada, Adam 1e-3). Fase B: fine-tuning de las capas 100–154 de la base (Adam 1e-5, early stopping) |
| Aumentos | volteo horizontal, rotación ±8 %, zoom, traslación, brillo y contraste |
| División | 70 / 15 / 15 estratificada, semilla fija 2841 |
| Desbalance | pesos por clase inversos a la frecuencia (`trash` tiene ~4 veces menos fotos) |
| Exportación | SavedModel → TF.js graph model con pesos float16 (~4,6 MB) en `public/models/residuos/` |

**Resultados en el set de prueba**: 87,6 % por clase y 95,2 % por tacho (ver [Resultados](#resultados)).

## Datos

| Fuente | Clases usadas | Fotos | Licencia |
|---|---|---|---|
| [TrashNet](https://huggingface.co/datasets/garythung/trashnet) (Stanford, 2017), versión reducida | cardboard, glass, metal, paper, plastic, trash | 2 527 | MIT |
| [Garbage Classification 12 clases](https://huggingface.co/datasets/UdaraChamidu/Garbage-Classification-with-12-classes) (copia en Hugging Face del dataset de Kaggle de M. Mostafa) | battery, biological | 1 930 | por verificar en la página original de Kaggle |

Ninguno pide credenciales. Se descargan con `download.py` en `data/` (ignorado por git).
TrashNet se verifica con su SHA-256.

### Mapeo a los tachos (`ml/config/class_map.json`)

| Clase del modelo | Nombre en la app | Tacho |
|---|---|---|
| plastic, glass, metal, paper, cardboard | Plástico, Vidrio, Lata o metal, Papel, Cartón | Azul · Reciclables |
| biological | Restos de comida | Verde · Orgánicos |
| trash | Residuo no reciclable | Negro · No reciclables |
| battery | Pila o batería | Rojo · Peligrosos |
| — | — | Naranja · Especiales (**sin datos**) |

### Qué no cubre el dataset

- **Especiales** (electrónicos, voluminosos): ninguna foto. El modelo nunca dirá "naranja".
- **Peligrosos**: solo pilas. Faltan medicamentos y envases de químicos.
- **Orgánicos**: fotos genéricas; casi nada de comida típica de Riobamba.
- Las fotos de TrashNet son de **un objeto sobre fondo blanco**. En la calle (fondo con
  pasto, varios objetos, poca luz) el modelo se equivocará más que en el set de prueba.

### Completar las categorías que faltan (propuesta)

1. **Botón "Corregir" de la app**: cada corrección guarda la foto (sin EXIF ni ubicación) y la
   clase correcta en `classifications`. Las opciones incluyen clases que el modelo aún no conoce
   (`medicine`, `chemical`, `electronic`, `bulky`), así se juntan fotos de Peligrosos y Especiales.
2. **Jornada de fotos del equipo** (≈1 hora): 100–150 fotos por clase nueva, con el celular,
   en el campus y en casa: pilas, blísteres y frascos de medicamentos, cables, cargadores,
   celulares viejos, focos. Variar fondo, luz y ángulo; un objeto por foto; la foto cuadrada.
3. Guardarlas como `data/propias/<clase>/*.jpg`, agregar la fuente `propias` en
   `class_map.json` (con su carpeta en `SOURCE_DIRS` de `dataset.py`) y reentrenar en Colab.
4. Revisar a mano las correcciones antes de usarlas (alguien puede corregir mal a propósito).

## Cómo reproducirlo

```bash
bash scripts/setup-tf.sh                               # crea .venv-tf (Python 3.12 + TensorFlow 2.19)
.venv-tf/bin/python ml/classifier/download.py          # datasets → ml/classifier/data/
.venv-tf/bin/python ml/classifier/train.py             # entrena (CPU de 4 núcleos: ~32 min) → artifacts/ y reports/
.venv-tf/bin/python ml/classifier/export_tfjs.py       # → public/models/residuos/ + labels.json
node scripts/check-tfjs-model.mjs                      # TF.js en Node da lo mismo que Keras
.venv/bin/python -m pytest ml                          # pruebas del mapeo y de la división
```

Versión reducida (para probar rápido): `train.py --max-per-class 150 --epochs-head 2 --epochs-ft 1`.

Con GPU: `colab.ipynb` (instrucciones paso a paso dentro). Se regenera con
`python3 scripts/make-colab-notebook.py`.

### Archivos

| Archivo | Qué hace |
|---|---|
| `dataset.py` | Lista las fotos, valida el mapeo, división 70/15/15, pesos por clase (sin TensorFlow, se prueba con pytest) |
| `download.py` | Descarga y descomprime solo las carpetas necesarias, sin rutas peligrosas |
| `train.py` | Entrenamiento en dos fases, métricas y gráficos |
| `export_tfjs.py` | Conversión a TF.js, `labels.json` y archivo de paridad |
| `colab.ipynb` | Lo mismo en Google Colab con GPU |
| `reports/` | `metrics.json`, matrices de confusión (por clase y por tacho) y curvas de entrenamiento |

## Resultados

Entrenamiento **completo** en CPU (4 núcleos, sin GPU) el 2026-12-02: 4 457 fotos
(3 119 train · 669 val · 669 test), 6 épocas de cabeza + 6 de fine-tuning, **32 min**.

| Métrica en el set de prueba (669 fotos nunca vistas) | Valor |
|---|---|
| Accuracy por clase (8 clases) | **87,6 %** |
| La clase correcta está entre las 2 más probables | 95,8 % |
| Accuracy por tacho (lo que importa al usuario) | **95,2 %** |

| Clase | Precisión | Recall |
|---|---|---|
| battery | 97 % | 99 % |
| biological | 99 % | 99 % |
| cardboard | 92 % | 77 % |
| glass | 82 % | 81 % |
| metal | 76 % | 85 % |
| paper | 87 % | 74 % |
| plastic | 80 % | 78 % |
| trash | **43 %** | 75 % |

Gráficos: `reports/confusion_matrix.png`, `reports/confusion_matrix_tachos.png`,
`reports/training_curves.png`. Números exactos: `reports/metrics.json`.

**Cómo leerlo (con honestidad):**

- Los errores más comunes son entre reciclables (vidrio ↔ plástico, papel ↔ cartón): el
  tacho sigue siendo el azul, por eso el acierto por tacho (95 %) es mayor que por clase.
- El error que más importa: **20 reciclables mandados al tacho negro** (sobre todo papel → trash).
  `trash` tiene pocas fotos (137) y es muy variada; su precisión es baja.
- Pilas y orgánicos salen casi perfectos, pero **en parte es un atajo**: esas fotos vienen de otro
  dataset con otro estilo (fondos, encuadre), y el modelo puede estar aprendiendo "de qué dataset
  viene la foto" además del objeto. En fotos reales del campus hay que esperar menos.
- La conversión a TF.js se verificó: con 8 fotos del test, el modelo en JavaScript da la misma
  clase que Keras y las probabilidades difieren como máximo en 0,011 (`node scripts/check-tfjs-model.mjs`).
