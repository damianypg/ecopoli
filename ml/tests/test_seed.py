"""Verifica la semilla simulada de la app (ml/bins/generate_seed.py)."""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("generate_seed", ROOT / "ml/bins/generate_seed.py")
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)


def load_seed():
    return json.loads((ROOT / "lib/data/seed/campus-simulado.json").read_text(encoding="utf-8"))


def test_semilla_simulada_dentro_del_campus():
    seed = load_seed()
    poly = gen.CAMPUS["polygon"]
    rows = seed["bins"] + seed["litterReports"] + seed["candidateSites"]
    assert len(seed["bins"]) == 20 and len(seed["litterReports"]) == 240
    for r in rows:
        assert r["simulated"] is True
        assert gen.point_in_polygon(r["location"]["lat"], r["location"]["lon"], poly)


def test_generador_determinista_y_al_dia():
    """La semilla guardada es la que sale del escenario actual (si falla: correr generate_seed.py)."""
    bins, reports, sites = gen.app_rows()
    seed = load_seed()
    assert bins == seed["bins"]
    assert reports == seed["litterReports"]
    assert sites == seed["candidateSites"]
    assert gen.app_rows()[0] == bins


def test_resultado_publico_usa_los_mismos_tachos():
    """public/data/tachos-resultado.json se calculó con la misma semilla (si falla: correr report.py)."""
    result = json.loads((ROOT / "public/data/tachos-resultado.json").read_text(encoding="utf-8"))
    seed_bins = {b["id"] for b in load_seed()["bins"]}
    assert result["simulated"] is True
    referenced = {r["binId"] for r in result["recommended"] if r["binId"]} | {b["binId"] for b in result["surplus"]}
    assert referenced and referenced <= seed_bins
    assert result["summary"]["existingBins"] == len(seed_bins)
