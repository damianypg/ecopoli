"""Exploración y modelo de pronóstico de UV y PM2.5 para las próximas 24 h (Riobamba).

Uso (desde la raíz, después de download.py):
    .venv/bin/python ml/air_uv/train.py

Qué hace:
  1. Limpia el CSV (cleaning.py) e imprime un informe.
  2. Exploración: guarda gráficos PNG en ml/air_uv/figures/.
  3. Para cada variable (uv_index, pm2_5) compara, en el último año (prueba):
       - Persistencia: "mañana igual que hoy" (misma hora del día anterior).
       - Climatología: promedio histórico de ese mes y esa hora.
       - Modelo: HistGradientBoostingRegressor (gradient boosting) con features de
         calendario, altura del sol y rezagos (features.py).
     Métrica: MAE (error absoluto medio), en las unidades de la variable.
  4. Guarda ml/air_uv/metrics.json.

Ojo: los "datos reales" aquí son el modelo CAMS archivado, no mediciones de una estación.
El ejercicio enseña el método; no reemplaza una red de monitoreo.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sklearn.ensemble import HistGradientBoostingRegressor  # noqa: E402
from sklearn.metrics import mean_absolute_error  # noqa: E402

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from cleaning import clean, load_raw  # noqa: E402
from features import FEATURES, climatology_fit, climatology_predict, make_features, persistence  # noqa: E402

DATA = HERE / "data" / "riobamba_aire_uv_horario.csv"
FIG = HERE / "figures"
METRICS = HERE / "metrics.json"
TEST_DAYS = 365
SEED = 2841

TARGETS = {
    "uv_index": {"nombre": "Índice UV", "unidad": "índice", "diurno": True},
    "pm2_5": {"nombre": "PM2.5", "unidad": "µg/m³", "diurno": False},
}

# Paleta validada para daltonismo (skill dataviz): verde · azul · naranja + tinta.
INK, MUTED, GRID = "#16181D", "#5E6168", "#E2E0DB"
C_MODEL, C_PERSIST, C_CLIM = "#2A8A5E", "#3B6FB6", "#D9622B"


def style(ax, title: str, ylabel: str):
    ax.set_title(title, loc="left", fontsize=11, color=INK, fontweight="bold")
    ax.set_ylabel(ylabel, color=MUTED, fontsize=9)
    ax.grid(axis="y", color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(GRID)
    ax.tick_params(colors=MUTED, labelsize=8)


def explore(df: pd.DataFrame):
    FIG.mkdir(exist_ok=True)
    daily_pm = df["pm2_5"].resample("D").mean()
    daily_uv = df["uv_index"].resample("D").max()

    fig, axes = plt.subplots(2, 1, figsize=(10, 6), sharex=True)
    axes[0].plot(daily_uv.index, daily_uv, color=C_MODEL, linewidth=1)
    style(axes[0], "Índice UV máximo de cada día", "índice UV")
    axes[1].plot(daily_pm.index, daily_pm, color=C_PERSIST, linewidth=1)
    style(axes[1], "PM2.5 promedio de cada día", "µg/m³")
    fig.suptitle("Riobamba · histórico CAMS (Open-Meteo)", x=0.01, ha="left", fontsize=12, color=INK)
    fig.tight_layout()
    fig.savefig(FIG / "01_serie_diaria.png", dpi=130)
    plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(10, 3.8))
    for ax, col, color, title, unit in [
        (axes[0], "uv_index", C_MODEL, "UV a lo largo del día", "índice UV"),
        (axes[1], "pm2_5", C_PERSIST, "PM2.5 a lo largo del día", "µg/m³"),
    ]:
        g = df[col].groupby(df.index.hour)
        q25, med, q75 = g.quantile(0.25), g.median(), g.quantile(0.75)
        ax.fill_between(med.index, q25, q75, color=color, alpha=0.18, linewidth=0, label="50 % central")
        ax.plot(med.index, med, color=color, linewidth=2, label="mediana")
        ax.set_xticks(range(0, 24, 3))
        ax.set_xlabel("hora local", color=MUTED, fontsize=9)
        style(ax, title, unit)
        ax.legend(frameon=False, fontsize=8)
    fig.tight_layout()
    fig.savefig(FIG / "02_ciclo_diario.png", dpi=130)
    plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(10, 3.8))
    months = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"]
    uv_m = df["uv_index"].resample("D").max().groupby(lambda d: d.month).mean()
    pm_m = df["pm2_5"].groupby(df.index.month).mean()
    axes[0].bar(uv_m.index, uv_m, color=C_MODEL, width=0.7)
    style(axes[0], "UV máximo diario promedio por mes", "índice UV")
    axes[1].bar(pm_m.index, pm_m, color=C_PERSIST, width=0.7)
    style(axes[1], "PM2.5 promedio por mes", "µg/m³")
    for ax in axes:
        ax.set_xticks(range(1, 13), months)
    fig.tight_layout()
    fig.savefig(FIG / "03_por_mes.png", dpi=130)
    plt.close(fig)


LOSSES = ("squared_error", "absolute_error")


def make_model(loss: str) -> HistGradientBoostingRegressor:
    # early_stopping=False: con >10 000 filas sklearn lo activa solo, con una validación
    # aleatoria; con pérdida absoluta y la mitad del UV en 0 (noche) se detenía en la
    # iteración 10 prediciendo 0 todo el día (ver README).
    return HistGradientBoostingRegressor(
        loss=loss,
        learning_rate=0.05,
        max_iter=400,
        max_leaf_nodes=31,
        min_samples_leaf=40,
        l2_regularization=1.0,
        early_stopping=False,
        random_state=SEED,
    )


def scored_hours(index: pd.DatetimeIndex, col: str) -> np.ndarray:
    """Horas que cuentan para la métrica principal: 7–17 h en UV (de noche es 0 trivial), todas en PM2.5."""
    if TARGETS[col]["diurno"]:
        return (index.hour >= 7) & (index.hour <= 17)
    return np.ones(len(index), dtype=bool)


def evaluate(df: pd.DataFrame, col: str) -> tuple[dict, pd.DataFrame]:
    feats = make_features(df[col])
    test_start = feats.index.max().normalize() - pd.Timedelta(days=TEST_DAYS - 1)
    data = feats.dropna(subset=FEATURES[5:] + ["y"])  # filas con todos los rezagos
    train = data[data.index < test_start]
    test = data[data.index >= test_start]

    # Elección de la función de pérdida con un año de VALIDACIÓN (el anterior a la prueba),
    # para no elegir mirando la prueba. Luego se reentrena con todo el entrenamiento.
    val_start = test_start - pd.Timedelta(days=TEST_DAYS)
    fit_part, val_part = train[train.index < val_start], train[train.index >= val_start]
    val_mask = scored_hours(val_part.index, col)
    val_scores = {}
    for loss in LOSSES:
        m = make_model(loss).fit(fit_part[FEATURES], fit_part["y"])
        p = np.clip(m.predict(val_part[FEATURES]), 0, None)
        val_scores[loss] = round(float(mean_absolute_error(val_part["y"][val_mask], p[val_mask])), 3)
    best_loss = min(val_scores, key=val_scores.get)
    model = make_model(best_loss).fit(train[FEATURES], train["y"])

    pred = pd.DataFrame(index=test.index)
    pred["real"] = test["y"]
    pred["persistencia"] = persistence(test)
    pred["climatologia"] = climatology_predict(climatology_fit(train), test.index)
    pred["modelo"] = np.clip(model.predict(test[FEATURES]), 0, None)

    def maes(frame: pd.DataFrame) -> dict:
        return {m: round(float(mean_absolute_error(frame["real"], frame[m])), 3) for m in ("persistencia", "climatologia", "modelo")}

    result = {
        "filas_entrenamiento": int(len(train)),
        "filas_prueba": int(len(test)),
        "entrenamiento": [train.index.min().isoformat(), train.index.max().isoformat()],
        "prueba": [test.index.min().isoformat(), test.index.max().isoformat()],
        "validacion": [val_part.index.min().isoformat(), val_part.index.max().isoformat()],
        "mae_validacion_por_perdida": val_scores,
        "perdida_elegida": best_loss,
        "mae_todas_las_horas": maes(pred),
    }
    if TARGETS[col]["diurno"]:
        day = pred[(pred.index.hour >= 7) & (pred.index.hour <= 17)]
        result["mae_horas_de_sol_7_17"] = maes(day)
    main = result.get("mae_horas_de_sol_7_17", result["mae_todas_las_horas"])
    best_baseline = min(main["persistencia"], main["climatologia"])
    result["mejora_vs_persistencia_pct"] = round(100 * (1 - main["modelo"] / main["persistencia"]), 1)
    result["mejora_vs_mejor_baseline_pct"] = round(100 * (1 - main["modelo"] / best_baseline), 1)
    result["modelo_gana_a_persistencia"] = bool(main["modelo"] < main["persistencia"])
    result["modelo_gana_a_ambos_baselines"] = bool(main["modelo"] < best_baseline)
    return result, pred


def plot_results(results: dict, preds: dict):
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.8))
    for ax, col in zip(axes, TARGETS):
        r = results[col]
        mae = r.get("mae_horas_de_sol_7_17", r["mae_todas_las_horas"])
        names = ["Persistencia", "Climatología", "Modelo"]
        vals = [mae["persistencia"], mae["climatologia"], mae["modelo"]]
        bars = ax.bar(names, vals, color=[C_PERSIST, C_CLIM, C_MODEL], width=0.6)
        for b, v in zip(bars, vals):
            ax.text(b.get_x() + b.get_width() / 2, v, f"{v:.2f}", ha="center", va="bottom", fontsize=9, color=INK)
        subt = " (7–17 h)" if "mae_horas_de_sol_7_17" in r else ""
        style(ax, f"Error medio (MAE) · {TARGETS[col]['nombre']}{subt}", TARGETS[col]["unidad"])
    fig.suptitle("Menos es mejor · último año como prueba", x=0.01, ha="left", fontsize=10, color=MUTED)
    fig.tight_layout()
    fig.savefig(FIG / "04_mae_comparacion.png", dpi=130)
    plt.close(fig)

    fig, axes = plt.subplots(2, 1, figsize=(10, 6), sharex=True)
    for ax, col in zip(axes, TARGETS):
        p = preds[col]
        week = p[p.index >= p.index.max().normalize() - pd.Timedelta(days=6)]
        ax.plot(week.index, week["real"], color=INK, linewidth=2, label="CAMS (referencia)")
        ax.plot(week.index, week["persistencia"], color=C_PERSIST, linewidth=1.5, linestyle="--", label="Persistencia")
        ax.plot(week.index, week["modelo"], color=C_MODEL, linewidth=1.5, label="Modelo")
        style(ax, f"{TARGETS[col]['nombre']} · última semana de prueba", TARGETS[col]["unidad"])
        ax.legend(frameon=False, fontsize=8, ncol=3, loc="upper left")
    fig.tight_layout()
    fig.savefig(FIG / "05_semana_ejemplo.png", dpi=130)
    plt.close(fig)


def main() -> int:
    if not DATA.exists():
        print("Falta el CSV. Ejecuta primero: .venv/bin/python ml/air_uv/download.py")
        return 1
    df, report = clean(load_raw(DATA))
    print("Limpieza:", json.dumps(report, ensure_ascii=False, indent=2))
    explore(df)

    results, preds = {}, {}
    for col in TARGETS:
        results[col], preds[col] = evaluate(df, col)
        print(col, json.dumps(results[col], ensure_ascii=False, indent=2))
    plot_results(results, preds)

    metrics = {
        "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "datos": "Open-Meteo Air Quality API (CAMS global), Riobamba, horario",
        "planteamiento": "Cada día a las 00:00 se pronostican sus 24 horas con datos hasta las 23:00 del día anterior.",
        "metrica": "MAE (error absoluto medio) en unidades de la variable",
        "modelo": "HistGradientBoostingRegressor (scikit-learn); pérdida elegida en validación (ver perdida_elegida)",
        "features": FEATURES,
        "limpieza": report,
        "resultados": results,
    }
    METRICS.write_text(json.dumps(metrics, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Métricas en {METRICS}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
