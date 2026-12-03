"use client";

import { AlertIcon, CheckIcon } from "@/components/icons";
import { AQI_LEVELS, aqiLevel, aqiScalePosition } from "@/lib/aqi";
import { getAirQuality, hourLabel, nextEvery, type AirQuality } from "@/lib/openmeteo";
import { updatedAgo, useNowMinute, useOpenMeteo } from "@/lib/useOpenMeteo";
import { DataAttribution, ErrorCard, LocationNotice, ScreenHeader, Skeleton, StaleNotice } from "./Common";

const loadAir = (lat: number, lon: number, force: boolean) => getAirQuality(lat, lon, { force });

export default function AirScreen() {
  const { data, error, loading, retry, location } = useOpenMeteo(loadAir);
  const nowMinute = useNowMinute();

  const subtitle = data
    ? `${location.label} · ${updatedAgo(data.fetchedAt, nowMinute)}`
    : `${location.label} · cargando…`;

  return (
    <main className="flex flex-col gap-[18px] px-5 pt-7" aria-busy={loading}>
      <ScreenHeader title="Calidad del aire" subtitle={subtitle} />
      <LocationNotice location={location} />
      {data?.stale && <StaleNotice fetchedAt={data.fetchedAt} onRetry={retry} />}

      {error && !data ? (
        <ErrorCard message={error} onRetry={retry} />
      ) : !data ? (
        <>
          <Skeleton className="h-[164px]" />
          <Skeleton className="h-[120px]" />
          <Skeleton className="h-[96px]" />
        </>
      ) : (
        <AirContent data={data} />
      )}

      <DataAttribution />
    </main>
  );
}

function AirContent({ data }: { data: AirQuality }) {
  const aqi = data.current.usAqi;
  const level = aqi === null ? null : aqiLevel(aqi);
  const forecast = nextEvery(data.hourly.time, data.hourly.usAqi, data.current.time, 3, 8);

  return (
    <>
      {/* Índice principal y escala */}
      <section className="flex flex-col gap-4 rounded-3xl border border-line bg-page p-5" aria-labelledby="aqi-title">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 id="aqi-title" className="text-[13px] font-semibold text-muted">
              Índice de calidad del aire (AQI de EE. UU.)
            </h2>
            <span className="text-[56px] leading-none font-extrabold tracking-[-2px]">{aqi ?? "—"}</span>
          </div>
          {level && (
            <span
              className="rounded-[14px] px-3.5 py-2 text-center text-[15px] font-bold"
              style={{ background: level.badgeBg, color: level.badgeFg }}
            >
              {level.label}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <div className="relative grid grid-cols-6 gap-1" aria-hidden>
            {AQI_LEVELS.map((l) => (
              <span key={l.id} className="h-2.5 rounded-[5px]" style={{ background: l.color }} />
            ))}
            {aqi !== null && (
              <span
                className="absolute -top-[5px] h-5 w-5 -translate-x-1/2 rounded-full border-[3px] border-ink bg-white"
                style={{ left: `${aqiScalePosition(aqi) * 100}%` }}
              />
            )}
          </div>
          <div className="flex justify-between text-[11px] font-semibold text-muted" aria-hidden>
            <span>Buena</span>
            <span>Moderada</span>
            <span>Dañina</span>
            <span>Peligrosa</span>
          </div>
        </div>
      </section>

      {/* Contaminantes */}
      <section className="flex flex-col gap-2.5" aria-labelledby="pol-title">
        <h2 id="pol-title" className="text-[17px] font-bold">
          Contaminantes
        </h2>
        <ul className="grid grid-cols-4 gap-2">
          <Pollutant name="PM2.5" value={data.current.pm2_5} subAqi={data.current.aqiPm2_5} />
          <Pollutant name="PM10" value={data.current.pm10} subAqi={data.current.aqiPm10} />
          <Pollutant name="O₃" value={data.current.ozone} subAqi={data.current.aqiOzone} />
          <Pollutant name="NO₂" value={data.current.no2} subAqi={data.current.aqiNo2} />
        </ul>
        <p className="text-[11px] text-muted">
          El punto de color indica el nivel de cada contaminante en la misma escala AQI.
        </p>
      </section>

      {/* Recomendación */}
      {level && (
        <section className="flex items-start gap-3 rounded-[20px] p-4" style={{ background: level.badgeBg }}>
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
            style={{ background: level.id === "good" ? "#1F5E43" : "#16181D" }}
          >
            {level.id === "good" ? <CheckIcon size={18} strokeWidth={2.4} /> : <AlertIcon size={18} strokeWidth={2.4} />}
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="text-[15px] font-bold" style={{ color: level.id === "hazardous" ? "#FFFFFF" : "#16181D" }}>
              {level.advice.title}
            </h2>
            <p
              className="text-[13px] leading-[1.45]"
              style={{ color: level.id === "hazardous" ? "#FFFFFF" : level.id === "good" ? "#2F4A3C" : level.badgeFg }}
            >
              {level.advice.text}
            </p>
          </div>
        </section>
      )}

      {/* Próximas 24 h */}
      {forecast.length > 0 && <Forecast points={forecast} />}
    </>
  );
}

function Pollutant({ name, value, subAqi }: { name: string; value: number | null; subAqi: number | null }) {
  const level = subAqi === null ? null : aqiLevel(subAqi);
  return (
    <li className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-page px-2 py-3">
      <span className="text-[12px] font-bold text-muted">{name}</span>
      <span className="text-[20px] font-extrabold">{value === null ? "—" : Math.round(value)}</span>
      <span className="text-[10px] text-muted">µg/m³</span>
      {level && (
        <span className="h-2 w-2 rounded-full" style={{ background: level.color }} title={level.label}>
          <span className="sr-only">Nivel {level.label}</span>
        </span>
      )}
    </li>
  );
}

function Forecast({ points }: { points: { time: string; value: number | null }[] }) {
  const max = Math.max(100, ...points.map((p) => p.value ?? 0));
  return (
    <section className="flex flex-col gap-3 rounded-[20px] border border-line bg-page p-4" aria-labelledby="fc-title">
      <div className="flex items-center justify-between">
        <h2 id="fc-title" className="text-[17px] font-bold">
          Próximas 24 horas
        </h2>
        <span className="text-[12px] text-muted">AQI cada 3 h</span>
      </div>
      <ol className="grid h-[96px] grid-cols-8 items-end gap-2">
        {points.map((p, i) => {
          const level = p.value === null ? null : aqiLevel(p.value);
          const label = i === 0 ? "Ahora" : hourLabel(p.time);
          return (
            <li key={p.time} className="flex h-full flex-col items-center justify-end gap-1">
              <span className="text-[10px] font-semibold text-muted">{p.value ?? "—"}</span>
              <span
                className="w-full rounded-md"
                style={{
                  height: `${Math.max(6, ((p.value ?? 0) / max) * 66)}px`,
                  background: level?.color ?? "#E2E0DB",
                }}
              />
              <span className="sr-only">
                {label}: AQI {p.value ?? "sin dato"} {level ? `(${level.label})` : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="grid grid-cols-8 gap-2 text-center text-[11px] text-muted" aria-hidden>
        {points.map((p, i) => (
          <span key={p.time}>{i === 0 ? "Ahora" : hourLabel(p.time)}</span>
        ))}
      </div>
    </section>
  );
}
