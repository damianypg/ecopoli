"use client";

import SimulatedBanner from "@/components/SimulatedBanner";
import { Skeleton } from "@/components/weather/Common";
import { RefreshIcon } from "@/components/icons";
import { TACHOS } from "@/config/tachos";
import { rankRecommended } from "@/lib/bins-result";
import { useCampusData } from "@/lib/useCampusData";
import CoverageChart from "./CoverageChart";

const ACTION = { mantener: "Mantener", reubicar: "Reubicar", nuevo: "Nuevo" } as const;

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" });
}

const pct = (v: number) => `${v.toFixed(1)} %`;

export default function ReportView() {
  const { result, resultError, reload } = useCampusData({ bins: false, reports: false });

  if (resultError && !result) {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <p className="text-[14px]">{resultError}</p>
        <p className="text-[13px] text-muted">
          Genera el informe con <code>.venv/bin/python ml/bins/report.py</code>.
        </p>
        <button
          type="button"
          onClick={reload}
          className="flex min-h-11 items-center gap-1.5 self-start rounded-xl bg-primary px-3 text-[13px] font-bold text-white"
        >
          <RefreshIcon size={16} aria-hidden /> Reintentar
        </button>
      </div>
    );
  }
  if (!result) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-28" />
        <Skeleton className="h-56" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const s = result.summary;
  const recommended = rankRecommended(result);

  return (
    <div className="flex flex-col gap-6">
      {result.simulated && <SimulatedBanner className="self-start" text={result.aviso ?? "Datos simulados"} />}

      <section aria-labelledby="resumen" className="flex flex-col gap-3">
        <h2 id="resumen" className="sr-only">
          Resumen
        </h2>
        <div className="rounded-3xl bg-map p-5 text-white">
          <p className="text-[12px] font-semibold tracking-[0.8px] text-[#C9CFDB] uppercase">Tachos recomendados</p>
          <p className="text-[56px] leading-none font-extrabold">{s.recommended}</p>
          <p className="mt-2 text-[13px] text-[#DCE1EA]">
            Hoy hay {s.existingBins}. Basura a ≤ {Math.round(result.params.radius_m)} m de un tacho:{" "}
            <strong className="text-white">
              {pct(s.coveredBeforePct)} → {pct(s.coveredAfterPct)}
            </strong>
            .
          </p>
        </div>
        <ul className="grid grid-cols-4 gap-2 text-center">
          {[
            [s.keep, "Mantener"],
            [s.relocate, "Reubicar"],
            [s.new, "Nuevos"],
            [s.surplus, "Sobran"],
          ].map(([v, l]) => (
            <li key={l} className="flex flex-col rounded-2xl border border-line bg-surface py-2">
              <span className="text-[20px] font-extrabold">{v}</span>
              <span className="text-[11px] font-semibold text-muted">{l}</span>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          <dt className="text-muted">Generado</dt>
          <dd>{fmtDate(result.generatedAt)}</dd>
          <dt className="text-muted">Datos</dt>
          <dd>
            {result.source} · {s.reports} reportes
          </dd>
          <dt className="text-muted">Periodo</dt>
          <dd>
            {result.dataFrom ? new Date(result.dataFrom).toLocaleDateString("es-EC") : "—"} –{" "}
            {result.dataTo ? new Date(result.dataTo).toLocaleDateString("es-EC") : "—"}
          </dd>
          <dt className="text-muted">Zonas (DBSCAN)</dt>
          <dd>
            {s.zones} · eps {result.params.eps_m_used} m · cobertura por zona {pct(s.zoneCoveredBeforePct)} →{" "}
            {pct(s.zoneCoveredAfterPct)}
          </dd>
          <dt className="text-muted">Al 100 %</dt>
          <dd>{s.recommendedStrict} tachos</dd>
          {s.elbow !== null && (
            <>
              <dt className="text-muted">Codo</dt>
              <dd>{s.elbow} tachos (desde ahí cada uno extra aporta poco)</dd>
            </>
          )}
        </dl>
      </section>

      <section aria-labelledby="curva" className="flex flex-col gap-2">
        <h2 id="curva" className="text-[17px] font-bold">
          Curva de cobertura
        </h2>
        <p className="text-[13px] text-muted">
          % de la basura reportada a ≤ {Math.round(result.params.radius_m)} m de un tacho, según cuántos tachos se
          ponen en los mejores sitios.
        </p>
        <CoverageChart
          curve={result.coverageCurve}
          recommended={s.recommended}
          elbow={s.elbow}
          existing={s.existingBins}
          coveredAfter={s.coveredAfterPct}
        />
        <details className="rounded-2xl border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-[14px] font-bold">
            Ver la curva como tabla
          </summary>
          <Table head={["Tachos", "Cubierto"]} rows={result.coverageCurve.map((c) => [c.p, pct(c.coveredPct)])} />
        </details>
      </section>

      <section aria-labelledby="tabla-tachos" className="flex flex-col gap-2">
        <h2 id="tabla-tachos" className="text-[17px] font-bold">
          Tachos recomendados
        </h2>
        <Table
          head={["#", "Color", "Acción", "Rep.", "Notas"]}
          rows={recommended.map((r, i) => [
            i + 1,
            <span key="c" className="flex items-center gap-1.5">
              <span className="h-3 w-3 shrink-0 rounded-[3px] border border-black/10" style={{ background: r.hex }} />
              {TACHOS[r.category].colorLabel}
            </span>,
            r.action === "reubicar" && r.moveM ? `${ACTION[r.action]} (${Math.round(r.moveM)} m)` : ACTION[r.action],
            r.nReports,
            r.notes.join(" ") || "—",
          ])}
        />
      </section>

      <section aria-labelledby="tabla-zonas" className="flex flex-col gap-2">
        <h2 id="tabla-zonas" className="text-[17px] font-bold">
          Zonas de acumulación
        </h2>
        <Table
          head={["Zona", "Rep.", "Residuo", "Antes", "Después"]}
          rows={[...result.zones]
            .sort((a, b) => b.weight - a.weight)
            .map((z) => [
              z.id,
              z.nReports,
              TACHOS[z.dominantCategory].label,
              pct(z.coveredBeforePct),
              pct(z.coveredAfterPct),
            ])}
        />
      </section>

      {result.surplus.length > 0 && (
        <section aria-labelledby="tabla-sobran" className="flex flex-col gap-2">
          <h2 id="tabla-sobran" className="text-[17px] font-bold">
            Tachos que sobran
          </h2>
          <Table
            head={["Color", "Basura que dejaría", "Nota"]}
            rows={result.surplus.map((b) => [
              TACHOS[b.category].colorLabel,
              b.lostWeight,
              b.note ?? "Se puede mover a un sitio recomendado.",
            ])}
          />
        </section>
      )}

      {result.warnings.length > 0 && (
        <section aria-labelledby="avisos" className="flex flex-col gap-2">
          <h2 id="avisos" className="text-[17px] font-bold">
            Avisos del modelo
          </h2>
          <ul className="list-disc pl-5 text-[13px]">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-[12px] text-muted">
        Método: DBSCAN para encontrar zonas + set covering (PuLP/HiGHS) para el menor número de tachos, prefiriendo
        los existentes. Detalle en <code>ml/bins/README.md</code>; mapa completo en <code>ml/bins/output/mapa.html</code>.
      </p>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full text-left text-[12px]">
        <thead className="bg-page text-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-2.5 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-top">
              {r.map((c, j) => (
                <td key={j} className="px-2.5 py-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
