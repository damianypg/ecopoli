"""Pruebas de la limpieza y las features del histórico de aire y UV (ml/air_uv)."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "air_uv"))
from cleaning import (  # noqa: E402
    clean,
    drop_duplicates_sorted,
    fill_short_gaps,
    load_raw,
    mask_impossible,
    regularize_hourly,
    trim_empty_edges,
)
from features import FEATURES, make_features, persistence, solar_elevation  # noqa: E402


def hourly(values, start="2024-01-01 00:00", name="pm2_5"):
    idx = pd.date_range(start, periods=len(values), freq="h", name="time")
    return pd.DataFrame({name: values}, index=idx, dtype=float)


def test_load_raw_usa_time_como_indice(tmp_path):
    csv = tmp_path / "x.csv"
    csv.write_text("time,pm2_5\n2024-01-01T00:00,1.5\n2024-01-01T01:00,\n", encoding="utf-8")
    df = load_raw(csv)
    assert isinstance(df.index, pd.DatetimeIndex)
    assert df["pm2_5"].isna().sum() == 1


def test_load_raw_sin_columna_time(tmp_path):
    csv = tmp_path / "x.csv"
    csv.write_text("fecha,pm2_5\n2024-01-01,1\n", encoding="utf-8")
    with pytest.raises(ValueError):
        load_raw(csv)


def test_duplicados_y_orden():
    df = hourly([1, 2, 3])
    messy = pd.concat([df.iloc[[2]], df, df.iloc[[0]]])
    out = drop_duplicates_sorted(messy)
    assert list(out["pm2_5"]) == [1, 2, 3]
    assert out.index.is_monotonic_increasing


def test_recorta_vacios_de_los_bordes_pero_no_del_medio():
    df = hourly([np.nan, np.nan, 1, np.nan, 2, np.nan])
    out = trim_empty_edges(df)
    assert len(out) == 3
    assert out["pm2_5"].isna().sum() == 1


def test_recorta_todo_vacio():
    assert trim_empty_edges(hourly([np.nan, np.nan])).empty


def test_regulariza_horas_faltantes():
    df = hourly([1, 2, 3, 4]).drop(index=pd.Timestamp("2024-01-01 02:00"))
    out = regularize_hourly(df)
    assert len(out) == 4
    assert np.isnan(out.loc["2024-01-01 02:00", "pm2_5"])


def test_marca_valores_imposibles():
    df = pd.concat([hourly([-1, 5, 5000]), hourly([3, 30, 2], name="uv_index")], axis=1)
    out, counts = mask_impossible(df)
    assert counts == {"pm2_5": 2, "uv_index": 1}
    assert out["pm2_5"].isna().tolist() == [True, False, True]
    assert out["uv_index"].isna().tolist() == [False, True, False]


def test_rellena_solo_huecos_cortos():
    s = hourly([0, np.nan, np.nan, 3, 4, np.nan, np.nan, np.nan, np.nan, 9])["pm2_5"]
    out = fill_short_gaps(s, max_gap=3)
    assert out.iloc[1] == pytest.approx(1) and out.iloc[2] == pytest.approx(2)
    assert out.iloc[5:9].isna().all()  # hueco de 4 h: se deja vacío


def test_no_rellena_bordes():
    s = hourly([np.nan, 1, 2, np.nan])["pm2_5"]
    out = fill_short_gaps(s)
    assert np.isnan(out.iloc[0]) and np.isnan(out.iloc[-1])


def test_clean_completo_e_informe():
    df = hourly([np.nan, 1, -5, 3, 4, np.nan])
    df = pd.concat([df, df.iloc[[1]]])  # duplicado
    out, report = clean(df)
    assert report["duplicados_quitados"] == 1
    assert report["valores_imposibles"]["pm2_5"] == 1
    assert report["huecos_rellenados"]["pm2_5"] == 1
    assert list(out["pm2_5"]) == [1, 2, 3, 4]


def test_features_sin_fuga_de_datos():
    # Serie = número de hora absoluta: así cada rezago se puede comprobar exactamente.
    n = 24 * 10
    s = hourly(np.arange(n))["pm2_5"]
    f = make_features(s)
    t = pd.Timestamp("2024-01-09 15:00")  # día D = 9, hora 15
    i = s.index.get_loc(t)
    assert f.loc[t, "lag24"] == i - 24
    assert f.loc[t, "lag168"] == i - 168
    d_minus_1 = s["2024-01-08"]
    assert f.loc[t, "prev_mean"] == pytest.approx(d_minus_1.mean())
    assert f.loc[t, "prev_max"] == d_minus_1.max()
    assert f.loc[t, "last_obs"] == s.loc["2024-01-08 23:00"]
    # Ninguna feature usa datos del mismo día D: todas son menores que el primer valor de D.
    first_of_day = s.loc["2024-01-09 00:00"]
    for col in ("lag24", "lag48", "lag168", "prev_mean", "prev_max", "last_obs"):
        assert f.loc["2024-01-09", col].max() < first_of_day
    assert set(FEATURES) <= set(f.columns)
    assert persistence(f).loc[t] == i - 24


def test_altura_del_sol_en_riobamba():
    idx = pd.date_range("2024-03-21 00:00", periods=24, freq="h")
    elev = solar_elevation(idx)
    assert elev[np.argmax(elev)] > 80  # equinoccio, casi en el ecuador: sol casi vertical
    assert idx[np.argmax(elev)].hour in (11, 12)  # mediodía solar ≈ 12:15 local
    assert elev[2] < 0 and elev[22] < 0  # de noche, bajo el horizonte
