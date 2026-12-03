"use client";

/**
 * Mapa Leaflet del campus (solo cliente; se carga con next/dynamic sin SSR).
 *
 * - Fondo: teselas de OpenStreetMap (gratis, sin clave). Si no cargan (sin internet),
 *   el polígono del campus y todos los puntos se siguen viendo sobre un fondo neutro.
 * - Marcadores dibujados con CircleMarker / divIcon: no se usan las imágenes por
 *   defecto de Leaflet (que fallan con los bundlers) ni nada externo.
 */
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { CAMPUS_BOUNDS, CAMPUS_POLYGON } from "@/config/campus";
import { TACHOS } from "@/config/tachos";
import { rankRecommended, type BinsResult } from "@/lib/bins-result";
import type { Bin, LitterReport } from "@/lib/data";
import { LABELS } from "@/lib/data";

export type MapFilter = "reportes" | "tachos" | "ambos";

export interface CampusMapProps {
  filter: MapFilter;
  bins: Bin[];
  reports: LitterReport[];
  result: BinsResult | null;
  /** Centra el mapa en este punto (p. ej. al tocar una zona de la lista). */
  focus: { lat: number; lon: number; key: number } | null;
  onCenterChange?: (center: { lat: number; lon: number }) => void;
  onTilesError?: () => void;
}

const REPORT_COLOR = "#D9622B";
const ACTION_LABEL = { mantener: "Mantener", reubicar: "Reubicar aquí", nuevo: "Tacho nuevo" } as const;

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
}

function binIcon(hex: string, surplus: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<span style="display:block;width:18px;height:18px;border-radius:5px;background:${hex};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.45);${
      surplus ? "opacity:.55;" : ""
    }"></span>`,
  });
}

function recommendedIcon(n: number, hex: string) {
  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:17px;background:#1C2433;border:3px solid ${hex};box-shadow:0 4px 10px rgba(28,36,51,.35);color:#fff;font:800 12px/1 var(--font-jakarta),system-ui,sans-serif">${n}</span>`,
  });
}

function zoneIcon(id: number) {
  return L.divIcon({
    className: "",
    iconSize: [26, 20],
    iconAnchor: [13, 10],
    html: `<span style="display:flex;align-items:center;justify-content:center;height:20px;padding:0 6px;border-radius:10px;background:#9FD3B4;color:#11151C;font:800 11px/1 var(--font-jakarta),system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.3)">Z${id}</span>`,
  });
}

function FitCampus() {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(CAMPUS_BOUNDS, { padding: [12, 12] });
  }, [map]);
  return null;
}

function FocusOn({ focus }: { focus: CampusMapProps["focus"] }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lon], 18, { duration: 0.6 });
  }, [map, focus]);
  return null;
}

function CenterTracker({ onChange }: { onChange?: CampusMapProps["onCenterChange"] }) {
  const map = useMapEvents({
    moveend: () => {
      const c = map.getCenter();
      onChange?.({ lat: c.lat, lon: c.lng });
    },
  });
  return null;
}

