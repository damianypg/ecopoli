"use client";

import { AlertIcon, InfoIcon, LocateIcon, RefreshIcon } from "@/components/icons";
import { requestDeviceLocation, resetToCampus, type UserLocation } from "@/lib/location";

export function ScreenHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="flex flex-col gap-0.5">
      <h1 className="text-[26px] font-extrabold tracking-[-0.4px]">{title}</h1>
      <p className="text-[13px] text-muted">{subtitle}</p>
    </header>
  );
}

/**
 * Explica para qué se usa la ubicación ANTES de pedirla (DECISIONES-NOCHE §7)
 * y deja volver al campus.
 */
export function LocationNotice({ location }: { location: UserLocation }) {
  if (location.status === "device") {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
        Datos para tu ubicación aproximada (~1 km).
        <button
          type="button"
          onClick={resetToCampus}
          className="min-h-11 font-semibold text-primary underline underline-offset-2"
        >
          Usar el campus ESPOCH
        </button>
      </p>
    );
  }

  const message =
    location.status === "denied"
      ? "No diste permiso de ubicación; mostramos el campus ESPOCH."
      : location.status === "imprecise"
        ? `Tu ubicación llegó imprecisa (±${Math.round((location.accuracyM ?? 0) / 1000)} km; suele pasar cuando se calcula por internet y no por GPS). Para no mostrarte datos de otro lugar, usamos el campus ESPOCH.`
        : location.status === "unavailable"
        ? "No pudimos obtener tu ubicación; mostramos el campus ESPOCH."
        : "Mostramos el campus ESPOCH. Si compartes tu ubicación, la usamos solo para pedir los datos de tu zona; no se guarda.";

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
      <p className="flex-1 text-[12px] leading-snug text-muted">{message}</p>
      {location.status !== "denied" && (
        <button
          type="button"
          onClick={requestDeviceLocation}
          disabled={location.status === "locating"}
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-[13px] font-bold text-white disabled:opacity-70"
        >
          <LocateIcon size={16} aria-hidden />
          {location.status === "locating"
            ? "Ubicando…"
            : location.status === "imprecise"
              ? "Intentar de nuevo"
              : "Usar mi ubicación"}
        </button>
      )}
    </div>
  );
}

export function DataAttribution() {
  return (
    <footer className="flex gap-2 rounded-2xl bg-surface p-3 text-[11px] leading-relaxed text-muted">
      <InfoIcon size={14} className="mt-0.5 shrink-0" aria-hidden />
      <p>
        Datos:{" "}
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold underline underline-offset-2"
        >
          Open-Meteo
        </a>{" "}
        /{" "}
        <a
          href="https://atmosphere.copernicus.eu/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold underline underline-offset-2"
        >
          Copernicus CAMS
        </a>{" "}
        (
        <a
          href="https://creativecommons.org/licenses/by/4.0/deed.es"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          CC-BY 4.0
        </a>
        ). Son datos <strong>modelados</strong> a escala de kilómetros (celdas de unos 45 km), no un sensor en tu
        calle: sirven para orientarte, no como medición exacta.
      </p>
    </footer>
  );
}

export function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-5">
      <p className="text-[15px] font-bold">No pudimos cargar los datos</p>
      <p className="text-[13px] text-muted">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="flex min-h-11 items-center justify-center gap-2 self-start rounded-xl bg-primary px-4 text-[14px] font-bold text-white"
      >
        <RefreshIcon size={16} aria-hidden />
        Reintentar
      </button>
    </div>
  );
}

/** Open-Meteo no respondió: se muestra el último dato guardado y se dice claramente. */
export function StaleNotice({ fetchedAt, onRetry }: { fetchedAt: number; onRetry: () => void }) {
  const time = new Date(fetchedAt).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" });
  return (
    <div role="status" className="flex items-center gap-3 rounded-2xl border border-[#E8C33A] bg-[#FBF5DD] p-3">
      <AlertIcon size={18} className="shrink-0 text-[#5C4A06]" aria-hidden />
      <p className="flex-1 text-[12px] leading-snug text-[#3F3305]">
        Sin conexión con Open-Meteo. Mostramos el último dato guardado ({time}); puede no estar actualizado.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 text-[13px] font-bold text-[#3F3305] underline underline-offset-2"
      >
        Reintentar
      </button>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-3xl bg-line/60 ${className}`} />;
}
