"use client";

import Link from "next/link";
import { ChevronRightIcon, InfoIcon, PinIcon, RecycleIcon, SunIcon, TrashReportIcon, WindIcon } from "@/components/icons";
import { LocationNotice, Skeleton, StaleNotice } from "@/components/weather/Common";
import { greeting, pickAlert } from "@/lib/alert";
import { withBase } from "@/lib/base-path";
import { aqiLevel, aqiScalePosition } from "@/lib/aqi";
import { getAirQuality, getUV, uvDisplayDay, type UVData } from "@/lib/openmeteo";
import { roundUv, uvLevel, uvScalePosition } from "@/lib/uv";
import { updatedAgo, useNowMinute, useOpenMeteo } from "@/lib/useOpenMeteo";

const loadAir = (lat: number, lon: number, force: boolean) => getAirQuality(lat, lon, { force });
const loadUV = (lat: number, lon: number, force: boolean) => getUV(lat, lon, { force });

/** Pico de UV que todavía falta hoy (después de la hora actual). */
function uvPeakLater(uv: UVData): { value: number; time: string } | null {
  const { day, isTomorrow } = uvDisplayDay(uv.current.time);
  if (isTomorrow) return null;
  const nowHour = uv.current.time.slice(0, 13);
  let best: { value: number; time: string } | null = null;
  uv.hourly.time.forEach((t, i) => {
    const v = uv.hourly.uvIndex[i];
    if (!t.startsWith(day) || t.slice(0, 13) <= nowHour || v === null) return;
    if (!best || v > best.value) best = { value: v, time: t };
  });
  return best;
}