export default function CampusMap({ filter, bins, reports, result, focus, onCenterChange, onTilesError }: CampusMapProps) {
  const showReports = filter !== "tachos";
  const showBins = filter !== "reportes";
  const ring = useMemo(() => CAMPUS_POLYGON.map(([lon, lat]) => [lat, lon] as [number, number]), []);
  const surplusIds = useMemo(() => new Set(result?.surplus.map((s) => s.binId) ?? []), [result]);
  const recommended = useMemo(() => rankRecommended(result), [result]);

  return (
    <MapContainer
      center={[(CAMPUS_BOUNDS[0][0] + CAMPUS_BOUNDS[1][0]) / 2, (CAMPUS_BOUNDS[0][1] + CAMPUS_BOUNDS[1][1]) / 2]}
      zoom={16}
      minZoom={14}
      maxZoom={19}
      className="h-full w-full"
      style={{ background: "#E4E2DC" }}
      attributionControl
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        maxZoom={19}
        eventHandlers={{ tileerror: () => onTilesError?.() }}
      />
      <FitCampus />
      <FocusOn focus={focus} />
      <CenterTracker onChange={onCenterChange} />

      <Polygon
        positions={ring}
        pathOptions={{ color: "#1F5E43", weight: 2, dashArray: "6 6", fillColor: "#1F5E43", fillOpacity: 0.04 }}
        interactive={false}
      />

      {/* Zonas de acumulación (DBSCAN) */}
      {showReports &&
        result?.zones.map((z) => (
          <Circle
            key={`zone-${z.id}`}
            center={[z.lat, z.lon]}
            radius={Math.max(z.radiusM, 15)}
            pathOptions={{ color: REPORT_COLOR, weight: 1.5, dashArray: "4 4", fillOpacity: 0.06 }}
            interactive={false}
          />
        ))}

      {showReports &&
        reports.map((r) => (
          <CircleMarker
            key={r.id}
            center={[r.location.lat, r.location.lon]}
            radius={r.quantity === "mucha" ? 6 : r.quantity === "media" ? 5 : 4}
            pathOptions={{
              color: r.simulated ? REPORT_COLOR : "#FFFFFF",
              weight: r.simulated ? 0 : 2,
              fillColor: REPORT_COLOR,
              fillOpacity: r.simulated ? 0.75 : 1,
            }}
          >
            <Popup>
              <strong>Reporte de basura{r.simulated ? " (simulado)" : ""}</strong>
              <br />
              {TACHOS[r.wasteType].label} · cantidad {LABELS.quantity[r.quantity].toLowerCase()}
              <br />
              {fmtDate(r.createdAt)} · {r.source === "app" ? (r.simulated ? "app" : "tu reporte") : "recorrido"}
            </Popup>
          </CircleMarker>
        ))}

      {showReports &&
        result?.zones.map((z) => <Marker key={`zl-${z.id}`} position={[z.lat, z.lon]} icon={zoneIcon(z.id)} interactive={false} />)}

      {/* Tachos actuales */}
      {showBins &&
        bins.map((b) => {
          const surplus = surplusIds.has(b.id);
          return (
            <Marker key={b.id} position={[b.location.lat, b.location.lon]} icon={binIcon(TACHOS[b.category].hex, surplus)}>
              <Popup>
                <strong>
                  Tacho {TACHOS[b.category].colorLabel.toLowerCase()} · {TACHOS[b.category].label}
                  {b.simulated ? " (simulado)" : ""}
                </strong>
                <br />
                Estado: {LABELS.condition[b.condition].toLowerCase()}
                {b.fillLevel ? ` · ${LABELS.fillLevel[b.fillLevel].toLowerCase()}` : ""}
                {surplus && (
                  <>
                    <br />
                    Según el modelo, sobra aquí (se puede mover).
                  </>
                )}
              </Popup>
            </Marker>
          );
        })}

      {/* Recomendación del modelo: halo de cobertura + pin numerado */}
      {showBins &&
        recommended.map((r) => (
          <Circle
            key={`halo-${r.id}`}
            center={[r.lat, r.lon]}
            radius={r.radiusM}
            pathOptions={{ color: "#9FD3B4", weight: 1, fillColor: "#9FD3B4", fillOpacity: 0.28 }}
            interactive={false}
          />
        ))}
      {showBins &&
        recommended.map((r) =>
          r.action === "reubicar" && r.from ? (
            <Polyline
              key={`mv-${r.id}`}
              positions={[
                [r.from.lat, r.from.lon],
                [r.lat, r.lon],
              ]}
              pathOptions={{ color: "#1C2433", weight: 1.5, dashArray: "3 5", opacity: 0.7 }}
              interactive={false}
            />
          ) : null,
        )}
      {showBins &&
        recommended.map((r, i) => (
          <Marker key={r.id} position={[r.lat, r.lon]} icon={recommendedIcon(i + 1, r.hex)} zIndexOffset={1000}>
            <Popup>
              <strong>
                Tacho sugerido {i + 1}: {TACHOS[r.category].colorLabel.toLowerCase()} ({TACHOS[r.category].label})
              </strong>
              <br />
              {ACTION_LABEL[r.action]}
              {r.action === "reubicar" && r.moveM ? ` (traer un tacho que está a ${Math.round(r.moveM)} m)` : ""}
              <br />
              Cubre {r.nReports} reportes a ≤ {Math.round(r.radiusM)} m
              {r.notes.map((n) => (
                <span key={n}>
                  <br />· {n}
                </span>
              ))}
            </Popup>
          </Marker>
        ))}
    </MapContainer>
  );
}
