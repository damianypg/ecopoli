"""Simplifica el polígono del campus ESPOCH descargado de Nominatim (OSM way 268181656).

Uso: python3 -I scripts/simplify-campus.py logs/nominatim/q.json
Imprime el polígono simplificado (Douglas-Peucker) y el área aproximada en hectáreas.
"""

import json
import math
import sys


def dp(p, eps):
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]

    def dist(c):
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy) or 1e-12
        return abs(dy * c[0] - dx * c[1] + b[0] * a[1] - b[1] * a[0]) / length

    i, m = max(((i, dist(c)) for i, c in enumerate(p[1:-1], 1)), key=lambda t: t[1])
    if m > eps:
        return dp(p[: i + 1], eps)[:-1] + dp(p[i:], eps)
    return [a, b]


def area_ha(pts):
    r = 6371000
    lat0 = math.radians(pts[0][1])
    xy = [(math.radians(x) * r * math.cos(lat0), math.radians(y) * r) for x, y in pts]
    s = sum(xy[i][0] * xy[i + 1][1] - xy[i + 1][0] * xy[i][1] for i in range(len(xy) - 1))
    return abs(s) / 2 / 1e4


def main():
    data = json.load(open(sys.argv[1]))[0]
    pts = data["geojson"]["coordinates"][0]
    eps = float(sys.argv[2]) if len(sys.argv) > 2 else 0.00015
    # Anillo cerrado: se parte en el vértice más lejano al primero y se simplifica cada mitad.
    far = max(range(len(pts)), key=lambda i: math.dist(pts[0], pts[i]))
    simple = dp(pts[: far + 1], eps)[:-1] + dp(pts[far:], eps)
    print("original:", len(pts), "simplificado:", len(simple))
    print("area original ha:", round(area_ha(pts), 1), "simplificada ha:", round(area_ha(simple), 1))
    print(json.dumps([[round(x, 6), round(y, 6)] for x, y in simple]))


if __name__ == "__main__":
    main()
