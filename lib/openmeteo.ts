/**
 * Cliente de Open-Meteo para calidad del aire y radiación UV.
 *
 * Fuente: Air Quality API (https://open-meteo.com/en/docs/air-quality-api), que usa
 * los modelos de Copernicus CAMS. Revisado el 2026-12-02:
 *  - Admite `current`, `hourly`, `timezone`, `forecast_days` (0–7) y `past_days` (0–92).
 *  - `uv_index` y `uv_index_clear_sky` están en esta misma API (valor instantáneo).
 *    La Forecast API también tiene `uv_index` (media de la hora anterior), pero para
 *    Riobamba da picos despejados ~40 % más bajos que CAMS; se usa la Air Quality API
 *    para aire y UV (ver DECISIONES.md, fase 3).
 *  - Varias ubicaciones en una sola petición separando lat/lon por comas.
 *
 * Licencia: CC-BY 4.0 (Open-Meteo) · datos Copernicus CAMS. La app muestra la atribución.
 *
 * Privacidad: las coordenadas se redondean a 2 decimales (~1 km) antes de enviarlas.
 * Caché: 10 minutos en memoria y en localStorage, por ubicación redondeada.
 */

export const AIR_QUALITY_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const TIMEZONE = "America/Guayaquil";
export const CACHE_TTL_MS = 10 * 60 * 1000;
const STORAGE_PREFIX = "ecopoli:om:v1:";

type Num = number | null;

export interface AirQuality {
  fetchedAt: number;
  /** true si Open-Meteo no respondió y se muestra el último dato guardado. */
  stale?: boolean;
  /** Punto de la malla del modelo que respondió (no tu ubicación exacta). */
  gridLat: number;
  gridLon: number;
  current: {
    /** Hora local de Ecuador, "YYYY-MM-DDTHH:mm". */
    time: string;
    usAqi: Num;
    pm2_5: Num;
    pm10: Num;
    ozone: Num;
    no2: Num;
    /** Sub-índice US AQI de cada contaminante (para colorear su indicador). */
    aqiPm2_5: Num;
    aqiPm10: Num;
    aqiOzone: Num;
    aqiNo2: Num;
  };
  hourly: { time: string[]; usAqi: Num[] };
}

export interface UVData {
  fetchedAt: number;
  stale?: boolean;
  gridLat: number;
  gridLon: number;
  current: { time: string; uvIndex: Num; uvIndexClearSky: Num };
  hourly: { time: string[]; uvIndex: Num[]; uvIndexClearSky: Num[] };
}

export interface RegionPoint {
  id: string;
  name: string;
  region: "Costa" | "Sierra" | "Amazonía";
  lat: number;
  lon: number;
}

export interface RegionalUV {
  fetchedAt: number;
  stale?: boolean;
  points: (RegionPoint & { current: Num; hourlyTime: string[]; hourly: Num[] })[];
}

/** Ciudades del mapa de UV de Ecuador (Costa, Sierra y Amazonía; coordenadas del centro urbano). */
export const REGION_POINTS: readonly RegionPoint[] = [
  { id: "guayaquil", name: "Guayaquil", region: "Costa", lat: -2.19, lon: -79.89 },
  { id: "manta", name: "Manta", region: "Costa", lat: -0.95, lon: -80.73 },
  { id: "quito", name: "Quito", region: "Sierra", lat: -0.18, lon: -78.47 },
  { id: "riobamba", name: "Riobamba", region: "Sierra", lat: -1.66, lon: -78.65 },
  { id: "cuenca", name: "Cuenca", region: "Sierra", lat: -2.9, lon: -79.0 },
  { id: "puyo", name: "Puyo", region: "Amazonía", lat: -1.49, lon: -77.99 },
  { id: "tena", name: "Tena", region: "Amazonía", lat: -0.99, lon: -77.81 },
];

export class OpenMeteoError extends Error {}

export function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

// ---------------------------------------------------------------- caché

const memoryCache = new Map<string, { at: number; data: unknown }>();

function readCache<T>(key: string, now: number): T | null {
  const mem = memoryCache.get(key);
  if (mem && now - mem.at < CACHE_TTL_MS) return mem.data as T;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const stored = JSON.parse(raw) as { at: number; data: T };
    if (now - stored.at >= CACHE_TTL_MS) return null;
    memoryCache.set(key, stored);
    return stored.data;
  } catch {
    return null;
  }
}

function writeCache(key: string, at: number, data: unknown) {
  memoryCache.set(key, { at, data });
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({ at, data }));
  } catch {
    // Cuota llena o modo privado: basta con la caché en memoria.
  }
}

/** Solo para pruebas. */
export function clearOpenMeteoCache() {
  memoryCache.clear();
}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Ignora la caché (botón "Reintentar"). */
  force?: boolean;
}

