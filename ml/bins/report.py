"""Corre el modelo de tachos y genera el informe.

Salidas en ml/bins/output/:
  - informe.md            informe en español (número recomendado, mantener/reubicar/
                          sobrantes/nuevos, cobertura antes y después, curva)
  - mapa.html             mapa folium con capas (reportes, zonas, tachos actuales,
                          recomendación con radio de cobertura)
  - resultado.json        lo que lee la app (también se copia a public/data/)
  - curva_cobertura.png   cobertura vs. número de tachos (maximal covering)
  - k_distancias.png      gráfico para elegir eps de DBSCAN

Uso (desde la raíz del proyecto):
  .venv/bin/python ml/bins/report.py                      # escenario SIMULADO
  .venv/bin/python ml/bins/report.py --csv recorrido.csv  # datos del recorrido
  .venv/bin/python ml/bins/report.py --geojson datos.geojson
  .venv/bin/python ml/bins/report.py --supabase           # tablas de Supabase
Opciones: --radio 30 --eps auto --min-samples 6 --cobertura-zona 0.9
"""

from __future__ import annotations

import argparse
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import folium  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from scipy.spatial import ConvexHull, QhullError  # noqa: E402

from load import CAMPUS, ROOT, TACHOS, Dataset, load_any, load_supabase, to_latlon  # noqa: E402
from model import SPECIAL_CATEGORIES, Params, Result, params_dict, run  # noqa: E402

OUT_DIR = Path(__file__).resolve().parent / "output"
PUBLIC_JSON = ROOT / "public/data/tachos-resultado.json"

# Colores del proyecto (CLAUDE.md)
PRIMARY = "#1F5E43"
ACCENT = "#9FD3B4"
INK = "#16181D"
MUTED = "#5E6168"
LINE = "#E2E0DB"
REPORT = "#D9622B"
MAP_DARK = "#1C2433"

ACTION_LABEL = {"mantener": "Mantener", "reubicar": "Reubicar aquí", "nuevo": "Nuevo"}


def short(v) -> str:
    return str(v)[:8] if v else "—"


def fmt_pct(v: float) -> str:
    return f"{v:.0f} %".replace(".", ",")


def dec(v: float) -> str:
    return f"{v:.1f}".replace(".", ",")


def coord(lat: float, lon: float) -> str:
    return f"{lat:.5f}, {lon:.5f}"


