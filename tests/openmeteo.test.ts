import { beforeEach, describe, expect, it, vi } from "vitest";
import { aqiLevel, aqiScalePosition } from "@/lib/aqi";
import { uvLevel, uvScalePosition } from "@/lib/uv";
import {
  CACHE_TTL_MS,
  OpenMeteoError,
  REGION_POINTS,
  STALE_MAX_MS,
  clearOpenMeteoCache,
  currentHourIndex,
  dailyPeak,
  getAirQuality,
  getRegionalUV,
  getUV,
  hoursOfDay,
  nextDay,
  nextEvery,
  roundCoord,
  uvDisplayDay,
} from "@/lib/openmeteo";

function hourly(day: string, n = 48) {
  return Array.from({ length: n }, (_, i) => {
    const d = i < 24 ? day : nextDay(day);
    return `${d}T${String(i % 24).padStart(2, "0")}:00`;
  });
}

function airResponse() {
  const time = hourly("2026-12-02");
  return {
    latitude: -1.7,
    longitude: -78.7,
    current: {
      time: "2026-12-02T10:15",
      us_aqi: 42,
      pm2_5: 8.4,
      pm10: 15,
      ozone: 61,
      nitrogen_dioxide: 6,
      us_aqi_pm2_5: 35,
      us_aqi_pm10: 14,
      us_aqi_ozone: 60,
      us_aqi_nitrogen_dioxide: 5,
    },
    hourly: { time, us_aqi: time.map((_, i) => i) },
  };
}

function okFetch(body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
}

beforeEach(() => clearOpenMeteoCache());

describe("escalas", () => {
  it("AQI de EE. UU. por tramos", () => {
    expect(aqiLevel(0).id).toBe("good");
    expect(aqiLevel(50).id).toBe("good");
    expect(aqiLevel(51).id).toBe("moderate");
    expect(aqiLevel(150).id).toBe("usg");
    expect(aqiLevel(201).id).toBe("very_unhealthy");
    expect(aqiLevel(450).id).toBe("hazardous");
    expect(aqiScalePosition(0)).toBe(0);
    expect(aqiScalePosition(50)).toBeCloseTo(1 / 6);
    expect(aqiScalePosition(999)).toBe(1);
  });

  it("UV según la OMS, redondeando", () => {
    expect(uvLevel(2.4).id).toBe("low");
    expect(uvLevel(2.5).id).toBe("moderate");
    expect(uvLevel(7).id).toBe("high");
    expect(uvLevel(10.4).id).toBe("very_high");
    expect(uvLevel(16).id).toBe("extreme");
    expect(uvLevel(-1).id).toBe("low");
    expect(uvScalePosition(50)).toBeLessThanOrEqual(1);
  });
});

describe("series horarias", () => {
  const time = hourly("2026-12-02");
  const values = time.map((_, i) => i);

  it("encuentra la hora actual por current.time", () => {
    expect(currentHourIndex(time, "2026-12-02T10:15")).toBe(10);
    expect(currentHourIndex(time, "2030-01-01T00:00")).toBe(-1);
  });

  it("próximas 24 h cada 3 h", () => {
    const pts = nextEvery(time, values, "2026-12-02T22:00", 3, 8);
    expect(pts.map((p) => p.value)).toEqual([22, 25, 28, 31, 34, 37, 40, 43]);
  });

  it("horas 7–17 de un día y pico", () => {
    const hrs = hoursOfDay(time, values, "2026-12-03");
    expect(hrs).toHaveLength(11);
    expect(hrs[0].time).toBe("2026-12-03T07:00");
    expect(dailyPeak(time, values, "2026-12-02")).toEqual({ time: "2026-12-02T23:00", value: 23 });
    expect(dailyPeak(time, values.map(() => null), "2026-12-02")).toBeNull();
  });

  it("de noche la pantalla UV muestra mañana", () => {
    expect(uvDisplayDay("2026-12-31T19:00")).toEqual({ day: "2027-01-01", isTomorrow: true });
    expect(uvDisplayDay("2026-12-02T12:00")).toEqual({ day: "2026-12-02", isTomorrow: false });
  });
});

