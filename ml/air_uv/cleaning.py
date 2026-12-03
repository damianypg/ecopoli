"""Limpieza del histórico horario de aire y UV (ver README.md de esta carpeta).

Pasos (función `clean`):
  1. Leer el CSV y usar la columna `time` como índice de fechas (hora de Ecuador).
  2. Ordenar y quitar horas duplicadas.
  3. Recortar las filas vacías del principio y del final (antes de que existan datos).
  4. Regularizar: una fila por cada hora, aunque falte el dato (así se ven los huecos).
  5. Valores imposibles → vacío (NaN): negativos o por encima de un máximo físico.
  6. Rellenar solo huecos cortos (≤ 3 h) interpolando en línea recta. Los huecos largos
     se dejan vacíos: inventar días enteros falsearía el modelo.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

# Máximos plausibles (por encima, el dato se considera un error).
PHYSICAL_MAX = {
    "pm2_5": 1000.0,  # µg/m³ (incendios extremos rondan cientos)
    "pm10": 2000.0,
    "ozone": 800.0,
    "nitrogen_dioxide": 1000.0,
    "carbon_monoxide": 50_000.0,
    "us_aqi": 500.0,
    "uv_index": 25.0,  # récord mundial medido ≈ 43 en Bolivia, pero CAMS no pasa de ~20
    "uv_index_clear_sky": 25.0,
}


def load_raw(path: str | Path) -> pd.DataFrame:
    df = pd.read_csv(path)
    if "time" not in df.columns:
        raise ValueError("El CSV debe tener una columna 'time'.")
    df["time"] = pd.to_datetime(df["time"])
    return df.set_index("time")


def drop_duplicates_sorted(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_index()
    return df[~df.index.duplicated(keep="first")]


def trim_empty_edges(df: pd.DataFrame) -> pd.DataFrame:
    """Quita filas sin ningún dato al principio y al final (no en el medio)."""
    has_data = df.notna().any(axis=1)
    if not has_data.any():
        return df.iloc[0:0]
    first, last = has_data.idxmax(), has_data[::-1].idxmax()
    return df.loc[first:last]


def regularize_hourly(df: pd.DataFrame) -> pd.DataFrame:
    """Una fila por hora entre la primera y la última; las horas que faltaban quedan en NaN."""
    if df.empty:
        return df
    full = pd.date_range(df.index.min(), df.index.max(), freq="h", name=df.index.name)
    return df.reindex(full)


def mask_impossible(df: pd.DataFrame, limits: dict[str, float] = PHYSICAL_MAX) -> tuple[pd.DataFrame, dict[str, int]]:
    """Negativos y valores sobre el máximo físico pasan a NaN. Devuelve cuántos se marcaron por columna."""
    df = df.copy()
    counts: dict[str, int] = {}
    for col in df.columns:
        if not pd.api.types.is_numeric_dtype(df[col]):
            continue
        bad = (df[col] < 0) | (df[col] > limits.get(col, np.inf))
        counts[col] = int(bad.sum())
        df.loc[bad, col] = np.nan
    return df, counts


def fill_short_gaps(series: pd.Series, max_gap: int = 3) -> pd.Series:
    """Interpola linealmente solo los huecos internos de `max_gap` horas o menos."""
    isna = series.isna()
    if not isna.any():
        return series
    run_id = (isna != isna.shift()).cumsum()
    run_len = isna.groupby(run_id).transform("sum")
    interpolated = series.interpolate(method="linear", limit_area="inside")
    fill_here = isna & (run_len <= max_gap)
    out = series.copy()
    out[fill_here] = interpolated[fill_here]
    return out


def clean(df: pd.DataFrame, max_gap: int = 3) -> tuple[pd.DataFrame, dict]:
    """Aplica todos los pasos. Devuelve (datos limpios, informe de lo que se hizo)."""
    report: dict = {"filas_originales": int(len(df))}
    df = drop_duplicates_sorted(df)
    report["duplicados_quitados"] = report["filas_originales"] - int(len(df))
    df = trim_empty_edges(df)
    df = regularize_hourly(df)
    report["horas_en_rango"] = int(len(df))
    df, impossible = mask_impossible(df)
    report["valores_imposibles"] = impossible
    before = df.isna().sum()
    df = df.apply(lambda s: fill_short_gaps(s, max_gap))
    after = df.isna().sum()
    report["huecos_rellenados"] = {c: int(before[c] - after[c]) for c in df.columns}
    report["faltantes_finales"] = {c: int(after[c]) for c in df.columns}
    if len(df):
        report["desde"] = df.index.min().isoformat()
        report["hasta"] = df.index.max().isoformat()
    return df, report
