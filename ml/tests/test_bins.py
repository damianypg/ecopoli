"""Pruebas del modelo de tachos con casos pequeños hechos a mano (respuesta conocida).

Los puntos se definen en metros (UTM 17S) alrededor del centro del campus y se
convierten a lat/lon, así cada caso se lee como un dibujo en papel cuadriculado.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ml" / "bins"))

from load import (  # noqa: E402
    CAMPUS, Dataset, load_csv, load_geojson, normalize, point_in_polygon, to_latlon, to_utm, write_csv,
)
from model import Params, coverage_matrix, k_distances, knee, max_cover, run, set_cover  # noqa: E402

X0, Y0 = (float(v) for v in to_utm(CAMPUS["center"]["lat"], CAMPUS["center"]["lon"]))


def ll(x: float, y: float) -> tuple[float, float]:
    lat, lon = to_latlon(X0 + x, Y0 + y)
    return float(lat), float(lon)


def group(cx, cy, n=5, quantity="media", waste="reciclables", spread=4.0, prefix="g"):
    """n reportes en una cruz pequeña alrededor de (cx, cy)."""
    offs = [(0, 0), (spread, 0), (-spread, 0), (0, spread), (0, -spread), (spread, spread), (-spread, -spread)]
    rows = []
    for k in range(n):
        dx, dy = offs[k % len(offs)]
        lat, lon = ll(cx + dx, cy + dy)
        rows.append({"id": f"{prefix}{cx}_{cy}_{k}", "lat": lat, "lon": lon, "waste_type": waste, "quantity": quantity})
    return rows


def site(x, y, sid):
    lat, lon = ll(x, y)
    return {"id": sid, "lat": lat, "lon": lon, "feasible": True}


def binrow(x, y, bid, category="no_reciclables"):
    lat, lon = ll(x, y)
    return {"id": bid, "lat": lat, "lon": lon, "category": category}


def dataset(reports, bins=(), cands=()) -> Dataset:
    return normalize(list(reports), list(bins), list(cands), source="prueba")


P = Params(eps_m=15, min_samples=6, zone_coverage=1.0)


# ---------------------------------------------------------------------------
# Proyección
# ---------------------------------------------------------------------------

def test_utm_da_metros():
    # 0.001° de latitud ≈ 110.6 m cerca del ecuador.
    x1, y1 = to_utm(-1.654, -78.68)
    x2, y2 = to_utm(-1.655, -78.68)
    assert abs(float(np.hypot(x2 - x1, y2 - y1)) - 110.6) < 0.5
    lat, lon = to_latlon(x1, y1)
    assert abs(float(lat) + 1.654) < 1e-9 and abs(float(lon) + 78.68) < 1e-9


# ---------------------------------------------------------------------------
# Casos de set covering con respuesta conocida
# ---------------------------------------------------------------------------

def test_tres_grupos_separados_tres_tachos():
    reports = group(0, 0) + group(200, 0) + group(0, 200)
    cands = [site(0, 0, "a"), site(200, 0, "b"), site(0, 200, "c"), site(100, 100, "lejos")]
    res = run(dataset(reports, cands=cands), P)
    assert res.summary["n_zones"] == 3
    assert res.summary["recommended"] == 3
    assert res.summary["new"] == 3
    assert res.summary["covered_after_pct"] == pytest.approx(100.0)
    assert set(res.plan["site_id"]) == {"a", "b", "c"}


def test_dos_grupos_cercanos_un_tacho_en_el_medio():
    # Grupos a 40 m: un sitio en el medio queda a 20 m de ambos (R = 30).
    reports = group(0, 0, spread=2) + group(40, 0, spread=2)
    cands = [site(0, 0, "izq"), site(40, 0, "der"), site(20, 0, "medio")]
    res = run(dataset(reports, cands=cands), Params(eps_m=5, min_samples=6, zone_coverage=1.0))
    assert res.summary["n_zones"] == 2
    assert res.summary["recommended"] == 1
    assert list(res.plan["site_id"]) == ["medio"]


def test_reporte_suelto_no_exige_tacho():
    reports = group(0, 0) + [{"id": "suelto", **dict(zip(("lat", "lon"), ll(300, 300))),
                              "waste_type": "reciclables", "quantity": "poca"}]
    cands = [site(0, 0, "a"), site(300, 300, "b")]
    res = run(dataset(reports, cands=cands), P)
    assert res.summary["noise_reports"] == 1
    assert res.summary["recommended"] == 1
    assert list(res.plan["site_id"]) == ["a"]


def test_prefiere_mantener_el_tacho_existente():
    # El tacho existente y un candidato cubren lo mismo: se mantiene el existente.
    reports = group(0, 0)
    res = run(dataset(reports, bins=[binrow(5, 0, "viejo")], cands=[site(0, 0, "nuevo")]), P)
    assert res.summary["recommended"] == 1
    assert res.summary["keep"] == 1 and res.summary["new"] == 0
    assert res.plan.iloc[0]["bin_id"] == "viejo"


def test_redundante_se_reubica_a_la_zona_sin_tacho():
    # Zona A tiene dos tachos juntos; zona B no tiene ninguno.
    reports = group(0, 0) + group(250, 0)
    bins = [binrow(2, 0, "a1"), binrow(-2, 0, "a2")]
    res = run(dataset(reports, bins=bins, cands=[site(250, 0, "b")]), P)
    s = res.summary
    assert (s["recommended"], s["keep"], s["relocate"], s["new"], s["surplus"]) == (2, 1, 1, 0, 0)
    move = res.plan[res.plan["action"] == "reubicar"].iloc[0]
    assert move["site_id"] == "b" and move["bin_id"] in {"a1", "a2"}
    assert move["move_m"] == pytest.approx(250, abs=3)


def test_tacho_sin_basura_cerca_sobra():
    reports = group(0, 0)
    bins = [binrow(0, 0, "bueno"), binrow(300, 300, "inutil")]
    res = run(dataset(reports, bins=bins), P)
    assert res.summary["recommended"] == 1
    assert list(res.surplus["bin_id"]) == ["inutil"]
    assert res.surplus.iloc[0]["covered_weight"] == 0
    assert res.summary["covered_before_pct"] == pytest.approx(100.0)


def test_tacho_rojo_no_se_reubica():
    reports = group(0, 0) + group(250, 0)
    bins = [binrow(0, 0, "negro"), binrow(300, 300, "rojo", category="peligrosos")]
    res = run(dataset(reports, bins=bins, cands=[site(250, 0, "b")]), P)
    assert res.summary["relocate"] == 0 and res.summary["new"] == 1
    assert list(res.surplus["bin_id"]) == ["rojo"]


def test_cobertura_parcial_por_zona():
    # Zona alargada de 80 m: el 100 % pide 2 tachos; con 90 % basta 1 (el extremo pesa poco).
    reports = group(0, 0, n=7, quantity="mucha") + group(40, 0, n=2, quantity="poca", spread=2) + \
        group(80, 0, n=2, quantity="poca", spread=2)
    cands = [site(10, 0, "centro"), site(80, 0, "punta")]
    ds = dataset(reports, cands=cands)
    strict = run(ds, Params(eps_m=45, min_samples=6, zone_coverage=1.0))
    partial = run(ds, Params(eps_m=45, min_samples=6, zone_coverage=0.9))
    assert strict.summary["n_zones"] == partial.summary["n_zones"] == 1
    assert strict.summary["recommended"] == 2
    assert partial.summary["recommended"] == 1
    assert partial.summary["recommended_strict"] == 2


def test_sitio_inalcanzable_se_avisa_y_no_rompe():
    reports = group(0, 0)
    res = run(dataset(reports, cands=[site(500, 0, "lejos")]), P)
    assert res.summary["recommended"] == 0
    assert res.summary["uncoverable_reports"] == 5
    assert any("ningún sitio posible" in w for w in res.warnings)


def test_sin_reportes():
    res = run(dataset([], bins=[binrow(0, 0, "t")], cands=[site(10, 0, "c")]), P)
    assert res.summary["recommended"] == 0 and res.summary["surplus"] == 1


# ---------------------------------------------------------------------------
# DBSCAN ponderado, tipo de tacho y maximal covering
# ---------------------------------------------------------------------------

def test_dbscan_pondera_la_cantidad():
    # 2 reportes "mucha" (peso 8) forman zona; 3 "poca" (peso 3) no.
    reports = group(0, 0, n=2, quantity="mucha", prefix="m") + group(200, 0, n=3, quantity="poca", prefix="p")
    res = run(dataset(reports, cands=[site(0, 0, "a"), site(200, 0, "b")]), P)
    assert res.summary["n_zones"] == 1
    assert res.zones.iloc[0]["weight"] == 8
    assert list(res.plan["site_id"]) == ["a"]


def test_color_segun_residuo_dominante():
    reports = group(0, 0, n=4, waste="organicos") + group(0, 0, n=2, waste="reciclables", prefix="r")
    res = run(dataset(reports, bins=[binrow(0, 0, "t", category="reciclables")]), P)
    row = res.plan.iloc[0]
    assert row["category"] == "organicos" and row["color"] == "verde"
    assert row["secondary"] == ["reciclables"]  # 2 de 6 = 33 % ≥ 30 % → punto doble
    assert any("cambiar a verde" in n for n in row["notes"])


def test_maximal_covering_elige_el_grupo_mas_pesado():
    a = np.array([[1, 0], [1, 0], [0, 1]], dtype=bool)  # sitio 0 cubre 2 reportes, sitio 1 cubre 1
    w = np.array([1.0, 1.0, 5.0])
    is_new = np.array([True, True])
    assert list(max_cover(a, w, is_new, 1)) == [False, True]
    assert list(max_cover(a, w, is_new, 2)) == [True, True]


def test_maximal_covering_desempata_con_el_existente():
    a = np.array([[1, 1]], dtype=bool)
    w = np.array([1.0])
    assert list(max_cover(a, w, np.array([True, False]), 1)) == [False, True]
    assert list(max_cover(a, w, np.array([False, True]), 1)) == [True, False]


def test_set_cover_minimo_clasico():
    # Reportes 0..3; sitios: {0,1}, {2,3}, {1,2}, {0}, {3}. Mínimo = 2 ({0,1} y {2,3}).
    a = np.array([[1, 0, 0, 1, 0], [1, 0, 1, 0, 0], [0, 1, 1, 0, 0], [0, 1, 0, 0, 1]], dtype=bool)
    w = np.ones(4)
    chosen = set_cover(a, w, np.ones(5, dtype=bool), [(np.arange(4), 4.0)])
    assert list(np.flatnonzero(chosen)) == [0, 1]


def test_curva_creciente_y_llega_al_optimo():
    reports = group(0, 0, n=7) + group(200, 0, n=6) + group(0, 200, n=5)
    cands = [site(0, 0, "a"), site(200, 0, "b"), site(0, 200, "c")]
    res = run(dataset(reports, cands=cands), P)
    pct = list(res.curve["covered_pct"])
    assert pct == sorted(pct)
    assert pct[0] == pytest.approx(100 * 7 / 18)  # el primer tacho va al grupo más grande
    assert res.curve.set_index("p").loc[3, "covered_pct"] == pytest.approx(100.0)


def test_coverage_matrix_radio_inclusivo():
    a = coverage_matrix(np.array([[0.0, 0.0], [30.0, 0.0], [30.1, 0.0]]), np.array([[0.0, 0.0]]), 30)
    assert list(a[:, 0]) == [True, True, False]


def test_k_distancias_y_codo():
    kd = k_distances(np.array([[0, 0], [1, 0], [0, 1], [1, 1], [100, 100]], dtype=float), 1)
    assert len(kd) == 5 and kd[-1] > 100
    curve = np.array([1, 1, 1, 1, 1, 2, 2, 2, 30, 60, 90], dtype=float)
    assert knee(curve) == 2


# ---------------------------------------------------------------------------
# Escenario simulado, carga de archivos y salidas
# ---------------------------------------------------------------------------

def test_simulacion_reproducible_y_marcada():
    from simulate import simulate

    a, b = simulate(), simulate()
    assert a.reports["id"].tolist() == b.reports["id"].tolist()
    assert np.allclose(a.reports[["lat", "lon"]].to_numpy(), b.reports[["lat", "lon"]].to_numpy())
    assert a.simulated
    for df in (a.reports, a.bins, a.candidates):
        assert df["simulated"].all()
        assert all(point_in_polygon(r.lat, r.lon) for r in df.itertuples())
    assert a.warnings == []


def test_simulacion_resultado_razonable():
    from simulate import simulate

    res = run(simulate())
    s = res.summary
    assert s["n_zones"] >= 8
    assert s["recommended"] < s["existing_bins"]  # no se trata de llenar el campus de tachos
    assert s["keep"] >= 3  # no se propone mover todo
    assert s["covered_after_pct"] > s["covered_before_pct"] + 20


def test_csv_ida_y_vuelta(tmp_path):
    from simulate import simulate

    ds = simulate()
    path = tmp_path / "recorrido.csv"
    write_csv(ds, path)
    back = load_csv(path)
    assert len(back.reports) == len(ds.reports) and len(back.bins) == len(ds.bins)
    assert len(back.candidates) == len(ds.candidates)
    assert back.simulated and back.warnings == []
    assert back.reports["weight"].sum() == ds.reports["weight"].sum()
    assert np.allclose(back.reports["x"], ds.reports["x"])


def test_csv_con_errores_avisa(tmp_path):
    path = tmp_path / "malo.csv"
    path.write_text(
        "registro;lat;lon;waste_type;quantity;color\n"
        "reporte;-1.6545;-78.6799;plastico;media;\n"
        "reporte;;-78.6799;reciclables;poca;\n"
        "tacho;-1.6545;-78.6799;;;azul\n"
        "farola;-1.6545;-78.6799;;;\n",
        encoding="utf-8",
    )
    ds = load_csv(path)
    assert len(ds.reports) == 1 and ds.reports.iloc[0]["waste_type"] == "no_reciclables"
    assert ds.bins.iloc[0]["category"] == "reciclables"  # deducido del color
    assert not ds.simulated
    text = " ".join(ds.warnings)
    assert "plastico" in text and "lat/lon" in text and "farola" in text


def test_geojson(tmp_path):
    fc = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [-78.6799, -1.6545]},
         "properties": {"registro": "reporte", "waste_type": "organicos", "quantity": "mucha"}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [-78.6799, -1.6545]},
         "properties": {"registro": "candidato", "feasible": "no"}},
    ]}
    path = tmp_path / "d.geojson"
    path.write_text(json.dumps(fc), encoding="utf-8")
    ds = load_geojson(path)
    assert ds.reports.iloc[0]["weight"] == 4
    assert not ds.candidates.iloc[0]["feasible"]


def test_generate_escribe_salidas(tmp_path):
    from report import generate

    reports = group(0, 0) + group(200, 0)
    ds = dataset(reports, bins=[binrow(0, 0, "t1")], cands=[site(200, 0, "b")])
    res, data = generate(ds, P, tmp_path, public=False)
    for name in ("informe.md", "mapa.html", "resultado.json", "curva_cobertura.png", "k_distancias.png"):
        assert (tmp_path / name).stat().st_size > 0
    def no_nan(c):
        raise AssertionError(f"resultado.json tiene {c}: no es JSON válido para el navegador")

    saved = json.loads((tmp_path / "resultado.json").read_text(encoding="utf-8"), parse_constant=no_nan)
    assert saved["summary"]["recommended"] == 2
    assert {r["action"] for r in saved["recommended"]} == {"mantener", "nuevo"}
    assert saved["simulated"] is False
    assert all(r["radiusM"] == 30 for r in saved["recommended"])
    assert "## Resumen" in (tmp_path / "informe.md").read_text(encoding="utf-8")