/** Edad máxima de un dato viejo que se muestra si Open-Meteo no responde. */
export const STALE_MAX_MS = 24 * 60 * 60 * 1000;

/** Último dato guardado aunque esté vencido (hasta STALE_MAX_MS), para cuando no hay conexión. */
function readStale<T>(key: string, now: number): T | null {
  let entry = memoryCache.get(key) as { at: number; data: T } | undefined;
  if (!entry && typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      if (raw) entry = JSON.parse(raw) as { at: number; data: T };
    } catch {
      entry = undefined;
    }
  }
  if (!entry || now - entry.at >= STALE_MAX_MS) return null;
  return entry.data;
}

/**
 * Caché de 10 min. Si la red o Open-Meteo fallan, devuelve el último dato guardado
 * (marcado `stale: true`) en vez de un error; la UI avisa que no está actualizado.
 */
async function cached<T extends { stale?: boolean }>(
  key: string,
  opts: FetchOptions,
  load: () => Promise<T>,
): Promise<T> {
  const now = (opts.now ?? Date.now)();
  if (!opts.force) {
    const hit = readCache<T>(key, now);
    if (hit) return hit;
  }
  try {
    const data = await load();
    writeCache(key, now, data);
    return data;
  } catch (err) {
    const old = readStale<T>(key, now);
    if (old) return { ...old, stale: true };
    throw err;
  }
}

async function requestJson(params: Record<string, string>, fetchImpl: typeof fetch): Promise<unknown> {
  const url = `${AIR_QUALITY_URL}?${new URLSearchParams(params).toString()}`;
  let res: Response;
  try {
    res = await fetchImpl(url);
  } catch {
    throw new OpenMeteoError("No se pudo conectar con Open-Meteo. Revisa tu conexión.");
  }
  const body = (await res.json().catch(() => null)) as { error?: boolean; reason?: string } | null;
  if (!res.ok || !body || body.error) {
    throw new OpenMeteoError(`Open-Meteo respondió con error${body?.reason ? `: ${body.reason}` : ` (${res.status})`}.`);
  }
  return body;
}

// ---------------------------------------------------------------- parseo

type Raw = {
  latitude: number;
  longitude: number;
  current?: Record<string, unknown>;
  hourly?: Record<string, unknown>;
};

