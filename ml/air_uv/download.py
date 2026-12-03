"""Descarga el histórico horario de calidad del aire y UV para Riobamba (Open-Meteo / CAMS).

Uso (desde la raíz del proyecto):
    .venv/bin/python ml/air_uv/download.py            # todo el histórico hasta ayer
    .venv/bin/python ml/air_uv/download.py --start 2024-01-01

Qué descarga:
  Air Quality API de Open-Meteo (https://open-meteo.com/en/docs/air-quality-api), que
  para Ecuador sirve el modelo global CAMS. Para Riobamba hay datos desde el
  2022-08-03 19:00 (hora de Ecuador); antes de esa fecha la API devuelve vacío.
  Se pide por tramos de 6 meses para no hacer peticiones gigantes.

Salida:
  ml/air_uv/data/riobamba_aire_uv_horario.csv   (una fila por hora)
  ml/air_uv/data/descarga.json                   (metadatos: fecha, URL, filas)

Licencia de los datos: CC-BY 4.0 (Open-Meteo) · Copernicus Atmosphere Monitoring Service.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
import requests

URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
TIMEZONE = "America/Guayaquil"
# Centro de Riobamba (no del campus): el histórico describe la ciudad.
LAT, LON = -1.6636, -78.6546
FIRST_DAY = date(2022, 8, 3)  # primer día con datos para este punto (verificado 2026-12-02)
VARIABLES = [
    "pm2_5",
    "pm10",
    "ozone",
    "nitrogen_dioxide",
    "carbon_monoxide",
    "us_aqi",
    "uv_index",
    "uv_index_clear_sky",
]
DATA_DIR = Path(__file__).resolve().parent / "data"
OUT_CSV = DATA_DIR / "riobamba_aire_uv_horario.csv"


def chunks(start: date, end: date, months: int = 6):
    """Parte [start, end] en tramos de ~`months` meses (fechas inclusivas)."""
    cur = start
    while cur <= end:
        nxt = (pd.Timestamp(cur) + pd.DateOffset(months=months)).date()
        stop = min(nxt - timedelta(days=1), end)
        yield cur, stop
        cur = stop + timedelta(days=1)


def fetch_chunk(start: date, end: date, session: requests.Session, retries: int = 2) -> pd.DataFrame:
    params = {
        "latitude": LAT,
        "longitude": LON,
        "hourly": ",".join(VARIABLES),
        "timezone": TIMEZONE,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
    }
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            res = session.get(URL, params=params, timeout=60)
            res.raise_for_status()
            body = res.json()
            if body.get("error"):
                raise RuntimeError(body.get("reason"))
            return pd.DataFrame(body["hourly"])
        except Exception as err:  # noqa: BLE001 - se reintenta una vez y luego se informa
            last_error = err
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"Falló la descarga {start}..{end}: {last_error}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--start", type=date.fromisoformat, default=FIRST_DAY)
    parser.add_argument("--end", type=date.fromisoformat, default=date.today() - timedelta(days=1))
    args = parser.parse_args(argv)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    session.headers["User-Agent"] = "EcoPoli-ESPOCH/0.1 (proyecto academico)"

    parts = []
    for a, b in chunks(args.start, args.end):
        print(f"Descargando {a} → {b} …", flush=True)
        parts.append(fetch_chunk(a, b, session))
        time.sleep(1)  # cortesía con la API gratuita

    df = pd.concat(parts, ignore_index=True)
    df = df.drop_duplicates(subset="time").sort_values("time")
    df.to_csv(OUT_CSV, index=False)

    meta = {
        "descargado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "fuente": URL,
        "modelo": "CAMS global (Copernicus), servido por Open-Meteo",
        "licencia": "CC-BY 4.0",
        "latitud": LAT,
        "longitud": LON,
        "zona_horaria": TIMEZONE,
        "desde": args.start.isoformat(),
        "hasta": args.end.isoformat(),
        "filas": int(len(df)),
        "variables": VARIABLES,
    }
    (DATA_DIR / "descarga.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Listo: {len(df)} filas en {OUT_CSV.relative_to(Path.cwd()) if OUT_CSV.is_relative_to(Path.cwd()) else OUT_CSV}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
