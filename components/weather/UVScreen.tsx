"use client";

import { CheckIcon } from "@/components/icons";
import {
  dailyPeak,
  getRegionalUV,
  getUV,
  hoursOfDay,
  uvDisplayDay,
  type RegionalUV,
  type UVData,
} from "@/lib/openmeteo";
import { UV_LEVELS, roundUv, uvLevel, uvScalePosition } from "@/lib/uv";
import type { UserLocation } from "@/lib/location";
import { updatedAgo, useNowMinute, useOpenMeteo } from "@/lib/useOpenMeteo";
import { DataAttribution, ErrorCard, LocationNotice, ScreenHeader, Skeleton, StaleNotice } from "./Common";

const loadUV = (lat: number, lon: number, force: boolean) => getUV(lat, lon, { force });
const loadRegion = (_lat: number, _lon: number, force: boolean) => getRegionalUV({ force });

export default function UVScreen() {
  const { data, error, loading, retry, location } = useOpenMeteo(loadUV);
  const region = useOpenMeteo(loadRegion);
  const nowMinute = useNowMinute();

  const place = location.status === "device" ? "Tu ubicación" : "Riobamba · 2 750 m de altura";
  const subtitle = data ? `${place} · ${updatedAgo(data.fetchedAt, nowMinute)}` : `${place} · cargando…`;

  return (
    <main className="flex flex-col gap-3.5 px-5 pt-7" aria-busy={loading}>
      <ScreenHeader title="Radiación UV" subtitle={subtitle} />
      <LocationNotice location={location} />
      {data?.stale && <StaleNotice fetchedAt={data.fetchedAt} onRetry={retry} />}

      {error && !data ? (
        <ErrorCard message={error} onRetry={retry} />
      ) : !data ? (
        <>
          <Skeleton className="h-[150px]" />
          <Skeleton className="h-[130px]" />
        </>
      ) : (
        <UVContent data={data} />
      )}

      {region.error && !region.data ? (
        <ErrorCard message={region.error} onRetry={region.retry} />
      ) : region.data && data ? (
        <RegionalStrip region={region.data} day={uvDisplayDay(data.current.time).day} location={location} />
      ) : (
        <Skeleton className="h-[120px]" />
      )}

      {data && <Tips data={data} />}

      <DataAttribution />
    </main>
  );
}