export default function HomeScreen() {
  const air = useOpenMeteo(loadAir);
  const uv = useOpenMeteo(loadUV);
  const nowMinute = useNowMinute();
  const location = air.location;

  // En el servidor nowMinute es 0: se saluda genérico y el cliente corrige al hidratar.
  const hello = nowMinute ? greeting(new Date(nowMinute * 60_000).getHours()) : "Hola";
  const place = location.status === "device" ? "Tu ubicación" : "Riobamba, Chimborazo";

  const aqi = air.data?.current.usAqi ?? null;
  const uvNow = uv.data?.current.uvIndex ?? null;
  const alert =
    air.data || uv.data
      ? pickAlert({ aqi, uvNow, uvPeakLater: uv.data ? uvPeakLater(uv.data) : null })
      : null;

  const bothFailed = !air.data && !uv.data && !!air.error && !!uv.error;
  const stale = air.data?.stale || uv.data?.stale;
  const fetchedAt = Math.min(air.data?.fetchedAt ?? Infinity, uv.data?.fetchedAt ?? Infinity);
  const retryAll = () => {
    air.retry();
    uv.retry();
  };

  return (
    <main className="flex flex-col gap-[22px] px-5 pt-7" aria-busy={air.loading || uv.loading}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="mb-1.5 flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={withBase("/icons/ecopoli-icono.svg")}
              alt=""
              width={34}
              height={34}
              className="h-[34px] w-[34px] rounded-[10px]"
            />
            <span className="text-[17px] font-extrabold tracking-[-0.3px]">
              Eco<span className="text-primary">Poli</span>
            </span>
          </div>
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
            <PinIcon size={14} aria-hidden />
            {place}
          </p>
          <h1 className="text-[28px] font-extrabold tracking-[-0.5px]">{hello}</h1>
          <p className="text-[14px] text-muted">Cuida tu salud y tu ciudad.</p>
        </div>
        <Link
          href="/acerca"
          aria-label="Acerca de EcoPoli"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-line bg-page"
        >
          <InfoIcon size={22} aria-hidden />
        </Link>
      </header>

      {/* Alerta principal */}
      {bothFailed ? (
        <div role="alert" className="flex flex-col gap-3 rounded-3xl bg-map p-5 text-white">
          <p className="text-[17px] font-bold">No pudimos cargar el aire y el UV</p>
          <p className="text-[13px] text-[#DCE1EA]">{air.error}</p>
          <button
            type="button"
            onClick={retryAll}
            className="min-h-11 self-start rounded-xl bg-accent px-4 text-[14px] font-bold text-map"
          >
            Reintentar
          </button>
        </div>
      ) : !alert ? (
        <Skeleton className="h-[156px]" />
      ) : (
        <Link
          href={alert.href}
          className="relative block min-h-[156px] overflow-hidden rounded-3xl bg-map text-white"
        >
          <AlertDecoration />
          <div className="relative flex max-w-[250px] flex-col gap-1.5 px-[22px] py-5">
            <span className="text-[12px] font-semibold tracking-[0.8px] text-[#C9CFDB] uppercase">
              {location.status === "device" ? "Ahora en tu ubicación" : "Ahora en el campus ESPOCH"}
            </span>
            <span className="text-[22px] leading-tight font-bold">{alert.title}</span>
            <span className="text-[13px] leading-[1.4] text-[#DCE1EA]">{alert.text}</span>
          </div>
          <span
            className="absolute top-[50px] right-5 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-map"
            aria-hidden
          >
            {alert.href === "/uv" ? <SunIcon size={22} /> : <WindIcon size={22} />}
          </span>
          <span className="sr-only">Ver detalle</span>
        </Link>
      )}

      {stale && Number.isFinite(fetchedAt) && <StaleNotice fetchedAt={fetchedAt} onRetry={retryAll} />}

      {/* Tu entorno */}
      <section className="flex flex-col gap-3" aria-labelledby="entorno">
        <div className="flex items-center justify-between">
          <h2 id="entorno" className="text-[18px] font-bold">
            Tu entorno
          </h2>
          {Number.isFinite(fetchedAt) && (
            <span className="text-[13px] text-muted">{updatedAgo(fetchedAt, nowMinute)}</span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {aqi !== null ? (
            <EnvCard
              href="/aire"
              title="Calidad del aire"
              icon={<WindIcon size={22} aria-hidden />}
              iconBg="#E1EDE6"
              iconFg="#1F5E43"
              value={String(Math.round(aqi))}
              badge={aqiLevel(aqi).label}
              badgeBg={aqiLevel(aqi).badgeBg}
              badgeFg={aqiLevel(aqi).badgeFg}
              barColor={aqiLevel(aqi).color}
              barPct={aqiScalePosition(aqi) * 100}
            />
          ) : (
            <CardFallback href="/aire" title="Calidad del aire" failed={!!air.error} />
          )}
          {uvNow !== null ? (
            <EnvCard
              href="/uv"
              title="Índice UV"
              icon={<SunIcon size={22} aria-hidden />}
              iconBg="#F7E3DF"
              iconFg="#A3302B"
              value={String(roundUv(uvNow))}
              badge={uvLevel(uvNow).label}
              badgeBg={uvLevel(uvNow).badgeBg}
              badgeFg={uvLevel(uvNow).badgeFg}
              barColor={uvLevel(uvNow).color}
              barPct={uvScalePosition(uvNow) * 100}
            />
          ) : (
            <CardFallback href="/uv" title="Índice UV" failed={!!uv.error} />
          )}
        </div>
        <LocationNotice location={location} />
      </section>

      {/* Acciones rápidas */}
      <section className="flex flex-col gap-3" aria-labelledby="acciones">
        <h2 id="acciones" className="text-[18px] font-bold">
          Acciones rápidas
        </h2>
        <QuickAction
          href="/clasificar"
          title="Clasificar un residuo"
          text="Toma una foto y te digo el tacho"
          icon={<RecycleIcon size={22} aria-hidden />}
          iconBg="#DCE7F3"
          iconFg="#1F5C94"
        />
        <QuickAction
          href="/reportar"
          title="Reportar basura acumulada"
          text="Ayuda a ubicar nuevos tachos"
          icon={<TrashReportIcon size={22} aria-hidden />}
          iconBg="#F6E6D3"
          iconFg="#9A4F12"
        />
      </section>
    </main>
  );
}

function AlertDecoration() {
  return (
    <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 350 156" preserveAspectRatio="xMaxYMid slice">
      <circle cx="300" cy="72" r="70" fill="#9FD3B4" opacity="0.10" />
      <circle cx="300" cy="72" r="46" fill="#9FD3B4" opacity="0.12" />
    </svg>
  );
}

function EnvCard(props: {
  href: string;
  title: string;
  icon: React.ReactNode;
  iconBg: string;
  iconFg: string;
  value: string;
  badge: string;
  badgeBg: string;
  badgeFg: string;
  barColor: string;
  barPct: number;
}) {
  return (
    <Link
      href={props.href}
      className="flex flex-col gap-2.5 rounded-[20px] border border-line bg-page p-4"
      aria-label={`${props.title}: ${props.value}, ${props.badge}. Ver detalle`}
    >
      <span
        className="flex h-10 w-10 items-center justify-center rounded-xl"
        style={{ background: props.iconBg, color: props.iconFg }}
      >
        {props.icon}
      </span>
      <span className="text-[14px] font-semibold">{props.title}</span>
      <span className="flex flex-wrap items-baseline gap-2">
        <span className="text-[30px] leading-none font-extrabold tracking-[-1px]">{props.value}</span>
        <span
          className="rounded-[10px] px-2 py-[3px] text-[12px] font-bold"
          style={{ background: props.badgeBg, color: props.badgeFg }}
        >
          {props.badge}
        </span>
      </span>
      <span className="block h-1.5 overflow-hidden rounded-[3px] bg-line" aria-hidden>
        <span
          className="block h-1.5 rounded-[3px]"
          style={{ width: `${Math.max(4, Math.min(100, props.barPct))}%`, background: props.barColor }}
        />
      </span>
    </Link>
  );
}

function CardFallback({ href, title, failed }: { href: string; title: string; failed: boolean }) {
  if (!failed) return <Skeleton className="h-[150px] rounded-[20px]" />;
  return (
    <Link href={href} className="flex flex-col gap-2 rounded-[20px] border border-line bg-page p-4">
      <span className="text-[14px] font-semibold">{title}</span>
      <span className="text-[13px] text-muted">Sin datos por ahora. Toca para ver más.</span>
    </Link>
  );
}

function QuickAction(props: {
  href: string;
  title: string;
  text: string;
  icon: React.ReactNode;
  iconBg: string;
  iconFg: string;
}) {
  return (
    <Link
      href={props.href}
      className="flex min-h-[68px] items-center gap-3.5 rounded-[20px] border border-line bg-page px-4 py-3.5"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: props.iconBg, color: props.iconFg }}
      >
        {props.icon}
      </span>
      <span className="flex grow flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{props.title}</span>
        <span className="text-[13px] text-muted">{props.text}</span>
      </span>
      <ChevronRightIcon size={20} className="text-muted" aria-hidden />
    </Link>
  );
}
