/**
 * Tipos de la capa de datos. Los slugs coinciden con los CHECK de
 * supabase/migrations/20261202000100_base.sql.
 */
import type { BinColor, WasteCategory } from "@/config/tachos";

export type { BinColor, WasteCategory };

export const BIN_CONDITIONS = ["bueno", "danado", "sin_tapa"] as const;
export type BinCondition = (typeof BIN_CONDITIONS)[number];

export const FILL_LEVELS = ["vacio", "medio", "lleno", "desbordado"] as const;
export type FillLevel = (typeof FILL_LEVELS)[number];

export const LITTER_LEVELS = ["ninguna", "poca", "mucha"] as const;
export type LitterAround = (typeof LITTER_LEVELS)[number];

export const QUANTITIES = ["poca", "media", "mucha"] as const;
export type Quantity = (typeof QUANTITIES)[number];

export const REPORT_SOURCES = ["recorrido", "app"] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

/** Etiquetas en español para la UI. */
export const LABELS = {
  condition: { bueno: "Bueno", danado: "Dañado", sin_tapa: "Sin tapa" },
  fillLevel: { vacio: "Vacío", medio: "Medio", lleno: "Lleno", desbordado: "Desbordado" },
  litterAround: { ninguna: "Ninguna", poca: "Poca", mucha: "Mucha" },
  quantity: { poca: "Poca", media: "Media", mucha: "Mucha" },
  source: { recorrido: "Recorrido", app: "App" },
} as const;

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface Bin {
  id: string;
  location: GeoPoint;
  color: BinColor;
  category: WasteCategory;
  capacityL: number | null;
  condition: BinCondition;
  fillLevel: FillLevel | null;
  litterAround: LitterAround | null;
  photoUrl: string | null;
  notes: string | null;
  /** Solo lo ve el administrador; el adaptador Supabase con clave anon no lo lee. */
  recordedBy?: string | null;
  recordedAt: string;
  campusZone: string | null;
  simulated: boolean;
}

export interface LitterReport {
  id: string;
  location: GeoPoint;
  wasteType: WasteCategory;
  quantity: Quantity;
  photoUrl: string | null;
  source: ReportSource;
  createdAt: string;
  simulated: boolean;
}

export interface CandidateSite {
  id: string;
  location: GeoPoint;
  description: string | null;
  feasible: boolean;
  simulated: boolean;
}

export interface Classification {
  id: string;
  predictedClass: string;
  confidence: number;
  correctedClass: string | null;
  photoUrl: string | null;
  location: GeoPoint | null;
  createdAt: string;
}

export interface Evaluation {
  id: string;
  runAt: string;
  params: Record<string, unknown>;
  nRecommended: number;
  /** FeatureCollection GeoJSON con los tachos recomendados. */
  result: Record<string, unknown>;
  notes: string | null;
  simulated: boolean;
}

export type NewBin = Omit<Bin, "id" | "recordedAt" | "simulated"> & { recordedAt?: string };
export type NewLitterReport = Omit<LitterReport, "id" | "createdAt" | "simulated" | "source"> & {
  source?: ReportSource;
};
export type NewCandidateSite = Omit<CandidateSite, "id" | "simulated">;
export type NewClassification = Omit<Classification, "id" | "createdAt" | "correctedClass" | "photoUrl">;
export type NewEvaluation = Omit<Evaluation, "id" | "runAt" | "simulated"> & { simulated?: boolean };

/** Interfaz única de datos. La app solo usa esto; nunca habla con Supabase o localStorage directo. */
export interface DataStore {
  readonly kind: "supabase" | "local";

  listBins(): Promise<Bin[]>;
  addBin(input: NewBin): Promise<Bin>;

  listLitterReports(): Promise<LitterReport[]>;
  addLitterReport(input: NewLitterReport): Promise<LitterReport>;

  listCandidateSites(): Promise<CandidateSite[]>;
  addCandidateSite(input: NewCandidateSite): Promise<CandidateSite>;

  listClassifications(limit?: number): Promise<Classification[]>;
  addClassification(input: NewClassification): Promise<Classification>;
  /** Fija la clase corregida (una sola vez). Devuelve false si no se pudo. */
  correctClassification(id: string, correctedClass: string, photoUrl?: string | null): Promise<boolean>;

  listEvaluations(): Promise<Evaluation[]>;
  /** En Supabase requiere service_role; desde el navegador fallará a propósito. */
  addEvaluation(input: NewEvaluation): Promise<Evaluation>;

  /**
   * Guarda una foto y devuelve su URL. Quien llama debe haber borrado ya los
   * metadatos EXIF (re-codificando la imagen en un canvas).
   */
  uploadPhoto(file: Blob, folder: "reportes" | "tachos" | "clasificaciones"): Promise<string>;
}
