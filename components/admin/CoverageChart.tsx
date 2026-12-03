"use client";

import { useState } from "react";

/**
 * Curva de cobertura: % de basura a ≤ radio de un tacho según cuántos tachos se ponen
 * (maximal covering). Una sola serie → sin leyenda; el título la nombra.
 * Se marca el codo (rendimiento decreciente) y el número recomendado.
 */
export default function CoverageChart({
  curve,
  recommended,
  elbow,
  existing,
  coveredAfter,
}: {
  curve: { p: number; coveredPct: number }[];
  recommended: number;
  elbow: number | null;
  existing: number;
  coveredAfter: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!curve.length) return null;

  const W = 340;
  const H = 210;
  const m = { l: 34, r: 12, t: 14, b: 30 };
  const maxP = Math.max(...curve.map((c) => c.p), recommended);
  const x = (p: number) => m.l + ((p - 1) / Math.max(1, maxP - 1)) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - v / 100) * (H - m.t - m.b);
  const path = curve.map((c, i) => `${i ? "L" : "M"}${x(c.p).toFixed(1)},${y(c.coveredPct).toFixed(1)}`).join("");
  const xTicks = Array.from(new Set([1, ...curve.filter((c) => c.p % 5 === 0).map((c) => c.p), maxP]));
  const active = hover !== null ? curve.find((c) => c.p === hover) : null;

  return (
    <figure className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`Curva de cobertura: con ${recommended} tachos se cubre el ${Math.round(coveredAfter)} % de la basura. La tabla siguiente tiene todos los valores.`}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} stroke="#E2E0DB" strokeWidth={1} />
            <text x={m.l - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill="#5E6168">
              {v}
            </text>
          </g>
        ))}
        {xTicks.map((p) => (
          <text key={p} x={x(p)} y={H - m.b + 16} textAnchor="middle" fontSize={10} fill="#5E6168">
            {p}
          </text>
        ))}
        <text x={W - m.r} y={H - 2} textAnchor="end" fontSize={10} fill="#5E6168">
          número de tachos
        </text>

        {/* Hoy hay N tachos (referencia) */}
        {existing <= maxP && (
          <g>
            <line x1={x(existing)} x2={x(existing)} y1={m.t} y2={H - m.b} stroke="#5E6168" strokeDasharray="3 4" />
            <text x={x(existing) - 4} y={m.t + 10} textAnchor="end" fontSize={10} fill="#5E6168">
              hoy {existing}
            </text>
          </g>
        )}

        <path d={path} fill="none" stroke="#1F5E43" strokeWidth={2} strokeLinejoin="round" />

        {elbow !== null && curve.find((c) => c.p === elbow) && (
          <g>
            <circle
              cx={x(elbow)}
              cy={y(curve.find((c) => c.p === elbow)!.coveredPct)}
              r={5}
              fill="#FAF9F7"
              stroke="#1F5E43"
              strokeWidth={2}
            />
            <text
              x={x(elbow)}
              y={y(curve.find((c) => c.p === elbow)!.coveredPct) + 18}
              textAnchor="middle"
              fontSize={10}
              fill="#16181D"
            >
              codo {elbow}
            </text>
          </g>
        )}
        <g>
          <circle cx={x(recommended)} cy={y(coveredAfter)} r={6} fill="#1F5E43" stroke="#FAF9F7" strokeWidth={2} />
          <text x={x(recommended)} y={y(coveredAfter) - 10} textAnchor="middle" fontSize={11} fontWeight={700} fill="#16181D">
            {recommended} → {Math.round(coveredAfter)} %
          </text>
        </g>

        {/* Capa de interacción: franjas verticales más anchas que el punto */}
        {curve.map((c) => (
          <rect
            key={c.p}
            x={x(c.p) - (W - m.l - m.r) / Math.max(1, maxP - 1) / 2}
            y={m.t}
            width={(W - m.l - m.r) / Math.max(1, maxP - 1)}
            height={H - m.t - m.b}
            fill="transparent"
            onMouseEnter={() => setHover(c.p)}
            onTouchStart={() => setHover(c.p)}
          />
        ))}
        {active && (
          <g pointerEvents="none">
            <line x1={x(active.p)} x2={x(active.p)} y1={m.t} y2={H - m.b} stroke="#16181D" strokeOpacity={0.3} />
            <circle cx={x(active.p)} cy={y(active.coveredPct)} r={4} fill="#1F5E43" stroke="#FAF9F7" strokeWidth={2} />
          </g>
        )}
      </svg>
      <figcaption className="min-h-5 text-[12px] text-muted" aria-live="polite">
        {active
          ? `${active.p} tachos → ${active.coveredPct.toFixed(1)} % de la basura cubierta`
          : "Pasa el dedo o el cursor por la curva para ver cada valor."}
      </figcaption>
    </figure>
  );
}
