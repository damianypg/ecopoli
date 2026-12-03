# Aire y UV en Riobamba: dataset histórico y modelo de pronóstico

Esta carpeta descarga el histórico horario de calidad del aire y radiación UV de Riobamba,
lo limpia, lo explora con gráficos y entrena un modelo que pronostica **UV** y **PM2.5**
para las próximas 24 horas. El modelo se compara con dos "baselines" (pronósticos simples).

```bash
# desde la raíz del proyecto
.venv/bin/python ml/air_uv/download.py     # descarga → data/riobamba_aire_uv_horario.csv (~2 MB, 1 min)
.venv/bin/python ml/air_uv/train.py        # limpieza + gráficos + modelo → figures/*.png y metrics.json (~1 min)
.venv/bin/python -m pytest ml              # pruebas de la limpieza y de las features
```

| Archivo | Qué hace |
|---|---|
| `download.py` | Pide los datos a la API de Open-Meteo en tramos de 6 meses y los junta en un CSV. |
| `cleaning.py` | Funciones de limpieza (cada una probada en `ml/tests/test_air_uv_cleaning.py`). |
| `features.py` | Construye las variables de entrada del modelo (hora, día, altura del sol, rezagos). |
| `train.py` | Limpieza → exploración → modelo → `metrics.json` y gráficos. |
| `data/` | El CSV (no se sube a git; se regenera con `download.py`) y `descarga.json` (de dónde y cuándo se bajó). |
| `figures/` | Gráficos PNG de la exploración y de los resultados. |

---

## 1. Qué es un dataset (para quien nunca usó uno)

Un dataset es una **tabla**: como una hoja de Excel. Cada **fila** es una observación y
cada **columna** es una característica medida en esa observación. Aquí:

- **Una fila = una hora** en Riobamba. Hay ~38 000 filas: desde agosto de 2022 hasta ayer, a razón de
  24 filas por día.
- **Una columna = una variable** (por ejemplo, cuánto PM2.5 había en esa hora).
- Una celda **vacía** significa "no hay dato para esa hora" (en pandas se llama `NaN`).

El archivo es un **CSV** ("valores separados por comas"): texto plano que se abre con Excel,
LibreOffice, Google Sheets o con `pandas.read_csv` en Python. Sus primeras líneas son así:

```
time,pm2_5,pm10,ozone,nitrogen_dioxide,carbon_monoxide,us_aqi,uv_index,uv_index_clear_sky
2022-08-03T00:00,,,,,,,,
...
2022-08-03T19:00,8.1,11.5,18.0,27.0,389.0,,0.0,0.0
...
2024-03-10T12:00,2.4,3.3,52.0,0.7,204.0,38.0,9.65,19.4
```

Las primeras horas salen vacías porque el modelo todavía no tenía datos; la limpieza las recorta.
La última fila se lee así: el 10 de marzo de 2024 a mediodía había 2,4 µg/m³ de PM2.5, el AQI era
38 (aire bueno) y el UV era 9,65 (muy alto); con cielo despejado habría llegado a 19,4 (extremo).

## 2. ¿De dónde salen los datos? (importante)

**No son mediciones de una estación en Riobamba.** Vienen de **CAMS** (Copernicus Atmosphere
Monitoring Service, de la Unión Europea): un modelo por computadora que simula la atmósfera de
todo el planeta. [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) archiva sus
pronósticos y los sirve gratis.

- **Resolución**: el modelo global divide el mundo en celdas de 0,4° (**~45 km**). Toda Riobamba,
  y parte de sus alrededores, cae en la misma celda, así que es un valor **regional**, no de tu calle.
- **Paso de tiempo**: CAMS global calcula cada 3 h; Open-Meteo interpola para dar un valor por hora.
- **Desde cuándo**: agosto de 2022. Es el primer dato que existe para el modelo global (lo dice la
  documentación de Open-Meteo y lo confirmamos al descargar: antes del 2022-08-03 19:00 todo sale vacío).
