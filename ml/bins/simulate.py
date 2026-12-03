"""Escenario SIMULADO del campus ESPOCH para probar el modelo de tachos.

Nada de esto es un relevamiento real: todo registro lleva simulated = true.

Qué se simula (un semestre de reportes):
  - Puntos de flujo: bares, bloques de aulas, biblioteca, canchas, paradas,
    parqueadero. Sus coordenadas son PLAUSIBLES dentro del polígono del campus,
    pero NO corresponden a edificios reales; los nombres son genéricos.
  - Reportes de basura: ~80 % concentrados alrededor de los puntos de flujo
    (nube gaussiana, cada tipo de lugar con su mezcla de residuos) y ~20 % de
    ruido repartido al azar por el campus.
  - Tachos existentes, a propósito con los problemas típicos:
      * bien ubicados (junto a un punto de flujo),
      * redundantes (dos o tres juntos en el mismo lugar),
      * mal ubicados (a 45–60 m del flujo, fuera de su alcance),
      * en lugares sin tránsito,
      * y puntos de flujo SIN ningún tacho cerca.
  - Sitios candidatos: lugares donde se podría poner un tacho (alrededor de los
    puntos de flujo, como los anotaría el equipo en el recorrido, más otros al
    azar). Un 10 % de los aleatorios se marca como no factible.

Es determinista: la misma semilla da exactamente el mismo escenario.

Uso:
  .venv/bin/python ml/bins/simulate.py      # escribe output/escenario-simulado.csv
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from load import CAMPUS, Dataset, normalize, point_in_polygon, to_latlon, to_utm, write_csv

SEED = 2841  # NTE INEN 2841
N_REPORTS = 240
NOISE_SHARE = 0.20
SEMESTER_START = datetime(2026, 4, 6, 7, 0, tzinfo=timezone.utc)
SEMESTER_DAYS = 144  # abril–agosto 2026
OUT_DIR = Path(__file__).resolve().parent / "output"

# Mezcla de residuos y cantidad por tipo de lugar (proporciones, suman 1).
MIX = {
    "bar":         {"organicos": 0.35, "reciclables": 0.35, "no_reciclables": 0.30},
    "aulas":       {"reciclables": 0.50, "no_reciclables": 0.40, "organicos": 0.10},
    "biblioteca":  {"reciclables": 0.60, "no_reciclables": 0.40},
    "parada":      {"no_reciclables": 0.60, "reciclables": 0.30, "organicos": 0.10},
    "canchas":     {"reciclables": 0.60, "no_reciclables": 0.30, "organicos": 0.10},
    "parqueadero": {"no_reciclables": 0.60, "reciclables": 0.30, "peligrosos": 0.05, "especiales": 0.05},
    "ruido":       {"no_reciclables": 0.40, "reciclables": 0.35, "organicos": 0.15, "peligrosos": 0.05, "especiales": 0.05},
}
QUANTITY_MIX = {
    "bar": [0.30, 0.40, 0.30],
    "default": [0.50, 0.35, 0.15],
    "ruido": [0.70, 0.25, 0.05],
}

# Puntos de flujo simulados: (nombre, tipo, lat, lon, intensidad relativa, dispersión en m).
FLOW_POINTS = [
    ("Bar A (simulado)", "bar", -1.6505, -78.6845, 1.00, 12),
    ("Bloque de aulas 1 (simulado)", "aulas", -1.6490, -78.6850, 0.70, 15),
    ("Canchas deportivas (simulado)", "canchas", -1.6525, -78.6815, 0.55, 22),
    ("Biblioteca (simulado)", "biblioteca", -1.6535, -78.6805, 0.35, 12),
    ("Bar B (simulado)", "bar", -1.6545, -78.6785, 0.80, 12),
    ("Bloque de aulas 2 (simulado)", "aulas", -1.6560, -78.6765, 0.60, 15),
    ("Bloque de aulas 3 (simulado)", "aulas", -1.6580, -78.6775, 0.55, 15),
    ("Patio de comidas C (simulado)", "bar", -1.6570, -78.6745, 0.75, 14),
    ("Parada de bus (simulado)", "parada", -1.6600, -78.6785, 0.60, 10),
    ("Coliseo (simulado)", "canchas", -1.6590, -78.6760, 0.40, 18),
    ("Parqueadero (simulado)", "parqueadero", -1.6515, -78.6825, 0.15, 20),
]

# Tachos existentes. Cada uno: (punto de flujo o None, distancia m, rumbo °, categoría, rol).
# "rol" solo documenta la intención del escenario; el modelo NO lo ve.
EXISTING_BINS = [
    ("Bar A (simulado)", 6, 30, "no_reciclables", "bien ubicado"),
    ("Bar A (simulado)", 12, 150, "reciclables", "redundante"),
    ("Bar A (simulado)", 14, 260, "no_reciclables", "redundante"),
    ("Bloque de aulas 1 (simulado)", 5, 90, "reciclables", "bien ubicado"),
    ("Bloque de aulas 1 (simulado)", 11, 200, "no_reciclables", "redundante"),
    ("Biblioteca (simulado)", 6, 0, "reciclables", "bien ubicado"),
    ("Bar B (simulado)", 5, 120, "reciclables", "bien ubicado (color por revisar)"),
    ("Bar B (simulado)", 13, 300, "reciclables", "redundante"),
    ("Bloque de aulas 2 (simulado)", 7, 45, "no_reciclables", "bien ubicado"),
    ("Canchas deportivas (simulado)", 55, 210, "no_reciclables", "mal ubicado"),
    ("Bloque de aulas 3 (simulado)", 48, 330, "no_reciclables", "mal ubicado"),
] + [(None, 0, 0, cat, "sin tránsito") for cat in
     ["no_reciclables", "reciclables", "no_reciclables", "organicos", "reciclables", "no_reciclables", "peligrosos", "no_reciclables", "reciclables"]]

N_RANDOM_CANDIDATES = 25
CANDIDATE_RING = [(5, 0), (20, 0), (20, 90), (20, 180), (20, 270)]  # (distancia m, rumbo °) alrededor de cada flujo


def _uid(rng: np.random.Generator) -> str:
    return str(uuid.UUID(bytes=rng.bytes(16), version=4))


def _offset(lat: float, lon: float, dist_m: float, bearing_deg: float) -> tuple[float, float]:
    x, y = to_utm(lat, lon)
    b = np.radians(bearing_deg)
    la, lo = to_latlon(x + dist_m * np.sin(b), y + dist_m * np.cos(b))
    return float(la), float(lo)


def _random_point(rng: np.random.Generator) -> tuple[float, float]:
    poly = CAMPUS["polygon"]
    lons = [p[0] for p in poly]
    lats = [p[1] for p in poly]
    while True:
        lat, lon = rng.uniform(min(lats), max(lats)), rng.uniform(min(lons), max(lons))
        if point_in_polygon(lat, lon):
            return lat, lon


def _near(rng: np.random.Generator, lat: float, lon: float, sigma_m: float) -> tuple[float, float]:
    x0, y0 = to_utm(lat, lon)
    for _ in range(100):
        dx, dy = rng.normal(0, sigma_m, 2)
        la, lo = to_latlon(x0 + dx, y0 + dy)
        if point_in_polygon(float(la), float(lo)):
            return float(la), float(lo)
    return lat, lon


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _far_from_flow(lat: float, lon: float, min_m: float = 120) -> bool:
    x, y = to_utm(lat, lon)
    for _, _, fl, fo, _, _ in FLOW_POINTS:
        fx, fy = to_utm(fl, fo)
        if np.hypot(x - fx, y - fy) < min_m:
            return False
    return True


def flow_points_frame() -> pd.DataFrame:
    df = pd.DataFrame(FLOW_POINTS, columns=["name", "kind", "lat", "lon", "intensity", "sigma_m"])
    df["simulated"] = True
    return df


def simulate(seed: int = SEED, n_reports: int = N_REPORTS) -> Dataset:
    rng = np.random.default_rng(seed)
    flows = flow_points_frame()
    for _, f in flows.iterrows():
        assert point_in_polygon(f["lat"], f["lon"]), f"{f['name']} quedó fuera del campus"

    # --- Reportes ---------------------------------------------------------
    reports = []
    n_noise = int(round(n_reports * NOISE_SHARE))
    probs = flows["intensity"].to_numpy() / flows["intensity"].sum()
    for i in range(n_reports):
        if i < n_reports - n_noise:
            f = flows.iloc[rng.choice(len(flows), p=probs)]
            lat, lon = _near(rng, f["lat"], f["lon"], f["sigma_m"])
            kind = f["kind"]
        else:
            lat, lon = _random_point(rng)
            kind = "ruido"
        mix = MIX[kind]
        qmix = QUANTITY_MIX.get(kind, QUANTITY_MIX["default"])
        when = SEMESTER_START + timedelta(days=int(rng.integers(0, SEMESTER_DAYS)), minutes=int(rng.integers(0, 600)))
        reports.append({
            "id": _uid(rng), "lat": round(lat, 6), "lon": round(lon, 6),
            "waste_type": str(rng.choice(list(mix), p=list(mix.values()))),
            "quantity": str(rng.choice(["poca", "media", "mucha"], p=qmix)),
            "source": str(rng.choice(["recorrido", "app"], p=[0.6, 0.4])),
            "created_at": _iso(when), "simulated": True,
        })

    # --- Tachos existentes ------------------------------------------------
    by_name = flows.set_index("name")
    bins = []
    for flow, dist, bearing, cat, role in EXISTING_BINS:
        if flow is None:
            while True:
                lat, lon = _random_point(rng)
                if _far_from_flow(lat, lon):
                    break
        else:
            f = by_name.loc[flow]
            lat, lon = _offset(f["lat"], f["lon"], dist, bearing)
        bins.append({
            "id": _uid(rng), "lat": round(lat, 6), "lon": round(lon, 6), "category": cat,
            "capacity_l": int(rng.choice([60, 80, 120, 240])),
            "condition": str(rng.choice(["bueno", "danado", "sin_tapa"], p=[0.7, 0.15, 0.15])),
            "fill_level": str(rng.choice(["vacio", "medio", "lleno", "desbordado"], p=[0.25, 0.4, 0.25, 0.1])),
            "litter_around": str(rng.choice(["ninguna", "poca", "mucha"], p=[0.5, 0.4, 0.1])),
            "notes": f"Dato simulado ({role}).",
            "recorded_at": _iso(SEMESTER_START + timedelta(days=int(rng.integers(0, 14)))),
            "campus_zone": campus_zone(lat, lon),
            "simulated": True,
        })

    # --- Sitios candidatos ------------------------------------------------
    cands = []
    for _, f in flows.iterrows():
        rot = float(rng.uniform(0, 90))
        for k, (dist, bearing) in enumerate(CANDIDATE_RING):
            lat, lon = _offset(f["lat"], f["lon"], dist, bearing + rot)
            if not point_in_polygon(lat, lon):
                continue
            cands.append({
                "id": _uid(rng), "lat": round(lat, 6), "lon": round(lon, 6),
                "description": f"Junto a {f['name'].replace(' (simulado)', '')} · sitio {k + 1} (simulado)",
                "feasible": True, "simulated": True,
            })
    for i in range(N_RANDOM_CANDIDATES):
        lat, lon = _random_point(rng)
        cands.append({
            "id": _uid(rng), "lat": round(lat, 6), "lon": round(lon, 6),
            "description": f"Sitio libre {i + 1} · {campus_zone(lat, lon)} (simulado)",
            "feasible": bool(rng.random() > 0.10), "simulated": True,
        })

    ds = normalize(reports, bins, cands, source="Escenario simulado (simulate.py)", simulated_default=True)
    ds.flow_points = flows
    return ds


def campus_zone(lat: float, lon: float) -> str:
    """División geométrica simple, igual a CAMPUS_ZONES de config/campus.ts."""
    if lon < -78.682:
        return "Noroeste"
    if lat < -1.6585:
        return "Sur"
    if lon > -78.6765:
        return "Sureste"
    return "Centro"


def main() -> None:
    ds = simulate()
    path = OUT_DIR / "escenario-simulado.csv"
    write_csv(ds, path)
    print(f"Escenario SIMULADO: {len(ds.reports)} reportes, {len(ds.bins)} tachos, "
          f"{len(ds.candidates)} candidatos → {path.relative_to(Path.cwd()) if path.is_relative_to(Path.cwd()) else path}")


if __name__ == "__main__":
    main()
