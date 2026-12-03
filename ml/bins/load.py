"""Carga de datos para el modelo de ubicación de tachos.

Tres fuentes posibles, todas devuelven un `Dataset` con tres tablas (pandas):

  - reports     reportes de basura acumulada (tabla litter_reports)
  - bins        tachos existentes (tabla bins)
  - candidates  sitios donde SÍ se puede poner un tacho (tabla candidate_sites)

Fuentes:
  1. CSV del recorrido del campus (`load_csv`): un solo archivo con una columna
     `registro` = tacho | reporte | candidato. Formato en ml/bins/README.md.
  2. GeoJSON (`load_geojson`): FeatureCollection de puntos con las mismas columnas
     en `properties`.
  3. Supabase (`load_supabase`): lee las tablas por la API REST si existen
     SUPABASE_URL (o NEXT_PUBLIC_SUPABASE_URL) y una clave en el entorno.

Las distancias se calculan en metros con coordenadas proyectadas UTM 17S
(EPSG:32717), que es la zona UTM de Riobamba. Columnas `x`, `y` en metros.
"""

from __future__ import annotations

import csv
import json
import os
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
CAMPUS = json.loads((ROOT / "ml/config/campus.json").read_text(encoding="utf-8"))
TACHOS = json.loads((ROOT / "ml/config/tachos.json").read_text(encoding="utf-8"))["categorias"]

UTM_EPSG = 32717  # WGS 84 / UTM zona 17S
_TO_UTM = Transformer.from_crs(4326, UTM_EPSG, always_xy=True)
_TO_WGS = Transformer.from_crs(UTM_EPSG, 4326, always_xy=True)

CATEGORIES = list(TACHOS)  # reciclables, organicos, no_reciclables, peligrosos, especiales
COLOR_TO_CATEGORY = {v["color"]: k for k, v in TACHOS.items()}
QUANTITIES = ["poca", "media", "mucha"]
# Peso de cada reporte según la cantidad de basura vista. "mucha" pesa 4 y no 3
# porque un montón grande suele ser varias bolsas, no una y media. Ajustable.
QUANTITY_WEIGHTS = {"poca": 1, "media": 2, "mucha": 4}

REPORT_COLUMNS = ["id", "lat", "lon", "waste_type", "quantity", "source", "created_at", "simulated"]
BIN_COLUMNS = [
    "id", "lat", "lon", "color", "category", "capacity_l", "condition", "fill_level",
    "litter_around", "notes", "recorded_at", "campus_zone", "simulated",
]
CANDIDATE_COLUMNS = ["id", "lat", "lon", "description", "feasible", "simulated"]

# Columnas del CSV único del recorrido (orden recomendado). Ver README.md.
CSV_COLUMNS = [
    "registro", "id", "lat", "lon", "fecha",
    # reportes (litter_reports)
    "waste_type", "quantity", "source",
    # tachos (bins)
    "color", "category", "capacity_l", "condition", "fill_level", "litter_around", "campus_zone",
    # candidatos (candidate_sites)
    "description", "feasible",
    # comunes
    "notes", "simulated",
]


@dataclass
class Dataset:
    reports: pd.DataFrame
    bins: pd.DataFrame
    candidates: pd.DataFrame
    simulated: bool
    source: str
    warnings: list[str] = field(default_factory=list)
    # Solo en el escenario simulado: los puntos de flujo que generaron la basura.
    flow_points: pd.DataFrame | None = None


# ---------------------------------------------------------------------------
# Proyección
# ---------------------------------------------------------------------------

def to_utm(lat, lon) -> tuple[np.ndarray, np.ndarray]:
    """(lat, lon) en grados → (x, y) en metros, UTM 17S."""
    x, y = _TO_UTM.transform(np.asarray(lon, dtype=float), np.asarray(lat, dtype=float))
    return np.asarray(x, dtype=float), np.asarray(y, dtype=float)