- **Punto descargado**: centro de Riobamba (−1.6636, −78.6546), hora de Ecuador (`America/Guayaquil`).
- **Licencia**: CC-BY 4.0. Hay que citar "Open-Meteo / Copernicus CAMS" donde se usen.

Por eso el ejercicio enseña el **método** (limpiar, explorar, comparar contra un baseline). No
reemplaza a una red de monitoreo con sensores.

## 3. Diccionario de columnas

| Columna | Unidad | Qué significa |
|---|---|---|
| `time` | fecha y hora | Inicio de la hora, en hora local de Ecuador (UTC−5). `2024-03-10T14:00` = de 14:00 a 15:00 del 10 de marzo de 2024. |
| `pm2_5` | µg/m³ | **Material particulado fino**: partículas de menos de 2,5 micras (unas 30 veces más finas que un cabello). Entran hasta los pulmones y la sangre. Vienen del tráfico diésel, de quemas, de la industria y del polvo volcánico. Es el contaminante que más daña la salud. La OMS recomienda que la media de 24 h no pase de 15 µg/m³. |
| `pm10` | µg/m³ | **Material particulado grueso**: partículas de menos de 10 micras (polvo, ceniza, polen). Incluye al PM2.5. |
| `ozone` | µg/m³ | **Ozono a nivel del suelo (O₃)**. No lo emite nadie directamente: se forma cuando el sol actúa sobre otros gases. Irrita los ojos y las vías respiratorias y sube en las horas de sol. |
| `nitrogen_dioxide` | µg/m³ | **Dióxido de nitrógeno (NO₂)**: gas de la combustión, sobre todo de los motores. Es un buen indicador del tráfico. |
| `carbon_monoxide` | µg/m³ | **Monóxido de carbono (CO)**: gas de la combustión incompleta. Se descarga como contexto; no se usa en el modelo. |
| `us_aqi` | índice 0–500 | **Índice de calidad del aire de EE. UU. (AQI)**. Resume todos los contaminantes en un número: 0–50 buena, 51–100 moderada, 101–150 dañina para grupos sensibles, 151–200 dañina, 201–300 muy dañina, 301+ peligrosa. Es el número grande de la pantalla Aire. Como usa promedios de 24 h, sus primeras 24 filas salen vacías. |
| `uv_index` | índice 0–20 | **Índice UV** con las nubes que pronosticó el modelo. 0–2 bajo, 3–5 moderado, 6–7 alto, 8–10 muy alto, 11+ extremo. De noche es 0. |
| `uv_index_clear_sky` | índice 0–20 | **Índice UV si el cielo estuviera despejado.** Es el máximo posible para esa hora. A 2 750 m de altura y sobre el ecuador pasa de 15 casi todos los días. |

## 4. Limpieza (`cleaning.py`)

Antes de usar un dataset hay que revisarlo. La función `clean()` hace, en orden:

1. **Fechas como índice**: convierte `time` de texto a fecha y la usa como "llave" de cada fila.
2. **Duplicados**: si la misma hora aparece dos veces (pasa al juntar tramos), se queda con una.
3. **Bordes vacíos**: quita las filas sin ningún dato del principio y del final.
4. **Una fila por hora**: si faltara una hora completa, la crea vacía. Así los huecos se ven.
5. **Valores imposibles → vacío**: negativos o por encima de un máximo físico (ej. UV > 25).
6. **Huecos cortos** (≤ 3 h): se rellenan con una línea recta entre el valor anterior y el siguiente.
   Los huecos largos **se dejan vacíos**: inventar días enteros falsearía el modelo.

Resultado con los datos descargados (ver `metrics.json → limpieza`): 37 968 filas, 0 duplicados,
25 valores de NO₂ negativos (marcados como imposibles y rellenados por ser huecos cortos), y las
24 primeras horas de `us_aqi` vacías por lo explicado arriba.

## 5. Exploración (`figures/`)

