"""Genera los datos SIMULADOS del campus ESPOCH para la app.

Toma el escenario de ml/bins/simulate.py (el mismo que usa el modelo de tachos),
así el mapa de la app muestra exactamente los reportes y tachos con los que se
calculó la recomendación (public/data/tachos-resultado.json).

Salidas:
  - lib/data/seed/campus-simulado.json  (lo usa LocalStore en la app)
  - supabase/seed.sql                   (para cargar lo mismo en Supabase)

Todo registro lleva simulated = true. No son datos relevados en campo.

Uso (desde la raíz del proyecto):
  .venv/bin/python ml/bins/generate_seed.py
  .venv/bin/python ml/bins/report.py        # recalcula la recomendación
Es determinista (semilla fija), así que volver a correrlo da el mismo resultado.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from load import CAMPUS, TACHOS, point_in_polygon  # noqa: E402,F401  (point_in_polygon lo usan los tests)
from simulate import SEED, campus_zone, simulate  # noqa: E402,F401

ROOT = Path(__file__).resolve().parents[2]
# Fecha de referencia fija para que el archivo no cambie en cada corrida.
REF_DATE = datetime(2026, 12, 1, 17, 0, tzinfo=timezone.utc)


def iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _none(v):
    return None if v is None or (isinstance(v, float) and v != v) else v


def app_rows(seed: int = SEED) -> tuple[list[dict], list[dict], list[dict]]:
    """Escenario simulado → filas con el formato de lib/data/types.ts."""
    ds = simulate(seed)
    bins = [
        {
            "id": b.id,
            "location": {"lat": b.lat, "lon": b.lon},
            "color": b.color,
            "category": b.category,
            "capacityL": int(b.capacity_l) if _none(b.capacity_l) is not None else None,
            "condition": b.condition,
            "fillLevel": _none(b.fill_level),
            "litterAround": _none(b.litter_around),
            "photoUrl": None,
            "notes": "Dato simulado para la demo.",
            "recordedBy": "simulación",
            "recordedAt": b.recorded_at,
            "campusZone": b.campus_zone,
            "simulated": True,
        }
        for b in ds.bins.itertuples()
    ]
    reports = [
        {
            "id": r.id,
            "location": {"lat": r.lat, "lon": r.lon},
            "wasteType": r.waste_type,
            "quantity": r.quantity,
            "photoUrl": None,
            "source": r.source,
            "createdAt": r.created_at,
            "simulated": True,
        }
        for r in ds.reports.itertuples()
    ]
    sites = [
        {
            "id": c.id,
            "location": {"lat": c.lat, "lon": c.lon},
            "description": c.description,
            "feasible": bool(c.feasible),
            "simulated": True,
        }
        for c in ds.candidates.itertuples()
    ]
    return bins, reports, sites


def sql_str(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def point_sql(loc: dict) -> str:
    return f"extensions.st_setsrid(extensions.st_makepoint({loc['lon']}, {loc['lat']}), 4326)::extensions.geography"


def to_sql(bins: list[dict], reports: list[dict], sites: list[dict]) -> str:
    out = [
        "-- EcoPoli · datos SIMULADOS del campus ESPOCH (generado por ml/bins/generate_seed.py).",
        "-- No editar a mano. Todos los registros llevan simulated = true.",
        "",
        "insert into public.bins (id, location, color, category, capacity_l, condition, fill_level,",
        "  litter_around, photo_url, notes, recorded_by, recorded_at, campus_zone, simulated) values",
    ]
    rows = [
        f"  ({sql_str(b['id'])}, {point_sql(b['location'])}, {sql_str(b['color'])}, {sql_str(b['category'])}, "
        f"{b['capacityL']}, {sql_str(b['condition'])}, {sql_str(b['fillLevel'])}, {sql_str(b['litterAround'])}, "
        f"null, {sql_str(b['notes'])}, {sql_str(b['recordedBy'])}, {sql_str(b['recordedAt'])}, "
        f"{sql_str(b['campusZone'])}, true)"
        for b in bins
    ]
    out.append(",\n".join(rows) + "\non conflict (id) do nothing;\n")
    out.append("insert into public.litter_reports (id, location, waste_type, quantity, photo_url, source, created_at, simulated) values")
    rows = [
        f"  ({sql_str(r['id'])}, {point_sql(r['location'])}, {sql_str(r['wasteType'])}, {sql_str(r['quantity'])}, "
        f"null, {sql_str(r['source'])}, {sql_str(r['createdAt'])}, true)"
        for r in reports
    ]
    out.append(",\n".join(rows) + "\non conflict (id) do nothing;\n")
    out.append("insert into public.candidate_sites (id, location, description, feasible, simulated) values")
    rows = [
        f"  ({sql_str(s['id'])}, {point_sql(s['location'])}, {sql_str(s['description'])}, {sql_str(s['feasible'])}, true)"
        for s in sites
    ]
    out.append(",\n".join(rows) + "\non conflict (id) do nothing;\n")
    return "\n".join(out)


def main() -> None:
    bins, reports, sites = app_rows()
    seed = {
        "_nota": "DATOS SIMULADOS para la demo de EcoPoli. No son relevamientos reales del campus. "
        "Generado por ml/bins/generate_seed.py a partir de ml/bins/simulate.py.",
        "generatedAt": iso(REF_DATE),
        "bins": bins,
        "litterReports": reports,
        "candidateSites": sites,
    }
    json_path = ROOT / "lib/data/seed/campus-simulado.json"
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json.dumps(seed, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    sql_path = ROOT / "supabase/seed.sql"
    sql_path.write_text(to_sql(bins, reports, sites), encoding="utf-8")
    print(f"{len(bins)} tachos, {len(reports)} reportes, {len(sites)} sitios → {json_path.relative_to(ROOT)}, {sql_path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