def to_latlon(x, y) -> tuple[np.ndarray, np.ndarray]:
    lon, lat = _TO_WGS.transform(np.asarray(x, dtype=float), np.asarray(y, dtype=float))
    return np.asarray(lat, dtype=float), np.asarray(lon, dtype=float)


def add_xy(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    if len(df):
        df["x"], df["y"] = to_utm(df["lat"].to_numpy(), df["lon"].to_numpy())
    else:
        df["x"] = pd.Series(dtype=float)
        df["y"] = pd.Series(dtype=float)
    return df


def point_in_polygon(lat: float, lon: float, polygon: list[list[float]] | None = None) -> bool:
    """Ray casting con el polígono [lon, lat] del campus."""
    polygon = polygon or CAMPUS["polygon"]
    inside = False
    j = len(polygon) - 1
    for i in range(len(polygon)):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


# ---------------------------------------------------------------------------
# Normalización y validación
# ---------------------------------------------------------------------------

def _to_bool(v, default: bool) -> bool:
    if v is None or (isinstance(v, float) and np.isnan(v)) or v == "":
        return default
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    return str(v).strip().lower() in {"true", "1", "si", "sí", "s", "yes", "verdadero", "x"}


def _blank(v) -> bool:
    return v is None or (isinstance(v, float) and np.isnan(v)) or (isinstance(v, str) and v.strip() == "")


def _clean(v):
    return None if _blank(v) else (v.strip() if isinstance(v, str) else v)


def normalize(
    reports: list[dict], bins: list[dict], candidates: list[dict], *, source: str, simulated_default: bool = False
) -> Dataset:
    """Valida filas sueltas (dicts con nombres de columna de la base) y arma el Dataset.

    Las filas inválidas se descartan con un aviso; nunca se inventan valores.
    """
    notes: list[str] = []

    def coords(row: dict, what: str) -> tuple[float, float] | None:
        try:
            lat, lon = float(row["lat"]), float(row["lon"])
        except (KeyError, TypeError, ValueError):
            notes.append(f"{what} {row.get('id') or '?'}: lat/lon vacíos o inválidos, se descarta.")
            return None
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            notes.append(f"{what} {row.get('id') or '?'}: coordenadas fuera de rango, se descarta.")
            return None
        if not point_in_polygon(lat, lon):
            notes.append(f"{what} {row.get('id') or '?'}: está fuera del polígono del campus (se usa igual).")
        return lat, lon

    out_r = []
    for i, r in enumerate(reports):
        c = coords(r, "Reporte")
        if c is None:
            continue
        wt = _clean(r.get("waste_type"))
        if wt not in CATEGORIES:
            notes.append(f"Reporte {r.get('id') or i}: waste_type '{wt}' no válido → 'no_reciclables'.")
            wt = "no_reciclables"
        q = _clean(r.get("quantity"))
        if q not in QUANTITIES:
            notes.append(f"Reporte {r.get('id') or i}: quantity '{q}' no válida → 'media'.")
            q = "media"
        out_r.append({
            "id": str(_clean(r.get("id")) or f"r{i + 1}"),
            "lat": c[0], "lon": c[1], "waste_type": wt, "quantity": q,
            "source": _clean(r.get("source")) or "recorrido",
            "created_at": _clean(r.get("created_at")),
            "simulated": _to_bool(r.get("simulated"), simulated_default),
        })

    out_b = []
    for i, b in enumerate(bins):
        c = coords(b, "Tacho")
        if c is None:
            continue
        cat = _clean(b.get("category"))
        color = _clean(b.get("color"))
        if cat not in CATEGORIES and color in COLOR_TO_CATEGORY:
            cat = COLOR_TO_CATEGORY[color]
        if cat not in CATEGORIES:
            notes.append(f"Tacho {b.get('id') or i}: categoría/color desconocidos → 'no_reciclables'.")
            cat = "no_reciclables"
        cap = _clean(b.get("capacity_l"))
        out_b.append({
            "id": str(_clean(b.get("id")) or f"t{i + 1}"),
            "lat": c[0], "lon": c[1], "color": TACHOS[cat]["color"], "category": cat,
            "capacity_l": int(float(cap)) if cap is not None else None,
            "condition": _clean(b.get("condition")) or "bueno",
            "fill_level": _clean(b.get("fill_level")),
            "litter_around": _clean(b.get("litter_around")),
            "notes": _clean(b.get("notes")),
            "recorded_at": _clean(b.get("recorded_at")),
            "campus_zone": _clean(b.get("campus_zone")),
            "simulated": _to_bool(b.get("simulated"), simulated_default),
        })

    out_c = []
    for i, s in enumerate(candidates):
        c = coords(s, "Candidato")
        if c is None:
            continue
        out_c.append({
            "id": str(_clean(s.get("id")) or f"c{i + 1}"),
            "lat": c[0], "lon": c[1],
            "description": _clean(s.get("description")),
            "feasible": _to_bool(s.get("feasible"), True),
            "simulated": _to_bool(s.get("simulated"), simulated_default),
        })

    rdf = pd.DataFrame(out_r, columns=REPORT_COLUMNS)
    rdf["weight"] = rdf["quantity"].map(QUANTITY_WEIGHTS).astype(float)
    ds = Dataset(
        reports=add_xy(rdf),
        bins=add_xy(pd.DataFrame(out_b, columns=BIN_COLUMNS)),
        candidates=add_xy(pd.DataFrame(out_c, columns=CANDIDATE_COLUMNS)),
        simulated=False,
        source=source,
        warnings=notes,
    )
    flags = pd.concat([ds.reports["simulated"], ds.bins["simulated"], ds.candidates["simulated"]])
    ds.simulated = bool(len(flags)) and bool(flags.any())
    for col in ("id",):
        for name, df in (("reportes", ds.reports), ("tachos", ds.bins), ("candidatos", ds.candidates)):
            if df[col].duplicated().any():
                notes.append(f"Hay ids repetidos en {name}.")
    return ds


# ---------------------------------------------------------------------------
# CSV del recorrido
# ---------------------------------------------------------------------------

def _split_rows(rows: list[dict]) -> tuple[list[dict], list[dict], list[dict], list[str]]:
    reports, bins, cands, notes = [], [], [], []
    for i, row in enumerate(rows, start=2):  # fila 1 = encabezado
        row = {k.strip().lower(): v for k, v in row.items() if k is not None}
        if "fecha" in row:
            row.setdefault("created_at", row["fecha"])
            row.setdefault("recorded_at", row["fecha"])
        kind = (row.get("registro") or "").strip().lower()
        if kind in {"reporte", "basura", "litter_report"}:
            reports.append(row)
        elif kind in {"tacho", "bin"}:
            bins.append(row)
        elif kind in {"candidato", "sitio", "candidate_site"}:
            cands.append(row)
        else:
            notes.append(f"Fila {i}: registro '{kind}' desconocido (usa tacho, reporte o candidato), se ignora.")
    return reports, bins, cands, notes


def load_csv(path: str | Path) -> Dataset:
    path = Path(path)
    with path.open(encoding="utf-8-sig", newline="") as f:
        sample = f.read(4096)
        f.seek(0)
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        rows = list(csv.DictReader(f, dialect=dialect))
    reports, bins, cands, notes = _split_rows(rows)
    ds = normalize(reports, bins, cands, source=f"CSV {path.name}")
    ds.warnings[:0] = notes
    return ds


def load_geojson(path: str | Path) -> Dataset:
    path = Path(path)
    fc = json.loads(path.read_text(encoding="utf-8"))
    rows = []
    for feat in fc.get("features", []):
        geom = feat.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        lon, lat = geom["coordinates"][:2]
        rows.append({**(feat.get("properties") or {}), "lat": lat, "lon": lon})
    reports, bins, cands, notes = _split_rows(rows)
    ds = normalize(reports, bins, cands, source=f"GeoJSON {path.name}")
    ds.warnings[:0] = notes
    return ds


def write_csv(ds: Dataset, path: str | Path) -> None:
    """Escribe un Dataset con el formato del CSV del recorrido (útil como plantilla)."""
    rows = []
    for _, r in ds.reports.iterrows():
        rows.append({"registro": "reporte", "id": r["id"], "lat": r["lat"], "lon": r["lon"], "fecha": r["created_at"],
                     "waste_type": r["waste_type"], "quantity": r["quantity"], "source": r["source"],
                     "simulated": r["simulated"]})
    for _, b in ds.bins.iterrows():
        rows.append({"registro": "tacho", "id": b["id"], "lat": b["lat"], "lon": b["lon"], "fecha": b["recorded_at"],
                     "color": b["color"], "category": b["category"], "capacity_l": b["capacity_l"],
                     "condition": b["condition"], "fill_level": b["fill_level"], "litter_around": b["litter_around"],
                     "campus_zone": b["campus_zone"], "notes": b["notes"], "simulated": b["simulated"]})
    for _, c in ds.candidates.iterrows():
        rows.append({"registro": "candidato", "id": c["id"], "lat": c["lat"], "lon": c["lon"],
                     "description": c["description"], "feasible": c["feasible"], "simulated": c["simulated"]})
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        w.writeheader()
        for row in rows:
            w.writerow({k: ("" if _blank(row.get(k)) else row.get(k)) for k in CSV_COLUMNS})


# ---------------------------------------------------------------------------
# Supabase
# ---------------------------------------------------------------------------

def supabase_credentials() -> tuple[str, str] | None:
    """Lee la URL y la clave del entorno o de .env.local (sin imprimirlas)."""
    env = dict(os.environ)
    env_file = ROOT / ".env.local"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    url = env.get("SUPABASE_URL") or env.get("NEXT_PUBLIC_SUPABASE_URL")
    key = env.get("SUPABASE_SERVICE_ROLE_KEY") or env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") or env.get("SUPABASE_ANON_KEY")
    return (url.rstrip("/"), key) if url and key else None


def load_supabase(include_simulated: bool = True) -> Dataset:
    import requests

    creds = supabase_credentials()
    if creds is None:
        raise RuntimeError("Faltan SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL y una clave en el entorno o en .env.local.")
    url, key = creds
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    def fetch(table: str, cols: str) -> list[dict]:
        out, start, page = [], 0, 1000
        while True:
            resp = requests.get(
                f"{url}/rest/v1/{table}", params={"select": cols},
                headers={**headers, "Range": f"{start}-{start + page - 1}"}, timeout=30,
            )
            resp.raise_for_status()
            chunk = resp.json()
            out.extend(chunk)
            if len(chunk) < page:
                return out
            start += page

    # recorded_by no se pide: es un dato que solo ve el administrador y el modelo no lo usa.
    reports = fetch("litter_reports", "id,lat,lon,waste_type,quantity,source,created_at,simulated")
    bins = fetch("bins", "id,lat,lon,color,category,capacity_l,condition,fill_level,litter_around,notes,recorded_at,campus_zone,simulated")
    cands = fetch("candidate_sites", "id,lat,lon,description,feasible,simulated")
    if not include_simulated:
        reports, bins, cands = ([r for r in t if not r.get("simulated")] for t in (reports, bins, cands))
    return normalize(reports, bins, cands, source="Supabase")


def load_any(path: str | Path) -> Dataset:
    p = Path(path)
    if p.suffix.lower() in {".geojson", ".json"}:
        return load_geojson(p)
    if p.suffix.lower() in {".csv", ".tsv", ".txt"}:
        return load_csv(p)
    raise ValueError(f"Formato no reconocido: {p.suffix} (usa .csv o .geojson)")


if __name__ == "__main__":  # pragma: no cover
    import sys

    if len(sys.argv) < 2:
        print("Uso: .venv/bin/python ml/bins/load.py archivo.csv|archivo.geojson")
        raise SystemExit(1)
    d = load_any(sys.argv[1])
    print(f"{d.source}: {len(d.reports)} reportes, {len(d.bins)} tachos, {len(d.candidates)} candidatos")
    for w in d.warnings:
        print(" -", w)
