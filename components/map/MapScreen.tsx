"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import SimulatedBanner from "@/components/SimulatedBanner";
import { ChevronRightIcon, RefreshIcon, TrashReportIcon } from "@/components/icons";
import { Skeleton } from "@/components/weather/Common";
import { CAMPUS_CENTER, isInsideCampus } from "@/config/campus";
import { TACHOS } from "@/config/tachos";
import { rankRecommended } from "@/lib/bins-result";
import { useCampusData } from "@/lib/useCampusData";
import type { MapFilter } from "./CampusMap";

const CampusMap = dynamic(() => import("./CampusMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#E4E2DC]" aria-hidden />,
});

const FILTERS: { id: MapFilter; label: string }[] = [
  { id: "reportes", label: "Reportes" },
  { id: "tachos", label: "Tachos" },
  { id: "ambos", label: "Ambos" },
];

const ACTION = { mantener: "Mantener", reubicar: "Reubicar", nuevo: "Nuevo" } as const;

export default function MapScreen() {
  const { bins, reports, result, dataError, resultError, loading, reload } = useCampusData();
  const [filter, setFilter] = useState<MapFilter>("ambos");
  const [focus, setFocus] = useState<{ lat: number; lon: number; key: number } | null>(null);
  const [center, setCenter] = useState<{ lat: number; lon: number }>(CAMPUS_CENTER);
  const [tilesFailed, setTilesFailed] = useState(false);

  const recommended = rankRecommended(result);
  const s = result?.summary;
  const reportHere = isInsideCampus(center.lat, center.lon)
    ? `/reportar?lat=${center.lat.toFixed(6)}&lon=${center.lon.toFixed(6)}`
    : "/reportar";

  return (
    <main className="flex flex-col" aria-busy={loading}>
      <h1 className="sr-only">Mapa de tachos y reportes del campus ESPOCH</h1>

      {/* Mapa */}
      <div className="relative isolate h-[56dvh] min-h-[380px] w-full">
        <CampusMap
          filter={filter}
          bins={bins ?? []}
          reports={reports ?? []}
          result={result}
          focus={focus}
          onCenterChange={setCenter}
          onTilesError={() => setTilesFailed(true)}
        />
        <div className="pointer-events-none absolute inset-x-5 top-6 z-[1000] flex flex-col items-start gap-2">
          <div
            role="group"
            aria-label="Qué mostrar en el mapa"
            className="pointer-events-auto flex w-full gap-1.5 rounded-[22px] border border-line bg-page p-1 shadow-[0_6px_18px_rgba(28,36,51,0.10)]"
          >
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`min-h-11 flex-1 rounded-[18px] text-[14px] font-bold transition-colors ${
                  filter === f.id ? "bg-map text-white" : "text-muted hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <SimulatedBanner className="pointer-events-auto shadow-sm" />
          {tilesFailed && (
            <p
              role="status"
              className="pointer-events-auto rounded-xl bg-page/95 px-3 py-1.5 text-[12px] text-muted shadow-sm"
            >
              Sin conexión: el fondo del mapa no cargó, pero los puntos sí se muestran.
            </p>
          )}
        </div>
      </div>

      {/* Hoja inferior */}
      <section
        aria-labelledby="sugeridos"
        className="relative z-10 -mt-6 flex flex-col gap-4 rounded-t-3xl border-t border-line bg-page px-5 pt-5 shadow-[0_-8px_24px_rgba(28,36,51,0.10)]"
      >
        {dataError && (
          <div role="alert" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
            <p className="flex-1 text-[13px] text-muted">No pudimos cargar tachos y reportes. {dataError}</p>
            <RetryButton onClick={reload} />
          </div>
        )}

        {!result && !resultError ? (
          <>
            <Skeleton className="h-12" />
            <Skeleton className="h-40" />
          </>
        ) : !result ? (
          <div role="alert" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            <h2 id="sugeridos" className="text-[17px] font-bold">
              Recomendación no disponible
            </h2>
            <p className="text-[13px] text-muted">{resultError} El mapa muestra igual los tachos y reportes.</p>
            <RetryButton onClick={reload} />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-0.5">
              <h2 id="sugeridos" className="text-[19px] font-extrabold">
                {s!.recommended} tachos sugeridos
              </h2>
              <p className="text-[12px] text-muted">
                Agrupados con DBSCAN sobre {s!.reports} reportes · {s!.zones} zonas
                {result.simulated ? " · datos simulados" : ""}
              </p>
            </div>

            <ul className="grid grid-cols-4 gap-2 text-center" aria-label="Plan respecto a los tachos actuales">
              <Stat value={s!.keep} label="Mantener" />
              <Stat value={s!.relocate} label="Reubicar" />
              <Stat value={s!.new} label="Nuevos" />
              <Stat value={s!.surplus} label="Sobran" />
            </ul>
            <p className="rounded-2xl bg-primary-soft px-3 py-2.5 text-[13px] text-[#1F3B2C]">
              Basura a ≤ {Math.round(result.params.radius_m)} m de un tacho:{" "}
              <strong>
                {Math.round(s!.coveredBeforePct)} % → {Math.round(s!.coveredAfterPct)} %
              </strong>{" "}
              con {s!.recommended} tachos (hoy hay {s!.existingBins}).
            </p>

            <Legend />

            <div className="flex flex-col gap-1">
              <h3 className="text-[15px] font-bold">Zonas de acumulación</h3>
              <p className="text-[12px] text-muted">Toca una zona para verla en el mapa.</p>
              <ul className="flex flex-col">
                {[...result.zones]
                  .sort((a, b) => b.weight - a.weight)
                  .map((z) => (
                    <li key={z.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setFilter((f) => (f === "tachos" ? "ambos" : f));
                          setFocus({ lat: z.lat, lon: z.lon, key: Date.now() });
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="flex min-h-12 w-full items-center gap-3 border-b border-line py-1.5 text-left last:border-0"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-map text-[12px] font-extrabold text-white">
                          {z.id}
                        </span>
                        <span className="flex grow flex-col">
                          <span className="text-[14px] font-semibold">Zona {z.id}</span>
                          <span className="text-[12px] text-muted">
                            Sobre todo {TACHOS[z.dominantCategory].label.toLowerCase()} · cubierta{" "}
                            {Math.round(z.coveredBeforePct)} % → {Math.round(z.coveredAfterPct)} %
                          </span>
                        </span>
                        <span className="text-[13px] text-muted">{z.nReports} reportes</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>

            <details className="group rounded-2xl border border-line bg-surface">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-[14px] font-bold">
                Ver los {recommended.length} tachos sugeridos
                <ChevronRightIcon size={18} className="transition-transform group-open:rotate-90" aria-hidden />
              </summary>
              <ol className="flex flex-col gap-2 px-4 pb-4">
                {recommended.map((r, i) => (
                  <li key={r.id} className="flex items-center gap-3 text-[13px]">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-map text-[12px] font-extrabold text-white"
                      style={{ boxShadow: `0 0 0 3px ${r.hex}` }}
                    >
                      {i + 1}
                    </span>
                    <span className="grow">
                      <strong>{TACHOS[r.category].colorLabel}</strong> · {TACHOS[r.category].label}
                    </span>
                    <span className="text-muted">
                      {ACTION[r.action]} · {r.nReports} rep.
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          </>
        )}

        <Link
          href={reportHere}
          className="flex min-h-[50px] items-center justify-center gap-2 rounded-[18px] bg-map text-[15px] font-bold text-white"
        >
          <TrashReportIcon size={20} aria-hidden />
          Reportar basura aquí
        </Link>
        <p className="-mt-2 text-center text-[11px] text-muted">Usa el centro del mapa como punto de partida.</p>
      </section>
    </main>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <li className="flex flex-col rounded-2xl border border-line bg-surface py-2">
      <span className="text-[20px] font-extrabold">{value}</span>
      <span className="text-[11px] font-semibold text-muted">{label}</span>
    </li>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-muted" aria-label="Leyenda del mapa">
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-report" aria-hidden /> Reporte
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-[3px] border-2 border-white bg-[#2F6FD6] shadow" aria-hidden /> Tacho actual
        (su color)
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3.5 w-3.5 rounded-full border-2 border-accent bg-map" aria-hidden /> Sugerido (halo = 30 m)
      </li>
      <li className="flex items-center gap-1.5">
        <span className="rounded-full bg-accent px-1.5 text-[10px] font-extrabold text-ink" aria-hidden>
          Z
        </span>
        Zona
      </li>
    </ul>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-xl bg-primary px-3 text-[13px] font-bold text-white"
    >
      <RefreshIcon size={16} aria-hidden />
      Reintentar
    </button>
  );
}
