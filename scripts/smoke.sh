#!/usr/bin/env bash
# Prueba rápida de humo: bash scripts/smoke.sh [base_url]
#   Servidor:      bash scripts/smoke.sh http://localhost:3101
#   GitHub Pages:  bash scripts/smoke.sh https://damianypg.github.io/ecopoli
# En la versión estática las páginas terminan en "/" (trailingSlash).
set -u
BASE="${1:-http://localhost:3101}"
BASE="${BASE%/}"
for _ in $(seq 1 15); do curl -s -o /dev/null "$BASE/" && break; sleep 1; done
for p in / /aire/ /uv/ /mapa/ /reportar/ /clasificar/ /acerca/ /admin/informe/ \
  /data/tachos-resultado.json /sw.js /manifest.webmanifest /qr.svg \
  /models/residuos/model.json /models/residuos/labels.json; do
  printf "%s %s\n" "$(curl -sL -o /dev/null -w '%{http_code}' "$BASE$p")" "$p"
done