function num(value: unknown): Num {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numArray(value: unknown, length: number): Num[] {
  const arr = Array.isArray(value) ? value : [];
  return Array.from({ length }, (_, i) => num(arr[i]));
}

function times(raw: Raw): string[] {
  const t = raw.hourly?.time;
  if (!Array.isArray(t)) throw new OpenMeteoError("Respuesta de Open-Meteo sin serie horaria.");
  return t.map(String);
}

export function parseAirQuality(raw: Raw, fetchedAt: number): AirQuality {
  const c = raw.current ?? {};
  const time = times(raw);
  return {
    fetchedAt,
    gridLat: raw.latitude,
    gridLon: raw.longitude,
    current: {
      time: String(c.time ?? ""),
      usAqi: num(c.us_aqi),
      pm2_5: num(c.pm2_5),
      pm10: num(c.pm10),
      ozone: num(c.ozone),
      no2: num(c.nitrogen_dioxide),
      aqiPm2_5: num(c.us_aqi_pm2_5),
      aqiPm10: num(c.us_aqi_pm10),
      aqiOzone: num(c.us_aqi_ozone),
      aqiNo2: num(c.us_aqi_nitrogen_dioxide),
    },
    hourly: { time, usAqi: numArray(raw.hourly?.us_aqi, time.length) },
  };
}

export function parseUV(raw: Raw, fetchedAt: number): UVData {
  const c = raw.current ?? {};
  const time = times(raw);
  return {
    fetchedAt,
    gridLat: raw.latitude,
    gridLon: raw.longitude,
    current: { time: String(c.time ?? ""), uvIndex: num(c.uv_index), uvIndexClearSky: num(c.uv_index_clear_sky) },
    hourly: {
      time,
      uvIndex: numArray(raw.hourly?.uv_index, time.length),
      uvIndexClearSky: numArray(raw.hourly?.uv_index_clear_sky, time.length),
    },
  };
}

// ---------------------------------------------------------------- API pública

const AIR_CURRENT = [
  "us_aqi",
  "pm2_5",
  "pm10",
  "ozone",
  "nitrogen_dioxide",
  "us_aqi_pm2_5",
  "us_aqi_pm10",
  "us_aqi_ozone",
  "us_aqi_nitrogen_dioxide",
].join(",");

export async function getAirQuality(lat: number, lon: number, opts: FetchOptions = {}): Promise<AirQuality> {
  const la = roundCoord(lat);
  const lo = roundCoord(lon);
  return cached<AirQuality>(`air:${la},${lo}`, opts, async () => {
    const raw = await requestJson(
      {
        latitude: String(la),
        longitude: String(lo),
        current: AIR_CURRENT,
        hourly: "us_aqi",
        timezone: TIMEZONE,
        forecast_days: "2",
      },
      opts.fetchImpl ?? fetch,
    );
    return parseAirQuality(raw as Raw, (opts.now ?? Date.now)());
  });
}

export async function getUV(lat: number, lon: number, opts: FetchOptions = {}): Promise<UVData> {
  const la = roundCoord(lat);
  const lo = roundCoord(lon);
  return cached<UVData>(`uv:${la},${lo}`, opts, async () => {
    const raw = await requestJson(
      {
        latitude: String(la),
        longitude: String(lo),
        current: "uv_index,uv_index_clear_sky",
        hourly: "uv_index,uv_index_clear_sky",
        timezone: TIMEZONE,
        forecast_days: "2",
      },
      opts.fetchImpl ?? fetch,
    );
    return parseUV(raw as Raw, (opts.now ?? Date.now)());
  });
}

/** UV de los puntos de REGION_POINTS en una sola petición. */
export async function getRegionalUV(opts: FetchOptions = {}): Promise<RegionalUV> {
  return cached<RegionalUV>("uv:region:v2", opts, async () => {
    const raw = await requestJson(
      {
        latitude: REGION_POINTS.map((p) => p.lat).join(","),
        longitude: REGION_POINTS.map((p) => p.lon).join(","),
        current: "uv_index",
        hourly: "uv_index",
        timezone: TIMEZONE,
        forecast_days: "2",
      },
      opts.fetchImpl ?? fetch,
    );
    const list = (Array.isArray(raw) ? raw : [raw]) as Raw[];
    if (list.length !== REGION_POINTS.length) throw new OpenMeteoError("Respuesta regional incompleta.");
    return {
      fetchedAt: (opts.now ?? Date.now)(),
      points: REGION_POINTS.map((p, i) => {
        const t = times(list[i]);
        return {
          ...p,
          current: num(list[i].current?.uv_index),
          hourlyTime: t,
          hourly: numArray(list[i].hourly?.uv_index, t.length),
        };
      }),
    };
  });
}

// ---------------------------------------------------------------- utilidades de series

/** Índice de la hora en curso dentro de la serie horaria (por la hora de `current.time`). */
export function currentHourIndex(hourlyTime: string[], currentTime: string): number {
  const hourKey = currentTime.slice(0, 13); // "YYYY-MM-DDTHH"
  const idx = hourlyTime.findIndex((t) => t.slice(0, 13) === hourKey);
  return idx;
}

export interface SeriesPoint {
  time: string;
  value: number | null;
}

/** Próximas `count` muestras cada `step` horas desde la hora actual (para "próximas 24 h cada 3 h"). */
export function nextEvery(hourlyTime: string[], values: Num[], currentTime: string, step = 3, count = 8): SeriesPoint[] {
  const start = currentHourIndex(hourlyTime, currentTime);
  if (start < 0) return [];
  const out: SeriesPoint[] = [];
  for (let k = 0; k < count; k++) {
    const i = start + k * step;
    if (i >= hourlyTime.length) break;
    out.push({ time: hourlyTime[i], value: values[i] });
  }
  return out;
}

/** Horas `fromHour`..`toHour` (inclusive) de un día "YYYY-MM-DD". */
export function hoursOfDay(hourlyTime: string[], values: Num[], day: string, fromHour = 7, toHour = 17): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  hourlyTime.forEach((t, i) => {
    if (!t.startsWith(day)) return;
    const h = Number(t.slice(11, 13));
    if (h >= fromHour && h <= toHour) out.push({ time: t, value: values[i] });
  });
  return out;
}

/** Máximo de un día y la hora en que ocurre. */
export function dailyPeak(hourlyTime: string[], values: Num[], day: string): SeriesPoint | null {
  let best: { time: string; value: number } | null = null;
  for (let i = 0; i < hourlyTime.length; i++) {
    const v = values[i];
    if (!hourlyTime[i].startsWith(day) || v === null) continue;
    if (!best || best.value < v) best = { time: hourlyTime[i], value: v };
  }
  return best;
}

/** Día siguiente a "YYYY-MM-DD" (sin depender de la zona horaria del dispositivo). */
export function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Día que conviene mostrar en la pantalla UV: hoy, o mañana desde las 18 h
 * (de noche el sol de hoy ya no importa).
 */
export function uvDisplayDay(currentTime: string): { day: string; isTomorrow: boolean } {
  const today = currentTime.slice(0, 10);
  const hour = Number(currentTime.slice(11, 13));
  return hour >= 18 ? { day: nextDay(today), isTomorrow: true } : { day: today, isTomorrow: false };
}

export function hourLabel(time: string): string {
  return `${Number(time.slice(11, 13))}h`;
}
