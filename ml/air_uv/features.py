"""Variables (features) para pronosticar las próximas 24 h.

Planteamiento: cada noche, a las 00:00 del día D, se pronostican las 24 horas de D
usando solo datos hasta las 23:00 del día anterior (D-1). Por eso todas las features
miran al menos al día anterior completo: así no se "espía" el futuro (fuga de datos).

Features por hora objetivo t (día D, hora h):
  hour, dow, doy_sin, doy_cos  · calendario (cuándo es)
  sun_elev                     · altura del sol en grados (astronomía, se conoce de antemano)
  lag24, lag48, lag168         · el valor a la misma hora hace 1, 2 y 7 días
  prev_mean, prev_max          · media y máximo del día anterior
  last_obs                     · último dato disponible (23:00 de D-1)
"""

from __future__ import annotations

import numpy as np
import pandas as pd

RIOBAMBA_LAT = -1.6636
RIOBAMBA_LON = -78.6546
UTC_OFFSET_H = -5  # Ecuador continental, sin horario de verano

FEATURES = [
    "hour",
    "dow",
    "doy_sin",
    "doy_cos",
    "sun_elev",
    "lag24",
    "lag48",
    "lag168",
    "prev_mean",
    "prev_max",
    "last_obs",
]


def solar_elevation(index: pd.DatetimeIndex, lat: float = RIOBAMBA_LAT, lon: float = RIOBAMBA_LON) -> np.ndarray:
    """Altura del sol (grados) en el centro de cada hora local. Fórmula aproximada (NOAA, ±1°)."""
    t = index + pd.Timedelta(minutes=30)  # el dato horario representa la hora completa
    doy = t.day_of_year.to_numpy()
    hour_local = t.hour.to_numpy() + t.minute.to_numpy() / 60
    gamma = 2 * np.pi / 365 * (doy - 1 + (hour_local - 12) / 24)
    decl = (
        0.006918
        - 0.399912 * np.cos(gamma)
        + 0.070257 * np.sin(gamma)
        - 0.006758 * np.cos(2 * gamma)
        + 0.000907 * np.sin(2 * gamma)
        - 0.002697 * np.cos(3 * gamma)
        + 0.00148 * np.sin(3 * gamma)
    )
    eqtime = 229.18 * (
        0.000075
        + 0.001868 * np.cos(gamma)
        - 0.032077 * np.sin(gamma)
        - 0.014615 * np.cos(2 * gamma)
        - 0.040849 * np.sin(2 * gamma)
    )
    true_solar_min = hour_local * 60 + eqtime + 4 * lon - 60 * UTC_OFFSET_H
    hour_angle = np.radians(true_solar_min / 4 - 180)
    lat_r = np.radians(lat)
    cos_zen = np.sin(lat_r) * np.sin(decl) + np.cos(lat_r) * np.cos(decl) * np.cos(hour_angle)
    return 90 - np.degrees(np.arccos(np.clip(cos_zen, -1, 1)))


def make_features(series: pd.Series) -> pd.DataFrame:
    """Tabla de features + columna `y` (objetivo) para una serie horaria regular."""
    s = series.asfreq("h")
    idx = s.index
    df = pd.DataFrame(index=idx)
    df["hour"] = idx.hour
    df["dow"] = idx.day_of_week
    doy = idx.day_of_year
    df["doy_sin"] = np.sin(2 * np.pi * doy / 365.25)
    df["doy_cos"] = np.cos(2 * np.pi * doy / 365.25)
    df["sun_elev"] = solar_elevation(idx)
    df["lag24"] = s.shift(24)
    df["lag48"] = s.shift(48)
    df["lag168"] = s.shift(168)

    day = idx.normalize()
    daily = s.groupby(day).agg(["mean", "max", "last"])
    prev = daily.shift(1, freq="D")  # estadísticos del día anterior, indexados por el día D
    df["prev_mean"] = prev["mean"].reindex(day).to_numpy()
    df["prev_max"] = prev["max"].reindex(day).to_numpy()
    df["last_obs"] = prev["last"].reindex(day).to_numpy()
    df["y"] = s
    return df


def persistence(features: pd.DataFrame) -> pd.Series:
    """Baseline "mañana igual que hoy": misma hora del día anterior."""
    return features["lag24"]


def climatology_fit(train: pd.DataFrame) -> pd.Series:
    """Media del objetivo por (mes, hora) en entrenamiento."""
    return train.groupby([train.index.month, train.index.hour])["y"].mean()


def climatology_predict(table: pd.Series, index: pd.DatetimeIndex) -> np.ndarray:
    keys = list(zip(index.month, index.hour))
    return np.array([table.get(k, np.nan) for k in keys])
