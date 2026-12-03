"""Modelo de ubicación de tachos: DBSCAN + set covering + maximal covering.

Pasos (explicados en lenguaje simple en ml/bins/README.md):

  1. Zonas de acumulación (DBSCAN). Cada reporte pesa según la cantidad de basura
     (poca 1, media 2, mucha 4). DBSCAN agrupa los reportes que están a menos de
     `eps` metros entre sí y forman un grupo con al menos `min_samples` de peso.
     Lo que queda suelto es "ruido": basura ocasional que no justifica un tacho.
     `eps` se elige con el gráfico de k-distancias (el "codo" de la curva).

  2. Set covering (PuLP). Entre los sitios posibles (tachos existentes + sitios
     candidatos factibles) se elige el MENOR número de tachos tal que la basura de
     cada zona quede a ≤ R metros de un tacho elegido. Por defecto se exige el 90 %
     del peso de cada zona (`zone_coverage`): perseguir los últimos reportes del
     borde de una zona dispersa cuesta muchos tachos por muy poca basura. Con
     zone_coverage = 1 es el set covering clásico (todos los reportes de la zona);
     el informe muestra ambos números. Se resuelve en orden lexicográfico:
        a) mínimo número de tachos;
        b) con ese número, el mínimo de tachos NUEVOS (se prefiere mantener los
           que ya existen: es el "pequeño costo" de un tacho nuevo, sin dejar que
           ese costo cambie el número total);
        c) con eso fijo, la máxima basura cubierta (incluida la del ruido).

  3. Maximal covering (PuLP). Para P = 1, 2, … tachos se calcula la máxima basura
     que se puede cubrir. La curva cobertura vs. número de tachos responde
     "cuántos tachos vale la pena tener": dónde deja de rendir agregar uno más.

  4. Tipo de tacho por sitio según la categoría dominante de la basura reportada
     a ≤ R metros, y plan de acción: mantener, reubicar (mover un tacho sobrante
     a un sitio nuevo), sobrante (retirar) y nuevo (comprar).

Todas las distancias en metros (UTM 17S, ver load.py).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field

import numpy as np
import pandas as pd
import pulp
from scipy.optimize import linear_sum_assignment
from sklearn.cluster import DBSCAN
from sklearn.neighbors import NearestNeighbors

from load import CATEGORIES, TACHOS, Dataset, to_latlon

SPECIAL_CATEGORIES = ("peligrosos", "especiales")


@dataclass
class Params:
    radius_m: float = 30.0          # R: distancia máxima a pie hasta un tacho
    eps_m: float | None = None      # None = automático con el gráfico de k-distancias
    min_samples: int = 6            # peso mínimo (poca=1, media=2, mucha=4) para formar una zona
    k_neighbors: int = 4            # k del gráfico de k-distancias
    eps_bounds: tuple[float, float] = (10.0, 50.0)  # límites razonables para eps en un campus
    zone_coverage: float = 0.90     # cada zona debe quedar cubierta al menos en este % de su peso alcanzable
    min_zone_weight: float = 0.0    # zonas con menos peso no se exigen en el set covering
    extra_p: int = 3                # la curva sigue hasta P* + extra_p para ver la meseta
    min_gain_pct: float = 3.0       # "rendimiento decreciente": un tacho más agrega < 3 % de la basura
    secondary_share: float = 0.30   # una categoría con ≥ 30 % del peso sugiere un 2.º tacho en el punto


@dataclass
class Result:
    params: Params
    eps_m: float
    eps_auto: bool
    k_distances: np.ndarray
    reports: pd.DataFrame           # + zone (−1 = ruido), covered_before, covered_after, site_after
    zones: pd.DataFrame
    sites: pd.DataFrame
    plan: pd.DataFrame              # un registro por tacho recomendado
    surplus: pd.DataFrame           # tachos existentes que sobran
    curve: pd.DataFrame             # p, covered_weight, covered_pct, gain_pct
    summary: dict
    uncoverable: pd.DataFrame       # reportes de zonas sin ningún sitio a ≤ R
    warnings: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# 1. DBSCAN
# ---------------------------------------------------------------------------

def k_distances(xy: np.ndarray, k: int) -> np.ndarray:
    """Distancia de cada punto a su k-ésimo vecino (sin contarse a sí mismo), ordenada."""
    if len(xy) <= k:
        return np.array([])
    nn = NearestNeighbors(n_neighbors=k + 1).fit(xy)
    d, _ = nn.kneighbors(xy)
    return np.sort(d[:, k])


def knee(values: np.ndarray) -> float | None:
    """Codo de una curva creciente: el punto más alejado de la recta entre extremos."""
    n = len(values)
    if n < 3 or values[-1] == values[0]:
        return None
    x = np.linspace(0, 1, n)
    y = (values - values[0]) / (values[-1] - values[0])
    return float(values[int(np.argmax(x - y))])


def choose_eps(kd: np.ndarray, bounds: tuple[float, float]) -> float:
    k = knee(kd)
    lo, hi = bounds
    if k is None:
        return hi
    return float(min(max(k, lo), hi))


def find_zones(reports: pd.DataFrame, eps_m: float, min_samples: float) -> tuple[np.ndarray, pd.DataFrame]:
    cols = ["zone", "lat", "lon", "x", "y", "weight", "n_reports", "radius_m", "dominant", "categories"]
    if len(reports) == 0:
        return np.array([], dtype=int), pd.DataFrame(columns=cols)
    xy = reports[["x", "y"]].to_numpy()
    w = reports["weight"].to_numpy()
    labels = DBSCAN(eps=eps_m, min_samples=max(1, int(round(min_samples)))).fit(xy, sample_weight=w).labels_
    rows = []
    for z in sorted(set(labels) - {-1}):
        m = labels == z
        cx, cy = np.average(xy[m], axis=0, weights=w[m])
        lat, lon = to_latlon(cx, cy)
        cats = reports.loc[m].groupby("waste_type")["weight"].sum()
        cats = {c: float(cats.get(c, 0.0)) for c in CATEGORIES if cats.get(c, 0.0) > 0}
        rows.append({
            "zone": int(z), "lat": float(lat), "lon": float(lon), "x": cx, "y": cy,
            "weight": float(w[m].sum()), "n_reports": int(m.sum()),
            "radius_m": float(np.hypot(*(xy[m] - [cx, cy]).T).max()),
            "dominant": _dominant(cats), "categories": cats,
        })
    zones = pd.DataFrame(rows, columns=cols).sort_values("weight", ascending=False).reset_index(drop=True)
    return labels, zones


def _dominant(cat_weights: dict[str, float]) -> str | None:
    if not cat_weights:
        return None
    # Empate: gana la categoría que aparece primero en CATEGORIES (orden de config/tachos.ts).
    return max(CATEGORIES, key=lambda c: (cat_weights.get(c, 0.0), -CATEGORIES.index(c)))


# ---------------------------------------------------------------------------
# 2–3. Set covering y maximal covering
# ---------------------------------------------------------------------------

def build_sites(ds: Dataset) -> pd.DataFrame:
    ex = ds.bins.assign(kind="existente", ref_id=ds.bins["id"])
    ca = ds.candidates[ds.candidates["feasible"].astype(bool)]
    ca = ca.assign(kind="candidato", ref_id=ca["id"], category=None, condition=None, color=None)
    cols = ["kind", "ref_id", "lat", "lon", "x", "y", "category", "color", "condition"]
    sites = pd.concat([ex[cols], ca[cols]], ignore_index=True)
    if "description" in ds.candidates:
        desc = ds.candidates.set_index("id")["description"]
        sites["description"] = sites["ref_id"].map(desc).where(sites["kind"] == "candidato")
    return sites


def coverage_matrix(demand_xy: np.ndarray, site_xy: np.ndarray, radius_m: float) -> np.ndarray:
    """a[i, j] = True si el reporte i está a ≤ R metros del sitio j."""
    if len(demand_xy) == 0 or len(site_xy) == 0:
        return np.zeros((len(demand_xy), len(site_xy)), dtype=bool)
    d = np.hypot(demand_xy[:, None, 0] - site_xy[None, :, 0], demand_xy[:, None, 1] - site_xy[None, :, 1])
    return d <= radius_m + 1e-9


def _solver():
    # HiGHS sin presolve: el presolve de HiGHS 1.16 declaró "infactible" un modelo
    # factible en la segunda etapa lexicográfica (ver DECISIONES.md). Los modelos son
    # pequeños (cientos de variables), así que el presolve no hace falta.
    options = {"HiGHS": {"presolve": "off"}, "PULP_CBC_CMD": {}, "COIN_CMD": {}, "GLPK_CMD": {}}
    for name, extra in options.items():
        try:
            s = pulp.getSolver(name, msg=False, **extra)
        except pulp.PulpSolverError:
            continue
        if s.available():
            return s
    raise RuntimeError("PuLP no encontró un solver. Instala highspy: .venv/bin/pip install highspy")


def _solve(prob: pulp.LpProblem) -> None:
    stats = prob.solve(_solver())
    status = getattr(stats, "status", stats)  # PuLP 4 devuelve un objeto; PuLP 2–3, un entero
    if int(status) != 1:  # 1 = Optimal en todas las versiones de PuLP
        raise RuntimeError(f"El solver no encontró el óptimo (estado {status!r}).")


def _var(prob: pulp.LpProblem, name: str, **kw):
    """Variable compatible con PuLP 4 (prob.add_variable) y PuLP 2–3 (LpVariable)."""
    if hasattr(prob, "add_variable"):
        return prob.add_variable(name, **kw)
    return pulp.LpVariable(name, **kw)


Group = tuple[np.ndarray, float]  # (índices de reportes de una zona, peso que hay que cubrir)


def zone_groups(labels: np.ndarray, zone_ids, weights: np.ndarray, coverable: np.ndarray, share: float) -> list[Group]:
    """Exigencia por zona: cubrir al menos `share` del peso ALCANZABLE de la zona.

    "Alcanzable" = reportes con al menos un sitio posible a ≤ R. Con share = 1 es el
    set covering clásico (todos los reportes de la zona a ≤ R de un tacho).
    """
    groups = []
    for z in zone_ids:
        idx = np.flatnonzero((labels == z) & coverable)
        if len(idx):
            groups.append((idx, share * float(weights[idx].sum())))
    return groups


def _lexicographic(
    a: np.ndarray, weights: np.ndarray, is_new: np.ndarray, groups: list[Group], p: int | None
) -> np.ndarray:
    """Resuelve el modelo de cobertura y devuelve los sitios elegidos (bool por sitio).

    p is None → set covering: cumplir la exigencia de cada zona con el mínimo de tachos.
    p = número → maximal covering: con ≤ p tachos, máxima basura cubierta.
    Desempates, en orden: mínimo de tachos nuevos (preferir los existentes) y, en set
    covering, máxima basura cubierta en todo el campus (incluido el ruido).

    Variables: x_j = 1 si se pone/mantiene un tacho en el sitio j; z_i ∈ [0, 1] indica
    si el reporte i queda cubierto (z_i ≤ suma de x_j de los sitios a ≤ R de i).
    """
    n_d, n_s = a.shape
    S, D = range(n_s), range(n_d)
    tol = 1e-6

    def base(name: str, sense):
        prob = pulp.LpProblem(name, sense)
        x = [_var(prob, f"x{j}", cat="Binary") for j in S]
        z = [_var(prob, f"z{i}", lowBound=0, upBound=1) for i in D]
        for i in D:
            prob += z[i] <= pulp.lpSum(x[j] for j in np.flatnonzero(a[i]))
        for g, (idx, required) in enumerate(groups):
            prob += pulp.lpSum(float(weights[i]) * z[i] for i in idx) >= required * (1 - 1e-9), f"zona_{g}"
        return prob, x, z

    count = lambda x: pulp.lpSum(x)  # noqa: E731
    news = lambda x: pulp.lpSum(x[j] for j in S if is_new[j])  # noqa: E731
    cover = lambda z: pulp.lpSum(float(weights[i]) * z[i] for i in D)  # noqa: E731

    if p is None:
        # a) mínimo número de tachos
        prob, x, z = base("set_cover", pulp.LpMinimize)
        prob += count(x)
        _solve(prob)
        p_star = round(pulp.value(prob.objective) or 0)
        # b) con ese número, mínimo de nuevos
        prob, x, z = base("set_cover_new", pulp.LpMinimize)
        prob += count(x) == p_star
        prob += news(x)
        _solve(prob)
        n_new = round(pulp.value(prob.objective) or 0)
        # c) con eso fijo, máxima basura cubierta
        prob, x, z = base("set_cover_cov", pulp.LpMaximize)
        prob += count(x) == p_star
        prob += news(x) <= n_new
        prob += cover(z)
        _solve(prob)
    else:
        prob, x, z = base(f"max_cover_{p}", pulp.LpMaximize)
        prob += count(x) <= p
        prob += cover(z)
        _solve(prob)
        best = pulp.value(prob.objective) or 0.0
        prob, x, z = base(f"max_cover_{p}_new", pulp.LpMinimize)
        prob += count(x) <= p
        prob += cover(z) >= best - tol * max(1.0, best)
        prob += news(x)
        _solve(prob)
    return np.array([(v.value() or 0) > 0.5 for v in x], dtype=bool)


def set_cover(a, weights, is_new, groups: list[Group]) -> np.ndarray:
    if not groups:
        return np.zeros(a.shape[1], dtype=bool)
    return _lexicographic(a, weights, is_new, groups, None)


def max_cover(a, weights, is_new, p: int) -> np.ndarray:
    return _lexicographic(a, weights, is_new, [], p)


def covered_weight(a: np.ndarray, weights: np.ndarray, chosen: np.ndarray) -> float:
    if a.size == 0 or not chosen.any():
        return 0.0
    return float(weights[a[:, chosen].any(axis=1)].sum())


# ---------------------------------------------------------------------------
# 4. Tipo de tacho y plan de acción
# ---------------------------------------------------------------------------

def bin_types(a: np.ndarray, reports: pd.DataFrame, chosen_idx: np.ndarray, secondary_share: float) -> list[dict]:
    out = []
    for j in chosen_idx:
        near = reports.loc[a[:, j]]
        cats = near.groupby("waste_type")["weight"].sum()
        cats = {c: float(cats.get(c, 0.0)) for c in CATEGORIES if cats.get(c, 0.0) > 0}
        total = sum(cats.values())
        primary = _dominant(cats) or "no_reciclables"
        secondary = [c for c in CATEGORIES if c != primary and total and cats.get(c, 0) / total >= secondary_share]
        out.append({"primary": primary, "secondary": secondary, "categories": cats})
    return out


def run(ds: Dataset, params: Params | None = None) -> Result:
    params = params or Params()
    notes = list(ds.warnings)
    reports = ds.reports.copy().reset_index(drop=True)
    xy = reports[["x", "y"]].to_numpy() if len(reports) else np.zeros((0, 2))
    w = reports["weight"].to_numpy(dtype=float) if len(reports) else np.zeros(0)
    total_w = float(w.sum())

    # 1. DBSCAN -------------------------------------------------------------
    kd = k_distances(xy, params.k_neighbors)
    eps_auto = params.eps_m is None
    eps = choose_eps(kd, params.eps_bounds) if eps_auto else float(params.eps_m)
    labels, zones = find_zones(reports, eps, params.min_samples)
    reports["zone"] = labels if len(reports) else pd.Series(dtype=int)

    # 2. Sitios y cobertura ------------------------------------------------
    sites = build_sites(ds)
    a = coverage_matrix(xy, sites[["x", "y"]].to_numpy(), params.radius_m)
    is_new = (sites["kind"] == "candidato").to_numpy()
    relevant_zones = sorted(zones.loc[zones["weight"] >= params.min_zone_weight, "zone"])
    in_zone = reports["zone"].isin(relevant_zones).to_numpy() if len(reports) else np.zeros(0, dtype=bool)
    coverable = a.any(axis=1) if a.size else np.zeros(len(reports), dtype=bool)
    uncoverable = reports.loc[in_zone & ~coverable, ["id", "lat", "lon", "zone", "weight"]]
    if len(uncoverable):
        notes.append(
            f"{len(uncoverable)} reportes de zonas no tienen ningún sitio posible a ≤ {params.radius_m:.0f} m: "
            "agrega sitios candidatos cerca de ellos en el próximo recorrido."
        )
    labels_arr = reports["zone"].to_numpy() if len(reports) else np.zeros(0, dtype=int)
    groups = zone_groups(labels_arr, relevant_zones, w, coverable, params.zone_coverage)
    chosen = set_cover(a, w, is_new, groups)
    p_star = int(chosen.sum())
    # Referencia: cuántos harían falta para cubrir el 100 % de cada zona (set covering estricto).
    if params.zone_coverage < 1:
        strict = set_cover(a, w, is_new, zone_groups(labels_arr, relevant_zones, w, coverable, 1.0))
    else:
        strict = chosen
    p_strict = int(strict.sum())

    # 3. Curva de maximal covering -----------------------------------------
    rows, prev = [], 0.0
    p_max = min(max(p_star, p_strict) + params.extra_p, len(sites))
    for p in range(1, p_max + 1):
        cw = covered_weight(a, w, max_cover(a, w, is_new, p))
        rows.append({
            "p": p, "covered_weight": cw,
            "covered_pct": 100 * cw / total_w if total_w else 0.0,
            "gain_pct": 100 * (cw - prev) / total_w if total_w else 0.0,
        })
        prev = cw
    curve = pd.DataFrame(rows, columns=["p", "covered_weight", "covered_pct", "gain_pct"])
    elbow = None
    for i, r in curve.iterrows():
        nxt = curve["gain_pct"].iloc[i + 1] if i + 1 < len(curve) else 0.0
        if nxt < params.min_gain_pct:
            elbow = int(r["p"])
            break

    # 4. Plan ---------------------------------------------------------------
    existing = sites["kind"].to_numpy() == "existente"
    before = a[:, existing].any(axis=1) if a.size and existing.any() else np.zeros(len(reports), dtype=bool)
    after = a[:, chosen].any(axis=1) if a.size and chosen.any() else np.zeros(len(reports), dtype=bool)
    reports["covered_before"] = before
    reports["covered_after"] = after
    chosen_idx = np.flatnonzero(chosen)
    if len(chosen_idx):
        d = np.hypot(xy[:, None, 0] - sites["x"].to_numpy()[None, chosen_idx],
                     xy[:, None, 1] - sites["y"].to_numpy()[None, chosen_idx])
        nearest = chosen_idx[np.argmin(d, axis=1)]
        reports["site_after"] = np.where(after, nearest, -1)
    else:
        reports["site_after"] = -1

    types = bin_types(a, reports, chosen_idx, params.secondary_share)
    new_idx = [j for j in chosen_idx if is_new[j]]
    spare_idx = [j for j in np.flatnonzero(existing) if not chosen[j]]
    # Reubicar: emparejar tachos sobrantes con sitios nuevos minimizando la distancia total.
    moves: dict[int, int] = {}
    # Los tachos rojos y naranjas (peligrosos, especiales) no se mueven como tacho común:
    # suelen estar junto a un laboratorio o un taller por una razón que el modelo no ve.
    movable = [j for j in spare_idx if sites["category"].iloc[j] not in SPECIAL_CATEGORIES]
    if new_idx and movable:
        cost = np.hypot(sites["x"].to_numpy()[movable][:, None] - sites["x"].to_numpy()[new_idx][None, :],
                        sites["y"].to_numpy()[movable][:, None] - sites["y"].to_numpy()[new_idx][None, :])
        r_i, c_i = linear_sum_assignment(cost)
        moves = {new_idx[c]: movable[r] for r, c in zip(r_i, c_i)}

    plan_rows = []
    for j, t in zip(chosen_idx, types):
        s = sites.iloc[j]
        prim = t["primary"]
        served = reports["site_after"].to_numpy() == j
        row = {
            "site": int(j), "lat": float(s["lat"]), "lon": float(s["lon"]),
            "category": prim, "color": TACHOS[prim]["color"], "hex": TACHOS[prim]["hex"],
            "secondary": t["secondary"], "categories": t["categories"],
            "covered_weight": float(w[served].sum()), "n_reports": int(served.sum()),
            "zones": sorted(int(z) for z in set(reports.loc[a[:, j] & (reports["zone"] >= 0), "zone"])),
            "notes": [],
        }
        if s["kind"] == "existente":
            row.update(action="mantener", bin_id=s["ref_id"], site_id=None, current_category=s["category"])
            if s["category"] != prim:
                row["notes"].append(
                    f"Hoy es {TACHOS[s['category']]['color']}; la basura de su zona es sobre todo "
                    f"{TACHOS[prim]['label'].lower()}: cambiar a {TACHOS[prim]['color']} o sumar un tacho {TACHOS[prim]['color']}."
                )
            if s["condition"] in ("danado", "sin_tapa"):
                row["notes"].append("Estado: " + ("dañado" if s["condition"] == "danado" else "sin tapa") + " → reparar o reemplazar.")
        elif j in moves:
            src = sites.iloc[moves[j]]
            dist = float(np.hypot(src["x"] - s["x"], src["y"] - s["y"]))
            row.update(action="reubicar", bin_id=src["ref_id"], site_id=s["ref_id"], current_category=src["category"],
                       from_lat=float(src["lat"]), from_lon=float(src["lon"]), move_m=dist)
            if src["category"] != prim:
                row["notes"].append(f"El tacho que se mueve es {TACHOS[src['category']]['color']}: rotularlo/pintarlo de {TACHOS[prim]['color']}.")
        else:
            row.update(action="nuevo", bin_id=None, site_id=s["ref_id"], current_category=None)
        if row["secondary"]:
            row["notes"].append(
                "Conviene un punto doble: también " + ", ".join(f"{TACHOS[c]['color']} ({TACHOS[c]['label'].lower()})" for c in row["secondary"]) + "."
            )
        if isinstance(s.get("description"), str):
            row["description"] = s["description"]
        plan_rows.append(row)
    order = {"mantener": 0, "reubicar": 1, "nuevo": 2}
    plan = pd.DataFrame(plan_rows)
    if len(plan):
        plan = plan.sort_values(["action", "covered_weight"], key=lambda c: c.map(order) if c.name == "action" else -c)
        plan = plan.reset_index(drop=True)
    moved = set(moves.values())
    surplus = sites.iloc[[j for j in spare_idx if j not in moved]][["ref_id", "lat", "lon", "category", "color", "condition"]]
    surplus = surplus.rename(columns={"ref_id": "bin_id"}).reset_index(drop=True)
    # Basura que SOLO ese tacho cubría (queda sin cubrir al retirarlo). Suele ser 0
    # en los redundantes; si no lo es, el informe lo advierte.
    surplus["lost_weight"] = [float(w[a[:, j] & ~after].sum()) for j in spare_idx if j not in moved]
    surplus["covered_weight"] = [float(w[a[:, j]].sum()) for j in spare_idx if j not in moved]

    zones = zones.copy()
    if len(zones):
        zones["covered_before_pct"] = [100 * w[(labels == z) & before].sum() / w[labels == z].sum() for z in zones["zone"]]
        zones["covered_after_pct"] = [100 * w[(labels == z) & after].sum() / w[labels == z].sum() for z in zones["zone"]]

    acts = plan["action"].value_counts().to_dict() if len(plan) else {}
    summary = {
        "n_reports": int(len(reports)),
        "total_weight": total_w,
        "n_zones": int(len(zones)),
        "noise_reports": int((reports["zone"] == -1).sum()) if len(reports) else 0,
        "noise_weight": float(w[labels == -1].sum()) if len(reports) else 0.0,
        "existing_bins": int(existing.sum()),
        "candidate_sites": int(is_new.sum()),
        "recommended": p_star,
        "recommended_strict": p_strict,
        "strict_covered_pct": 100 * covered_weight(a, w, strict) / total_w if total_w else 0.0,
        "keep": int(acts.get("mantener", 0)),
        "relocate": int(acts.get("reubicar", 0)),
        "new": int(acts.get("nuevo", 0)),
        "surplus": int(len(surplus)),
        "covered_before_weight": float(w[before].sum()),
        "covered_after_weight": float(w[after].sum()),
        "covered_before_pct": 100 * float(w[before].sum()) / total_w if total_w else 0.0,
        "covered_after_pct": 100 * float(w[after].sum()) / total_w if total_w else 0.0,
        "zone_weight": float(w[in_zone].sum()),
        "zone_coverable_weight": float(w[in_zone & coverable].sum()),
        "zone_covered_before_pct": 100 * float(w[in_zone & before].sum()) / float(w[in_zone].sum()) if in_zone.any() else 0.0,
        "zone_covered_after_pct": 100 * float(w[in_zone & after].sum()) / float(w[in_zone].sum()) if in_zone.any() else 0.0,
        "elbow_p": elbow,
        "uncoverable_reports": int(len(uncoverable)),
    }
    return Result(params=params, eps_m=eps, eps_auto=eps_auto, k_distances=kd, reports=reports, zones=zones,
                  sites=sites, plan=plan, surplus=surplus, curve=curve, summary=summary,
                  uncoverable=uncoverable.reset_index(drop=True), warnings=notes)


def params_dict(p: Params) -> dict:
    d = asdict(p)
    d["eps_bounds"] = list(p.eps_bounds)
    return d
