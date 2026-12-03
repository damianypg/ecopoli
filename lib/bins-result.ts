/**
 * Resultado del modelo de ubicación de tachos (ml/bins/report.py).
 *
 * El script escribe ml/bins/output/resultado.json y lo copia a
 * public/data/tachos-resultado.json, que la app sirve como archivo estático.
 * Con datos simulados, `simulated` es true y la UI debe decirlo.
 */
import type { WasteCategory } from "@/config/tachos";
import { withBase } from "@/lib/base-path";

export type BinAction = "mantener" | "reubicar" | "nuevo";

export interface RecommendedBin {
  id: string;
  action: BinAction;
  lat: number;
  lon: number;
  category: WasteCategory;
  color: string;
  hex: string;
  /** Categorías con ≥ 30 % del peso: conviene un punto doble. */
  alsoCategories: WasteCategory[];
  radiusM: number;
  coveredWeight: number;
  nReports: number;
  binId: string | null;
  siteId: string | null;
  currentCategory: WasteCategory | null;
  notes: string[];
  /** Solo en "reubicar": de dónde sale el tacho. */
  from?: { lat: number; lon: number };
  moveM?: number;
}

export interface BinsResult {
  version: 1;
  simulated: boolean;
  aviso: string | null;
  source: string;
  generatedAt: string;
  dataFrom: string | null;
  dataTo: string | null;
  params: Record<string, unknown> & { radius_m: number; eps_m_used: number };
  summary: {
    existingBins: number;
    recommended: number;
    recommendedStrict: number;
    elbow: number | null;
    keep: number;
    relocate: number;
    new: number;
    surplus: number;
    reports: number;
    zones: number;
    coveredBeforePct: number;
    coveredAfterPct: number;
    zoneCoveredBeforePct: number;
    zoneCoveredAfterPct: number;
  };
  coverageCurve: { p: number; coveredPct: number }[];
  zones: {
    id: number;
    lat: number;
    lon: number;
    weight: number;
    nReports: number;
    radiusM: number;
    dominantCategory: WasteCategory;
    coveredBeforePct: number;
    coveredAfterPct: number;
  }[];
  recommended: RecommendedBin[];
  surplus: {
    binId: string;
    lat: number;
    lon: number;
    category: WasteCategory;
    color: string;
    lostWeight: number;
    note: string | null;
  }[];
  warnings: string[];
}

export const BINS_RESULT_URL = withBase("/data/tachos-resultado.json");

export function isBinsResult(value: unknown): value is BinsResult {
  const v = value as Partial<BinsResult> | null;
  return !!v && v.version === 1 && Array.isArray(v.recommended) && Array.isArray(v.zones) && !!v.summary;
}

export async function fetchBinsResult(fetchImpl: typeof fetch = fetch): Promise<BinsResult> {
  let res: Response;
  try {
    res = await fetchImpl(BINS_RESULT_URL);
  } catch {
    throw new Error("No se pudo cargar la recomendación de tachos. Revisa tu conexión.");
  }
  if (!res.ok) throw new Error("No se pudo cargar la recomendación de tachos.");
  const data = (await res.json()) as unknown;
  if (!isBinsResult(data)) {
    throw new Error("El archivo de recomendación de tachos no tiene el formato esperado.");
  }
  return data;
}

/**
 * Último informe del modelo: primero la tabla `evaluations` (si hay Supabase y la
 * última fila trae el resultado completo en `result`), si no el JSON estático que
 * escribe `ml/bins/report.py`.
 */
export async function loadLatestBinsResult(
  listEvaluations: () => Promise<{ result: Record<string, unknown> }[]>,
  fetchImpl: typeof fetch = fetch,
): Promise<BinsResult> {
  try {
    const [latest] = await listEvaluations();
    if (latest && isBinsResult(latest.result)) return latest.result;
  } catch {
    // Sin Supabase o sin permiso: se usa el archivo estático.
  }
  return fetchBinsResult(fetchImpl);
}

/** Tachos sugeridos ordenados por basura cubierta (el número del pin en el mapa = posición + 1). */
export function rankRecommended(result: BinsResult | null): RecommendedBin[] {
  return [...(result?.recommended ?? [])].sort((a, b) => b.coveredWeight - a.coveredWeight);
}