| Gráfico | Qué muestra |
|---|---|
| `01_serie_diaria.png` | UV máximo y PM2.5 promedio de cada día, de 2022 a hoy. |
| `02_ciclo_diario.png` | Cómo cambian UV y PM2.5 a lo largo del día (mediana y el 50 % central de los días). |
| `03_por_mes.png` | Promedio por mes del año. |
| `04_mae_comparacion.png` | Error de cada método en el año de prueba (menos es mejor). |
| `05_semana_ejemplo.png` | Última semana: valor CAMS vs. persistencia vs. modelo. |

Lo que se ve:

- **UV**: sube desde las 7 h, tiene su pico entre las 11 y las 12 h (mediana ≈ 7,6, pero en 1 de
  cada 4 días pasa de 10) y es 0 desde las 18 h. La banda es ancha a mediodía: **las nubes** deciden
  si el día es "alto" o "extremo".
- **PM2.5**: más alto de noche y de madrugada (aire frío y quieto que atrapa el humo cerca del suelo)
  y más bajo de 10 a 17 h, cuando el sol calienta el suelo y el aire se mezcla. **Ojo**: el salto
  brusco entre las 18 y las 19 h es, con toda probabilidad, un **artefacto del modelo CAMS** (que
  calcula cada 3 h y empalma corridas), no un cambio real tan repentino en la ciudad.

## 6. Modelo de pronóstico (`train.py`, `features.py`)

**Pregunta**: a medianoche, ¿qué valor tendrá cada una de las próximas 24 horas?
Solo se pueden usar datos hasta las 23:00 del día anterior (si no, el modelo "espiaría" el futuro;
hay una prueba que lo verifica).

**Métodos comparados** (en el último año, que el modelo nunca vio al entrenar):

- **Persistencia** ("mañana igual que hoy"): el valor de la misma hora del día anterior.
- **Climatología**: el promedio histórico de ese mes a esa hora.
- **Modelo**: `HistGradientBoostingRegressor` de scikit-learn (gradient boosting: muchos árboles
  de decisión pequeños, cada uno corrige los errores del anterior). Variables de entrada:
  hora, día de la semana, época del año, **altura del sol**, el valor de hace 1, 2 y 7 días a la
  misma hora, media y máximo del día anterior, y el último dato disponible. La función de pérdida
  (error cuadrático o absoluto) se elige con un año de **validación** anterior a la prueba.

**Métrica**: MAE (error absoluto medio). Es "en promedio, por cuánto me equivoco", en las unidades
de la variable. En UV se evalúa solo de 7 a 17 h: de noche es 0 y acertar eso no tiene mérito.

### Resultados (año de prueba: 2025-12-02 → 2026-12-01)

| Variable | Persistencia | Climatología | **Modelo** | Mejora vs. persistencia |
|---|---|---|---|---|
| UV (7–17 h) | 1,37 | 1,39 | **1,29** | 6 % |
| PM2.5 (todas las horas) | 3,72 µg/m³ | 3,73 µg/m³ | **2,60 µg/m³** | 30 % |

**Lectura honesta**:

- **UV**: el modelo gana, pero **por poco** (≈ 0,08 de índice). Las nubes de mañana no se pueden
  adivinar con datos de ayer: para eso hace falta un modelo meteorológico (como el propio CAMS). Un
  error de ±1,3 de índice puede cambiar la categoría (ej. "muy alto" ↔ "extremo"), así que en la app
  se usa el pronóstico de CAMS, no este modelo.
- **PM2.5**: la mejora es clara (30 %). Gran parte viene de que el modelo aprende el **ciclo del día**
  (incluido el salto de las 19 h, que es del propio CAMS) y lo combina con el nivel de los días
  anteriores. Ojo: está aprendiendo a imitar al modelo CAMS, no a sensores reales.
- Ningún resultado está validado contra mediciones en tierra. Con datos de una estación (por ejemplo,
  de la red municipal o de un sensor en el campus) este mismo código serviría para evaluarlo.

## 7. Cómo repetirlo o cambiarlo

- Otro rango de fechas: `download.py --start 2024-01-01 --end 2024-12-31`.
- Otra variable: agrégala a `TARGETS` en `train.py` (debe existir como columna del CSV).
- Todo es determinista (semilla fija 2841): al repetir `train.py` con el mismo CSV salen las mismas métricas.