def json_safe(v):
    """NaN/None de pandas → null y tipos de numpy → tipos de Python (JSON válido)."""
    if isinstance(v, dict):
        return {k: json_safe(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [json_safe(x) for x in v]
    if isinstance(v, np.generic):
        v = v.item()
    if isinstance(v, float) and not np.isfinite(v):
        return None
    return v


def surplus_note(cat: str) -> str:
    if cat in SPECIAL_CATEGORIES:
        return f"Tacho {TACHOS[cat]['color']} ({TACHOS[cat]['label'].lower()}): revisar en campo antes de retirarlo; no se reubica como tacho común."
    return ""


def color_name(cat: str | None) -> str:
    return TACHOS[cat]["color"] if cat in TACHOS else "—"


# ---------------------------------------------------------------------------
# Gráficos (una serie cada uno: color primario, grilla tenue, sin leyenda)
# ---------------------------------------------------------------------------

def _style(ax) -> None:
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(LINE)
    ax.tick_params(colors=MUTED, labelsize=9)
    ax.grid(True, color=LINE, linewidth=0.8)
    ax.set_axisbelow(True)


def plot_curve(res: Result, path: Path) -> None:
    c, s = res.curve, res.summary
    fig, ax = plt.subplots(figsize=(7.5, 4.2), dpi=150)
    _style(ax)
    ax.plot(c["p"], c["covered_pct"], color=PRIMARY, linewidth=2, marker="o", markersize=4, zorder=3)
    ax.set_xlabel("Número de tachos", color=INK)
    ax.set_ylabel("Basura cubierta a ≤ R (% del peso)", color=INK)
    ax.set_ylim(0, 100)
    ax.set_xlim(0.5, c["p"].max() + 0.5)
    ax.xaxis.set_major_locator(matplotlib.ticker.MaxNLocator(integer=True))

    def mark(p: int, text: str, dy: float, dx: float = 0, ha: str = "center") -> None:
        row = c[c["p"] == p]
        if row.empty:
            return
        y = float(row["covered_pct"].iloc[0])
        ax.scatter([p], [y], s=70, facecolor="white", edgecolor=PRIMARY, linewidth=2, zorder=4)
        ax.annotate(text, (p, y), xytext=(dx, dy), textcoords="offset points", ha=ha, fontsize=8.5, color=INK)

    if s["elbow_p"]:
        mark(s["elbow_p"], f"Rendimiento decreciente: {s['elbow_p']}", -16, 8, "left")
    mark(s["recommended"], f"Recomendado: {s['recommended']}", 12)
    if s["recommended_strict"] != s["recommended"]:
        mark(s["recommended_strict"], f"100 % de cada zona: {s['recommended_strict']}", 12)
    # Situación actual como referencia (no es parte de la curva).
    ax.scatter([s["existing_bins"]], [s["covered_before_pct"]], marker="s", s=40, color=REPORT, zorder=4)
    ax.annotate(f"Hoy: {s['existing_bins']} tachos, {fmt_pct(s['covered_before_pct'])}",
                (s["existing_bins"], s["covered_before_pct"]), xytext=(0, -16), textcoords="offset points",
                ha="center", fontsize=8.5, color=INK)
    sim = " (datos SIMULADOS)" if getattr(res, "simulated", False) else ""
    ax.set_title(f"Cuánta basura se cubre con P tachos bien ubicados{sim}", color=INK, fontsize=11, loc="left")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def plot_kdist(res: Result, path: Path) -> None:
    kd = res.k_distances
    fig, ax = plt.subplots(figsize=(7.5, 4.0), dpi=150)
    _style(ax)
    if len(kd):
        ax.plot(np.arange(1, len(kd) + 1), kd, color=PRIMARY, linewidth=2)
        ax.axhline(res.eps_m, color=MUTED, linewidth=1, linestyle="--")
        ax.annotate(f"eps = {res.eps_m:.0f} m ({'codo de la curva' if res.eps_auto else 'fijado a mano'})",
                    (1, res.eps_m), xytext=(4, 6), textcoords="offset points", fontsize=9, color=INK)
        ax.set_ylim(0, min(float(kd.max()) * 1.05, max(150.0, res.eps_m * 3)))
    ax.set_xlabel("Reportes ordenados de menor a mayor distancia", color=INK)
    ax.set_ylabel(f"Distancia al {res.params.k_neighbors}.º vecino (m)", color=INK)
    ax.set_title("Gráfico de k-distancias para elegir eps", color=INK, fontsize=11, loc="left")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


# ---------------------------------------------------------------------------
# resultado.json
# ---------------------------------------------------------------------------

def build_json(ds: Dataset, res: Result) -> dict:
    s = res.summary
    r = res.reports
    rec = []
    for _, p in res.plan.iterrows():
        item = {
            "id": f"rec-{int(p['site'])}",
            "action": p["action"],
            "lat": round(p["lat"], 6), "lon": round(p["lon"], 6),
            "category": p["category"], "color": p["color"], "hex": p["hex"],
            "alsoCategories": list(p["secondary"]),
            "radiusM": res.params.radius_m,
            "coveredWeight": p["covered_weight"], "nReports": int(p["n_reports"]),
            "binId": p.get("bin_id"), "siteId": p.get("site_id"),
            "currentCategory": p.get("current_category"),
            "notes": list(p["notes"]),
        }
        if p["action"] == "reubicar":
            item["from"] = {"lat": round(p["from_lat"], 6), "lon": round(p["from_lon"], 6)}
            item["moveM"] = round(float(p["move_m"]))
        rec.append(item)
    return {
        "version": 1,
        "simulated": ds.simulated,
        "aviso": "DATOS SIMULADOS: escenario de prueba, no un relevamiento real del campus." if ds.simulated else None,
        "source": ds.source,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "dataFrom": min((d for d in r["created_at"] if d), default=None) if len(r) else None,
        "dataTo": max((d for d in r["created_at"] if d), default=None) if len(r) else None,
        "params": {**params_dict(res.params), "eps_m_used": round(res.eps_m, 1), "eps_auto": res.eps_auto,
                   "projection": "EPSG:32717 (UTM 17S)"},
        "summary": {
            "existingBins": s["existing_bins"],
            "recommended": s["recommended"],
            "recommendedStrict": s["recommended_strict"],
            "elbow": s["elbow_p"],
            "keep": s["keep"], "relocate": s["relocate"], "new": s["new"], "surplus": s["surplus"],
            "reports": s["n_reports"], "zones": s["n_zones"],
            "coveredBeforePct": round(s["covered_before_pct"], 1),
            "coveredAfterPct": round(s["covered_after_pct"], 1),
            "zoneCoveredBeforePct": round(s["zone_covered_before_pct"], 1),
            "zoneCoveredAfterPct": round(s["zone_covered_after_pct"], 1),
        },
        "coverageCurve": [{"p": int(c["p"]), "coveredPct": round(c["covered_pct"], 1)} for _, c in res.curve.iterrows()],
        "zones": [
            {"id": int(z["zone"]), "lat": round(z["lat"], 6), "lon": round(z["lon"], 6), "weight": z["weight"],
             "nReports": int(z["n_reports"]), "radiusM": round(z["radius_m"], 1), "dominantCategory": z["dominant"],
             "coveredBeforePct": round(z["covered_before_pct"], 1), "coveredAfterPct": round(z["covered_after_pct"], 1)}
            for _, z in res.zones.iterrows()
        ],
        "recommended": rec,
        "surplus": [
            {"binId": b["bin_id"], "lat": round(b["lat"], 6), "lon": round(b["lon"], 6), "category": b["category"],
             "color": b["color"], "lostWeight": b["lost_weight"], "note": surplus_note(b["category"]) or None}
            for _, b in res.surplus.iterrows()
        ],
        "warnings": res.warnings,
    }


# ---------------------------------------------------------------------------
# Mapa folium
# ---------------------------------------------------------------------------

def _zone_outline(res: Result, zone: int) -> list[list[float]] | None:
    pts = res.reports.loc[res.reports["zone"] == zone, ["x", "y"]].to_numpy()
    if len(pts) < 3:
        return None
    try:
        hull = ConvexHull(pts)
    except QhullError:
        return None
    ring = pts[hull.vertices]
    lat, lon = to_latlon(ring[:, 0], ring[:, 1])
    return [[float(a), float(b)] for a, b in zip(lat, lon)]


def build_map(ds: Dataset, res: Result, path: Path) -> None:
    c = CAMPUS["center"]
    m = folium.Map(location=[c["lat"], c["lon"]], zoom_start=16, tiles=None, control_scale=True)
    folium.TileLayer("OpenStreetMap", name="OpenStreetMap", attr="© colaboradores de OpenStreetMap").add_to(m)
    folium.Polygon([[p[1], p[0]] for p in CAMPUS["polygon"]], color=PRIMARY, weight=2, fill=False,
                   tooltip="Campus ESPOCH (polígono aproximado, OSM)").add_to(m)

    tag = " (simulado)" if ds.simulated else ""
    if ds.flow_points is not None:
        g = folium.FeatureGroup(name="Puntos de flujo" + tag, show=False)
        for _, f in ds.flow_points.iterrows():
            folium.CircleMarker([f["lat"], f["lon"]], radius=5, color=MAP_DARK, fill=True, fill_color="#FFFFFF",
                                fill_opacity=1, weight=2, tooltip=f["name"]).add_to(g)
        g.add_to(m)

    g = folium.FeatureGroup(name="Zonas de acumulación (DBSCAN)")
    for _, z in res.zones.iterrows():
        tip = (f"Zona {int(z['zone'])}: {int(z['n_reports'])} reportes, peso {z['weight']:.0f}, "
               f"sobre todo {TACHOS[z['dominant']]['label'].lower()} · cubierta hoy {fmt_pct(z['covered_before_pct'])}, "
               f"con la propuesta {fmt_pct(z['covered_after_pct'])}")
        ring = _zone_outline(res, int(z["zone"]))
        if ring:
            folium.Polygon(ring, color=REPORT, weight=1.5, fill=True, fill_color=REPORT, fill_opacity=0.12,
                           dash_array="4 4", tooltip=tip).add_to(g)
        else:
            folium.Circle([z["lat"], z["lon"]], radius=max(z["radius_m"], 8), color=REPORT, weight=1.5,
                          fill=True, fill_opacity=0.12, tooltip=tip).add_to(g)
    g.add_to(m)

    g = folium.FeatureGroup(name="Reportes de basura" + tag)
    for _, r in res.reports.iterrows():
        cat = TACHOS[r["waste_type"]]
        folium.CircleMarker(
            [r["lat"], r["lon"]], radius=2 + r["weight"], color="#FFFFFF", weight=1, fill=True,
            fill_color=cat["hex"], fill_opacity=0.85,
            tooltip=f"{cat['label']} · {r['quantity']}" + (" · ruido (fuera de zona)" if r["zone"] == -1 else f" · zona {r['zone']}"),
        ).add_to(g)
    g.add_to(m)

    surplus_ids = set(res.surplus["bin_id"]) if len(res.surplus) else set()
    moved_ids = set(res.plan.loc[res.plan["action"] == "reubicar", "bin_id"]) if len(res.plan) else set()
    g = folium.FeatureGroup(name="Tachos actuales" + tag)
    for _, b in ds.bins.iterrows():
        state = "sobrante" if b["id"] in surplus_ids else "se reubica" if b["id"] in moved_ids else "se mantiene"
        folium.RegularPolygonMarker(
            [b["lat"], b["lon"]], number_of_sides=4, rotation=45, radius=7, color=MAP_DARK, weight=1.5,
            fill=True, fill_color=TACHOS[b["category"]]["hex"], fill_opacity=0.9 if state == "se mantiene" else 0.45,
            tooltip=f"Tacho actual {TACHOS[b['category']]['color']} · {state}",
        ).add_to(g)
    g.add_to(m)

    g = folium.FeatureGroup(name=f"Recomendación (radio {res.params.radius_m:.0f} m)")
    for _, p in res.plan.iterrows():
        folium.Circle([p["lat"], p["lon"]], radius=res.params.radius_m, color=PRIMARY, weight=1, fill=True,
                      fill_color=ACCENT, fill_opacity=0.25).add_to(g)
        if p["action"] == "reubicar":
            folium.PolyLine([[p["from_lat"], p["from_lon"]], [p["lat"], p["lon"]]], color=MAP_DARK, weight=1.5,
                            dash_array="6 6", tooltip=f"Mover {p['move_m']:.0f} m").add_to(g)
        extra = (" + " + ", ".join(TACHOS[x]["color"] for x in p["secondary"])) if p["secondary"] else ""
        notes = "<br>".join(p["notes"])
        folium.CircleMarker(
            [p["lat"], p["lon"]], radius=8, color=PRIMARY, weight=3, fill=True, fill_color=p["hex"], fill_opacity=1,
            tooltip=f"{ACTION_LABEL[p['action']]}: tacho {p['color']}{extra}",
            popup=folium.Popup(
                f"<b>{ACTION_LABEL[p['action']]}</b><br>Tacho {p['color']} ({TACHOS[p['category']]['label']}){extra}<br>"
                f"Cubre {int(p['n_reports'])} reportes (peso {p['covered_weight']:.0f})<br>{notes}", max_width=280),
        ).add_to(g)
    g.add_to(m)

    folium.LayerControl(collapsed=False).add_to(m)
    if ds.simulated:
        banner = (
            '<div style="position:fixed;top:10px;left:50px;z-index:9999;background:#D9622B;color:#fff;'
            'padding:6px 12px;border-radius:8px;font:600 13px system-ui,sans-serif">'
            "DATOS SIMULADOS · escenario de prueba, no es el campus real</div>"
        )
        m.get_root().html.add_child(folium.Element(banner))
    legend = (
        '<div style="position:fixed;bottom:24px;left:10px;z-index:9999;background:#fff;color:#16181D;'
        'padding:8px 10px;border:1px solid #E2E0DB;border-radius:8px;font:12px system-ui,sans-serif;line-height:1.6">'
        "<b>EcoPoli · tachos</b><br>● círculo = recomendado (con su radio)<br>◆ rombo = tacho actual "
        "(pálido si se reubica o sobra)<br>· puntos = reportes (color = tipo de residuo)<br>"
        "- - línea = mover un tacho actual</div>"
    )
    m.get_root().html.add_child(folium.Element(legend))
    m.save(str(path))


# ---------------------------------------------------------------------------
# informe.md
# ---------------------------------------------------------------------------

def build_markdown(ds: Dataset, res: Result, data: dict) -> str:
    s, prm = res.summary, res.params
    L: list[str] = []
    a = L.append
    a("# Informe: cuántos tachos necesita el campus y dónde")
    a("")
    if ds.simulated:
        a("> **DATOS SIMULADOS.** Este informe usa un escenario de prueba generado por `ml/bins/simulate.py`. "
          "Los reportes, tachos y sitios NO son un relevamiento real del campus ESPOCH; sirven para mostrar el "
          "método. Los números cambiarán con los datos del recorrido.")
        a("")
    a(f"- Fuente: {ds.source}")
    if data["dataFrom"]:
        a(f"- Periodo de los reportes: {data['dataFrom'][:10]} a {data['dataTo'][:10]}")
    a(f"- Generado: {data['generatedAt'][:10]} con `ml/bins/report.py`")
    a("")
    a("## Resumen")
    a("")
    a("| | Valor |")
    a("|---|---|")
    a(f"| Tachos actuales | **{s['existing_bins']}** |")
    a(f"| **Tachos recomendados** | **{s['recommended']}** |")
    a(f"| … se mantienen donde están | {s['keep']} |")
    a(f"| … se reubican (se mueve un tacho actual) | {s['relocate']} |")
    a(f"| … nuevos (hay que comprarlos) | {s['new']} |")
    a(f"| Tachos actuales que sobran | {s['surplus']} |")
    a(f"| Basura cubierta hoy (a ≤ {prm.radius_m:.0f} m de un tacho) | {fmt_pct(s['covered_before_pct'])} |")
    a(f"| Basura cubierta con la propuesta | **{fmt_pct(s['covered_after_pct'])}** |")
    a(f"| Basura de las zonas de acumulación cubierta hoy → con la propuesta | {fmt_pct(s['zone_covered_before_pct'])} → {fmt_pct(s['zone_covered_after_pct'])} |")
    a(f"| Para cubrir el 100 % de cada zona harían falta | {s['recommended_strict']} tachos ({fmt_pct(s['strict_covered_pct'])} del total) |")
    a("")
    a(f"Se analizaron {s['n_reports']} reportes (peso total {s['total_weight']:.0f}; poca = 1, media = 2, mucha = 4). "
      f"DBSCAN encontró **{s['n_zones']} zonas de acumulación**; {s['noise_reports']} reportes "
      f"(peso {s['noise_weight']:.0f}) quedaron sueltos como basura ocasional y no justifican un tacho por sí solos.")
    a("")
    a("### Respuesta corta")
    a("")
    change = s["recommended"] - s["existing_bins"]
    if change < 0:
        verb = f"{-change} menos que hoy"
    elif change > 0:
        verb = f"{change} más que hoy"
    else:
        verb = "los mismos que hoy"
    a(f"El campus necesita **{s['recommended']} puntos con tacho** ({verb}). "
      f"No hace falta comprar todo nuevo: {s['keep']} se quedan donde están"
      + (f", {s['relocate']} se mueven desde lugares donde casi no hay basura" if s["relocate"] else "")
      + (f" y {s['new']} son nuevos" if s["new"] else "")
      + f". Con eso la basura a menos de {prm.radius_m:.0f} m de un tacho pasa de "
      f"{fmt_pct(s['covered_before_pct'])} a {fmt_pct(s['covered_after_pct'])}.")
    a("")
    a("## Curva de cobertura: ¿cuántos tachos vale la pena tener?")
    a("")
    a("![Cobertura vs número de tachos](curva_cobertura.png)")
    a("")
    a("Para cada número de tachos P, el modelo de *maximal covering* busca la mejor ubicación posible y "
      "calcula qué parte de la basura queda a ≤ R metros. Los primeros tachos cubren mucho; después cada "
      "tacho extra agrega cada vez menos.")
    a("")
    if s["elbow_p"]:
        a(f"- Con **{s['elbow_p']} tachos** ya se llega al punto de rendimiento decreciente: desde ahí, cada tacho "
          f"adicional cubre menos del {prm.min_gain_pct:.0f} % de la basura. Es el **mínimo razonable** si el presupuesto es muy ajustado.")
    a(f"- La recomendación (**{s['recommended']}**) es la del set covering: el menor número que cubre al menos el "
      f"{prm.zone_coverage * 100:.0f} % de la basura de **cada** zona, para que ninguna zona quede desatendida.")
    a(f"- Cubrir el 100 % de cada zona costaría {s['recommended_strict']} tachos: "
      f"{s['recommended_strict'] - s['recommended']} más para ganar "
      f"{dec(s['strict_covered_pct'] - s['covered_after_pct'])} puntos de cobertura: poco a cambio de bastante."
      if s["recommended_strict"] > s["recommended"] else
      f"- Cubrir el 100 % de cada zona no requiere más tachos.")
    a("")
    a("| Tachos (P) | Basura cubierta | Ganancia del último tacho |")
    a("|---|---|---|")
    for _, c in res.curve.iterrows():
        flag = " ← recomendado" if c["p"] == s["recommended"] else (" ← rendimiento decreciente" if c["p"] == s["elbow_p"] else "")
        a(f"| {int(c['p'])}{flag} | {dec(c['covered_pct'])} % | +{dec(c['gain_pct'])} % |")
    a("")
    a("## Zonas de acumulación (DBSCAN)")
    a("")
    a("| Zona | Reportes | Peso | Tamaño (radio) | Residuo dominante | Cubierta hoy | Con la propuesta |")
    a("|---|---|---|---|---|---|---|")
    for _, z in res.zones.iterrows():
        a(f"| {int(z['zone'])} | {int(z['n_reports'])} | {z['weight']:.0f} | {z['radius_m']:.0f} m | "
          f"{TACHOS[z['dominant']]['label']} | {fmt_pct(z['covered_before_pct'])} | {fmt_pct(z['covered_after_pct'])} |")
    a("")

    plan = res.plan
    keep = plan[plan["action"] == "mantener"] if len(plan) else plan
    move = plan[plan["action"] == "reubicar"] if len(plan) else plan
    new = plan[plan["action"] == "nuevo"] if len(plan) else plan
    a(f"## Tachos a mantener ({len(keep)})")
    a("")
    if len(keep):
        a("| Tacho | Ubicación (lat, lon) | Color hoy | Color recomendado | Cubre | Observaciones |")
        a("|---|---|---|---|---|---|")
        for _, p in keep.iterrows():
            a(f"| `{short(p['bin_id'])}` | {coord(p['lat'], p['lon'])} | {color_name(p['current_category'])} | "
              f"**{p['color']}** | {int(p['n_reports'])} reportes | {' '.join(p['notes']) or '—'} |")
    else:
        a("Ninguno.")
    a("")
    a(f"## Tachos a reubicar ({len(move)})")
    a("")
    a("Son tachos actuales en lugares con poca basura. En vez de comprar uno nuevo, se mueven a un sitio que sí la necesita.")
    a("")
    if len(move):
        a("| Tacho | Desde | Hacia | Distancia | Color recomendado | Cubre | Observaciones |")
        a("|---|---|---|---|---|---|---|")
        for _, p in move.iterrows():
            a(f"| `{short(p['bin_id'])}` | {coord(p['from_lat'], p['from_lon'])} | {coord(p['lat'], p['lon'])} | "
              f"{p['move_m']:.0f} m | **{p['color']}** | {int(p['n_reports'])} reportes | {' '.join(p['notes']) or '—'} |")
    else:
        a("Ninguno.")
    a("")
    a(f"## Tachos nuevos ({len(new)})")
    a("")
    if len(new):
        a("| Sitio | Ubicación (lat, lon) | Color | Cubre | Observaciones |")
        a("|---|---|---|---|---|")
        for _, p in new.iterrows():
            a(f"| {p.get('description') or short(p['site_id'])} | {coord(p['lat'], p['lon'])} | **{p['color']}** "
              f"({TACHOS[p['category']]['label']}) | {int(p['n_reports'])} reportes | {' '.join(p['notes']) or '—'} |")
    else:
        a("Ninguno: alcanza con mantener y reubicar los tachos actuales.")
    a("")
    a(f"## Tachos que sobran ({len(res.surplus)})")
    a("")
    if len(res.surplus):
        a("Se pueden retirar, guardar como repuesto o dejar si hay otra razón (por ejemplo, eventos). "
          "La columna \"basura que se deja de cubrir\" es la que SOLO ese tacho alcanzaba.")
        a("")
        a("| Tacho | Ubicación (lat, lon) | Color | Basura que se deja de cubrir | Nota |")
        a("|---|---|---|---|---|")
        for _, b in res.surplus.iterrows():
            if b["covered_weight"] == 0:
                lost = "nada (no hay reportes a ≤ R)"
            elif b["lost_weight"] == 0:
                lost = "nada (otro tacho recomendado cubre lo mismo)"
            else:
                lost = f"peso {b['lost_weight']:.0f} de {b['covered_weight']:.0f}"
            a(f"| `{short(b['bin_id'])}` | {coord(b['lat'], b['lon'])} | {b['color']} | {lost} | {surplus_note(b['category'])} |")
    else:
        a("Ninguno.")
    a("")
    a("## Mapa")
    a("")
    a("Abre [`mapa.html`](mapa.html) en el navegador (necesita internet para las teselas de OpenStreetMap). "
      "Capas: reportes, zonas DBSCAN, tachos actuales y recomendación con su radio de cobertura.")
    a("")
    a("## Parámetros y cómo se eligieron")
    a("")
    a("![Gráfico de k-distancias](k_distancias.png)")
    a("")
    a(f"- **R = {prm.radius_m:.0f} m**: distancia máxima que una persona camina para botar algo. Un tacho cubre la basura dentro de ese radio.")
    a(f"- **eps = {res.eps_m:.0f} m** ({'automático' if res.eps_auto else 'fijado a mano'}): para cada reporte se mide la distancia a su "
      f"{prm.k_neighbors}.º vecino más cercano y se ordenan. En las zonas densas esa distancia es corta; en la basura suelta "
      "se dispara. El **codo** de la curva separa los dos casos y es el eps "
      f"(acotado entre {prm.eps_bounds[0]:.0f} y {prm.eps_bounds[1]:.0f} m).")
    a(f"- **min_samples = {prm.min_samples}** (en peso): una zona necesita al menos ese peso a menos de eps metros, "
      "por ejemplo 3 reportes de cantidad media o 2 de mucha. Evita que dos papeles sueltos cuenten como zona.")
    a(f"- **Cobertura exigida por zona = {prm.zone_coverage * 100:.0f} %** de su basura alcanzable.")
    a("- **Preferencia por los tachos actuales**: entre las soluciones con el mínimo número de tachos se elige la que "
      "usa más tachos existentes (menos compras y menos cambios).")
    a("- **Tipo de tacho**: el color de la categoría con más peso entre los reportes a ≤ R. Si otra categoría tiene "
      f"≥ {prm.secondary_share * 100:.0f} % se sugiere un punto doble.")
    a("- Distancias en metros con proyección UTM 17S (EPSG:32717).")
    a("")
    if res.warnings:
        a("## Avisos")
        a("")
        for w in res.warnings[:30]:
            a(f"- {w}")
        if len(res.warnings) > 30:
            a(f"- … y {len(res.warnings) - 30} avisos más.")
        a("")
    a("## Límites")
    a("")
    a("- El modelo solo ve la basura **reportada**: lugares que nadie reporta parecen limpios. Por eso el recorrido del equipo es sistemático y no solo depende de la app.")
    a("- El radio R es una línea recta; escaleras, muros o jardineras pueden hacer que la caminata real sea más larga.")
    a("- No considera la capacidad del tacho ni la frecuencia de recolección; un punto con mucha basura puede necesitar un tacho más grande, no dos.")
    a("- Los colores siguen NTE INEN 2841:2014, **por confirmar con la norma y el municipio**.")
    a("")
    return "\n".join(L) + "\n"


# ---------------------------------------------------------------------------

def generate(ds: Dataset, params: Params, out_dir: Path = OUT_DIR, public: bool = True) -> tuple[Result, dict]:
    out_dir.mkdir(parents=True, exist_ok=True)
    res = run(ds, params)
    res.simulated = ds.simulated  # para el título del gráfico
    data = build_json(ds, res)
    data = json_safe(data)
    text = json.dumps(data, ensure_ascii=False, indent=1, allow_nan=False)
    (out_dir / "resultado.json").write_text(text + "\n", encoding="utf-8")
    plot_curve(res, out_dir / "curva_cobertura.png")
    plot_kdist(res, out_dir / "k_distancias.png")
    build_map(ds, res, out_dir / "mapa.html")
    (out_dir / "informe.md").write_text(build_markdown(ds, res, data), encoding="utf-8")
    if public:
        PUBLIC_JSON.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(out_dir / "resultado.json", PUBLIC_JSON)
    return res, data


def main() -> None:
    ap = argparse.ArgumentParser(description="Modelo de ubicación de tachos (DBSCAN + set covering).")
    src = ap.add_mutually_exclusive_group()
    src.add_argument("--csv", help="CSV del recorrido (formato en ml/bins/README.md)")
    src.add_argument("--geojson", help="GeoJSON con los mismos campos en properties")
    src.add_argument("--supabase", action="store_true", help="leer las tablas de Supabase")
    ap.add_argument("--radio", type=float, default=30.0, help="R en metros (por defecto 30)")
    ap.add_argument("--eps", default="auto", help="eps de DBSCAN en metros o 'auto' (k-distancias)")
    ap.add_argument("--min-samples", type=int, default=6, help="peso mínimo de una zona (por defecto 6)")
    ap.add_argument("--cobertura-zona", type=float, default=0.9, help="fracción de cada zona a cubrir (0–1, por defecto 0.9)")
    ap.add_argument("--out", default=str(OUT_DIR), help="carpeta de salida")
    ap.add_argument("--sin-public", action="store_true", help="no copiar resultado.json a public/data/")
    args = ap.parse_args()

    if args.csv:
        ds = load_any(args.csv)
    elif args.geojson:
        ds = load_any(args.geojson)
    elif args.supabase:
        ds = load_supabase()
    else:
        from simulate import simulate

        ds = simulate()
    params = Params(
        radius_m=args.radio, eps_m=None if args.eps == "auto" else float(args.eps),
        min_samples=args.min_samples, zone_coverage=args.cobertura_zona,
    )
    out = Path(args.out)
    res, data = generate(ds, params, out, public=not args.sin_public)
    s = res.summary
    print(f"{'[SIMULADO] ' if ds.simulated else ''}{ds.source}")
    print(f"Tachos actuales {s['existing_bins']} → recomendados {s['recommended']} "
          f"(mantener {s['keep']}, reubicar {s['relocate']}, nuevos {s['new']}, sobran {s['surplus']})")
    print(f"Basura cubierta: {s['covered_before_pct']:.0f} % → {s['covered_after_pct']:.0f} %  ·  eps {res.eps_m:.0f} m, R {params.radius_m:.0f} m")
    print(f"Salidas en {out}" + ("" if args.sin_public else f" y {PUBLIC_JSON.relative_to(ROOT)}"))


if __name__ == "__main__":
    main()