describe("cliente Open-Meteo", () => {
  it("pide la Air Quality API con zona horaria de Ecuador y coordenadas redondeadas", async () => {
    const fetchImpl = okFetch(airResponse());
    const data = await getAirQuality(-1.654457, -78.679889, { fetchImpl, now: () => 1000 });
    const url = new URL(String((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://air-quality-api.open-meteo.com/v1/air-quality");
    expect(url.searchParams.get("timezone")).toBe("America/Guayaquil");
    expect(url.searchParams.get("latitude")).toBe("-1.65");
    expect(url.searchParams.get("current")).toContain("us_aqi");
    expect(data.current.usAqi).toBe(42);
    expect(data.current.aqiOzone).toBe(60);
    expect(data.hourly.usAqi).toHaveLength(48);
  });

  it("usa la caché 10 minutos y luego vuelve a pedir", async () => {
    const fetchImpl = okFetch(airResponse());
    let now = 0;
    await getAirQuality(-1.65, -78.68, { fetchImpl, now: () => now });
    now = CACHE_TTL_MS - 1;
    await getAirQuality(-1.65, -78.68, { fetchImpl, now: () => now });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now = CACHE_TTL_MS + 1;
    await getAirQuality(-1.65, -78.68, { fetchImpl, now: () => now });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("UV viene de la misma API (uv_index)", async () => {
    const time = hourly("2026-12-02");
    const fetchImpl = okFetch({
      latitude: -1.7,
      longitude: -78.7,
      current: { time: "2026-12-02T12:00", uv_index: 9.4, uv_index_clear_sky: 15 },
      hourly: { time, uv_index: time.map(() => 1), uv_index_clear_sky: time.map(() => 2) },
    });
    const uv = await getUV(-1.65, -78.68, { fetchImpl });
    expect(uv.current.uvIndex).toBe(9.4);
    const url = String((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
    expect(url).toContain("air-quality-api.open-meteo.com");
    expect(url).toContain("uv_index");
  });

  it("regional: una petición con varias ubicaciones", async () => {
    const time = hourly("2026-12-02");
    const one = { latitude: 0, longitude: 0, current: { uv_index: 0 }, hourly: { time, uv_index: time.map(() => 5) } };
    const fetchImpl = okFetch(REGION_POINTS.map(() => one));
    const r = await getRegionalUV({ fetchImpl });
    expect(r.points.map((p) => p.name)).toEqual(["Guayaquil", "Manta", "Quito", "Riobamba", "Cuenca", "Puyo", "Tena"]);
    const url = new URL(String((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]));
    expect(url.searchParams.get("latitude")?.split(",")).toHaveLength(REGION_POINTS.length);
  });

  it("errores de la API y de red se convierten en mensajes en español", async () => {
    const bad = vi.fn(
      async () => new Response(JSON.stringify({ error: true, reason: "Parámetro inválido" }), { status: 400 }),
    ) as unknown as typeof fetch;
    await expect(getAirQuality(0, 0, { fetchImpl: bad })).rejects.toThrow(/Parámetro inválido/);
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(getUV(1, 1, { fetchImpl: offline })).rejects.toBeInstanceOf(OpenMeteoError);
  });

  it("sin conexión devuelve el último dato guardado (marcado stale) hasta 24 h", async () => {
    let now = 0;
    await getAirQuality(-1.65, -78.68, { fetchImpl: okFetch(airResponse()), now: () => now });
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    now = CACHE_TTL_MS + 1;
    const old = await getAirQuality(-1.65, -78.68, { fetchImpl: offline, now: () => now });
    expect(old.stale).toBe(true);
    expect(old.current.usAqi).toBe(42);
    expect(old.fetchedAt).toBe(0);
    // "Reintentar" (force) tampoco rompe la pantalla si sigue sin conexión.
    const forced = await getAirQuality(-1.65, -78.68, { fetchImpl: offline, now: () => now, force: true });
    expect(forced.stale).toBe(true);
    now = STALE_MAX_MS + 1;
    await expect(getAirQuality(-1.65, -78.68, { fetchImpl: offline, now: () => now })).rejects.toBeInstanceOf(
      OpenMeteoError,
    );
  });

  it("redondea a 2 decimales (~1 km)", () => {
    expect(roundCoord(-1.654457)).toBe(-1.65);
    expect(roundCoord(-78.679889)).toBe(-78.68);
  });
});
