/**
 * Lógica del formulario ciudadano /reportar (sin React, para poder probarla).
 */
import { isInsideCampus } from "@/config/campus";
import { isWasteCategory, type WasteCategory } from "@/config/tachos";
import { QUANTITIES, type GeoPoint, type NewLitterReport, type Quantity } from "@/lib/data/types";

export interface ReportDraft {
  point: GeoPoint | null;
  wasteType: WasteCategory | null;
  quantity: Quantity | null;
}

/** Punto inicial desde la URL (?lat=&lon=, lo manda el botón "Reportar basura aquí" del mapa). */
export function pointFromParams(params: { get(name: string): string | null }): GeoPoint | null {
  const lat = Number(params.get("lat"));
  const lon = Number(params.get("lon"));
  if (!params.get("lat") || !params.get("lon") || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return isInsideCampus(lat, lon) ? { lat, lon } : null;
}

export type ReportErrors = Partial<Record<keyof ReportDraft, string>>;

export function validateReport(draft: ReportDraft): ReportErrors {
  const errors: ReportErrors = {};
  if (!draft.point) errors.point = "Marca en el mapa dónde está la basura.";
  else if (!isInsideCampus(draft.point.lat, draft.point.lon))
    errors.point = "Por ahora solo recibimos reportes dentro del campus ESPOCH.";
  if (!draft.wasteType || !isWasteCategory(draft.wasteType)) errors.wasteType = "Elige qué tipo de basura es.";
  if (!draft.quantity || !(QUANTITIES as readonly string[]).includes(draft.quantity))
    errors.quantity = "Elige cuánta basura hay.";
  return errors;
}

/** Reporte listo para guardar en litter_reports (source "app", anónimo). */
export function toNewReport(draft: ReportDraft, photoUrl: string | null): NewLitterReport {
  const errors = validateReport(draft);
  const first = Object.values(errors)[0];
  if (first) throw new Error(first);
  return {
    // ~1 m de precisión basta para ubicar un tacho; no se guarda más.
    location: { lat: Number(draft.point!.lat.toFixed(6)), lon: Number(draft.point!.lon.toFixed(6)) },
    wasteType: draft.wasteType!,
    quantity: draft.quantity!,
    photoUrl,
    source: "app",
  };
}