function UVContent({ data }: { data: UVData }) {
  const uv = data.current.uvIndex;
  const level = uv === null ? null : uvLevel(uv);
  const { day, isTomorrow } = uvDisplayDay(data.current.time);
  const peak = dailyPeak(data.hourly.time, data.hourly.uvIndex, day);
  const peakClear = dailyPeak(data.hourly.time, data.hourly.uvIndexClearSky, day);
  const hours = hoursOfDay(data.hourly.time, data.hourly.uvIndex, day, 7, 17);
  const maxBar = Math.max(12, ...hours.map((h) => h.value ?? 0));
  const isNight = uv !== null && roundUv(uv) === 0;

  return (
    <>
      <section className="flex flex-col gap-3.5 rounded-3xl bg-map px-5 py-[18px] text-white" aria-labelledby="uv-now">
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 id="uv-now" className="text-[12px] font-semibold tracking-[0.8px] text-[#C9CFDB] uppercase">
              Índice UV ahora
            </h2>
            <div className="flex items-baseline gap-2.5">
              <span className="text-[52px] leading-none font-extrabold tracking-[-2px]">
                {uv === null ? "—" : roundUv(uv)}
              </span>
              {level && (
                <span
                  className="rounded-xl px-3 py-[5px] text-[15px] font-bold"
                  style={{ background: level.badgeBg, color: level.badgeFg }}
                >
                  {level.label}
                </span>
              )}
            </div>
          </div>
          {peak && (
            <div className="flex flex-col items-end gap-0.5 text-right">
              <span className="text-[12px] text-[#C9CFDB]">{isTomorrow ? "Pico de mañana" : "Pico de hoy"}</span>
              <span className="text-[17px] font-bold">
                {roundUv(peak.value ?? 0)} · {peak.time.slice(11, 16)}
              </span>
            </div>
          )}
        </div>
        <div className="relative grid grid-cols-[3fr_3fr_2fr_3fr_2fr] gap-1" aria-hidden>
          {UV_LEVELS.map((l) => (
            <span key={l.id} className="h-2 rounded" style={{ background: l.color }} />
          ))}
          {uv !== null && (
            <span
              className="absolute -top-1.5 h-5 w-5 -translate-x-1/2 rounded-full border-[3px] border-map bg-white"
              style={{ left: `${uvScalePosition(uv) * 100}%` }}
            />
          )}
        </div>
        <div className="flex justify-between text-[11px] text-[#C9CFDB]" aria-hidden>
          {UV_LEVELS.map((l) => (
            <span key={l.id}>{l.label}</span>
          ))}
        </div>
        {isNight && (
          <p className="text-[12px] text-[#C9CFDB]">
            Ahora no hay sol directo. {isTomorrow ? "Abajo ves el pronóstico de mañana." : ""}
          </p>
        )}
      </section>

      <section
        className="flex flex-col gap-2 rounded-[20px] border border-line bg-page px-4 py-3.5"
        aria-labelledby="uv-day"
      >
        <h2 id="uv-day" className="text-[16px] font-bold">
          Durante el día{isTomorrow ? " · mañana" : ""}
        </h2>
        <ol className="grid h-[88px] grid-cols-11 items-end gap-[5px]">
          {hours.map((h) => {
            const v = h.value;
            const l = v === null ? null : uvLevel(v);
            return (
              <li key={h.time} className="flex h-full flex-col items-center justify-end gap-0.5">
                <span className="text-[10px] font-semibold text-muted" aria-hidden>
                  {v === null ? "" : roundUv(v)}
                </span>
                <span
                  className="w-full rounded-[5px]"
                  style={{ height: `${Math.max(6, ((v ?? 0) / maxBar) * 72)}px`, background: l?.color ?? "#E2E0DB" }}
                />
                <span className="sr-only">
                  {Number(h.time.slice(11, 13))} h: UV {v === null ? "sin dato" : `${roundUv(v)} (${l?.label})`}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="grid grid-cols-11 gap-[5px] text-center text-[10px] text-muted" aria-hidden>
          {hours.map((h) => (
            <span key={h.time}>{Number(h.time.slice(11, 13))}</span>
          ))}
        </div>
        {peakClear && peak && roundUv(peakClear.value ?? 0) > roundUv(peak.value ?? 0) && (
          <p className="text-[12px] leading-snug text-muted">
            Con cielo despejado el pico llegaría a <strong className="text-ink">{roundUv(peakClear.value ?? 0)}</strong>.
            Las nubes lo bajan, pero en la Sierra se abren en minutos: protégete igual.
          </p>
        )}
      </section>
    </>
  );
}

function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function RegionalStrip({ region, day, location }: { region: RegionalUV; day: string; location: UserLocation }) {
  // "Tú" se marca en la ciudad más cercana si estás a menos de 60 km.
  let nearest: string | null = null;
  let best = 60;
  for (const p of region.points) {
    const d = distanceKm(location.lat, location.lon, p.lat, p.lon);
    if (d < best) {
      best = d;
      nearest = p.id;
    }
  }

  return (
    <section
      className="flex flex-col gap-2 rounded-[20px] border border-line bg-page px-4 py-3.5"
      aria-labelledby="uv-region"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="uv-region" className="text-[16px] font-bold">
          Mapa regional
        </h2>
        <span className="text-[12px] text-muted">Costa → Sierra → Amazonía</span>
      </div>
      <ul className="grid grid-cols-4 gap-1 overflow-hidden rounded-xl">
        {region.points.map((p) => {
          const peak = dailyPeak(p.hourlyTime, p.hourly, day);
          const v = peak?.value ?? null;
          const l = v === null ? null : uvLevel(v);
          return (
            <li
              key={p.id}
              className="relative flex flex-col items-center gap-0.5 px-1 pt-2 pb-2.5"
              style={{ background: l?.badgeBg ?? "#E2E0DB", color: l?.badgeFg ?? "#16181D" }}
            >
              {nearest === p.id && (
                <span className="mb-0.5 rounded-full bg-ink px-2 py-px text-[10px] font-bold text-white">Tú</span>
              )}
              <span className="text-[22px] leading-tight font-extrabold">{v === null ? "—" : roundUv(v)}</span>
              <span className="text-[11px] font-bold">{p.name}</span>
              <span className="text-[10px] opacity-90">{l?.label ?? "Sin dato"}</span>
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-4 gap-1 text-center text-[11px] font-semibold text-muted" aria-hidden>
        {region.points.map((p) => (
          <span key={p.id}>{p.region}</span>
        ))}
      </div>
      <p className="text-[11px] text-muted">Pico del día en cada ciudad (pronóstico CAMS).</p>
    </section>
  );
}

function Tips({ data }: { data: UVData }) {
  const { day, isTomorrow } = uvDisplayDay(data.current.time);
  const peak = dailyPeak(data.hourly.time, data.hourly.uvIndex, day);
  const level = uvLevel(Math.max(peak?.value ?? 0, data.current.uvIndex ?? 0));
  return (
    <section className="flex flex-col gap-2" aria-labelledby="uv-tips">
      <h2 id="uv-tips" className="text-[16px] font-bold">
        Consejos para {isTomorrow ? "mañana" : "hoy"}{" "}
        <span className="text-[13px] font-semibold text-muted">(pico {level.label.toLowerCase()})</span>
      </h2>
      <ul className="grid grid-cols-2 gap-2">
        {level.tips.map((t) => (
          <li
            key={t}
            className="flex items-center gap-2 rounded-2xl p-3 text-[13px] font-semibold"
            style={{ background: level.tipBg, color: level.tipFg }}
          >
            <CheckIcon size={16} strokeWidth={2.6} color={level.tipIcon} className="shrink-0" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
