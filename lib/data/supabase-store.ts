/**
 * Adaptador Supabase (Postgres + PostGIS + Storage).
 *
 * Las ubicaciones se escriben como EWKT ("SRID=4326;POINT(lon lat)"), que PostgREST
 * convierte a geography, y se leen de las columnas generadas lat/lon.
 * En bins se listan columnas explícitas porque la clave anon no puede leer recorded_by.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  Bin,
  CandidateSite,
  Classification,
  DataStore,
  Evaluation,
  GeoPoint,
  LitterReport,
  NewBin,
  NewCandidateSite,
  NewClassification,
  NewEvaluation,
  NewLitterReport,
} from "./types";

const PHOTO_BUCKET = "fotos";

const BIN_COLUMNS =
  "id, lat, lon, color, category, capacity_l, condition, fill_level, litter_around, photo_url, notes, recorded_at, campus_zone, simulated";
const REPORT_COLUMNS = "id, lat, lon, waste_type, quantity, photo_url, source, created_at, simulated";
const SITE_COLUMNS = "id, lat, lon, description, feasible, simulated";
const CLASSIFICATION_COLUMNS = "id, predicted_class, confidence, corrected_class, photo_url, lat, lon, created_at";
const EVALUATION_COLUMNS = "id, run_at, params, n_recommended, result, notes, simulated";

type Row = Record<string, unknown>;

export function toEwkt(p: GeoPoint): string {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) throw new Error("Ubicación inválida");
  return `SRID=4326;POINT(${p.lon} ${p.lat})`;
}

function point(row: Row): GeoPoint {
  return { lat: Number(row.lat), lon: Number(row.lon) };
}

function optionalPoint(row: Row): GeoPoint | null {
  return row.lat == null || row.lon == null ? null : point(row);
}

export const mapRow = {
  bin: (r: Row): Bin => ({
    id: String(r.id),
    location: point(r),
    color: r.color as Bin["color"],
    category: r.category as Bin["category"],
    capacityL: (r.capacity_l as number | null) ?? null,
    condition: r.condition as Bin["condition"],
    fillLevel: (r.fill_level as Bin["fillLevel"]) ?? null,
    litterAround: (r.litter_around as Bin["litterAround"]) ?? null,
    photoUrl: (r.photo_url as string | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    recordedAt: String(r.recorded_at),
    campusZone: (r.campus_zone as string | null) ?? null,
    simulated: Boolean(r.simulated),
  }),
  report: (r: Row): LitterReport => ({
    id: String(r.id),
    location: point(r),
    wasteType: r.waste_type as LitterReport["wasteType"],
    quantity: r.quantity as LitterReport["quantity"],
    photoUrl: (r.photo_url as string | null) ?? null,
    source: r.source as LitterReport["source"],
    createdAt: String(r.created_at),
    simulated: Boolean(r.simulated),
  }),
  site: (r: Row): CandidateSite => ({
    id: String(r.id),
    location: point(r),
    description: (r.description as string | null) ?? null,
    feasible: Boolean(r.feasible),
    simulated: Boolean(r.simulated),
  }),
  classification: (r: Row): Classification => ({
    id: String(r.id),
    predictedClass: String(r.predicted_class),
    confidence: Number(r.confidence),
    correctedClass: (r.corrected_class as string | null) ?? null,
    photoUrl: (r.photo_url as string | null) ?? null,
    location: optionalPoint(r),
    createdAt: String(r.created_at),
  }),
  evaluation: (r: Row): Evaluation => ({
    id: String(r.id),
    runAt: String(r.run_at),
    params: (r.params as Record<string, unknown>) ?? {},
    nRecommended: Number(r.n_recommended),
    result: (r.result as Record<string, unknown>) ?? {},
    notes: (r.notes as string | null) ?? null,
    simulated: Boolean(r.simulated),
  }),
};

function fail(action: string, error: { message: string }): never {
  throw new Error(`No se pudo ${action}: ${error.message}`);
}

export class SupabaseStore implements DataStore {
  readonly kind = "supabase" as const;
  private client: SupabaseClient;

  constructor(url: string, anonKey: string, client?: SupabaseClient) {
    this.client = client ?? createClient(url, anonKey, { auth: { persistSession: false } });
  }

  async listBins(): Promise<Bin[]> {
    const { data, error } = await this.client.from("bins").select(BIN_COLUMNS);
    if (error) fail("leer los tachos", error);
    return (data as Row[]).map(mapRow.bin);
  }

  async addBin(input: NewBin): Promise<Bin> {
    const { data, error } = await this.client
      .from("bins")
      .insert({
        location: toEwkt(input.location),
        color: input.color,
        category: input.category,
        capacity_l: input.capacityL,
        condition: input.condition,
        fill_level: input.fillLevel,
        litter_around: input.litterAround,
        photo_url: input.photoUrl,
        notes: input.notes,
        recorded_by: input.recordedBy ?? null,
        recorded_at: input.recordedAt,
        campus_zone: input.campusZone,
      })
      .select(BIN_COLUMNS)
      .single();
    if (error) fail("guardar el tacho", error);
    return mapRow.bin(data as Row);
  }

  async listLitterReports(): Promise<LitterReport[]> {
    const { data, error } = await this.client
      .from("litter_reports")
      .select(REPORT_COLUMNS)
      .order("created_at", { ascending: false });
    if (error) fail("leer los reportes", error);
    return (data as Row[]).map(mapRow.report);
  }

  async addLitterReport(input: NewLitterReport): Promise<LitterReport> {
    const { data, error } = await this.client
      .from("litter_reports")
      .insert({
        location: toEwkt(input.location),
        waste_type: input.wasteType,
        quantity: input.quantity,
        photo_url: input.photoUrl,
        source: input.source ?? "app",
      })
      .select(REPORT_COLUMNS)
      .single();
    if (error) fail("guardar el reporte", error);
    return mapRow.report(data as Row);
  }

  async listCandidateSites(): Promise<CandidateSite[]> {
    const { data, error } = await this.client.from("candidate_sites").select(SITE_COLUMNS);
    if (error) fail("leer los sitios candidatos", error);
    return (data as Row[]).map(mapRow.site);
  }

  async addCandidateSite(input: NewCandidateSite): Promise<CandidateSite> {
    const { data, error } = await this.client
      .from("candidate_sites")
      .insert({ location: toEwkt(input.location), description: input.description, feasible: input.feasible })
      .select(SITE_COLUMNS)
      .single();
    if (error) fail("guardar el sitio candidato", error);
    return mapRow.site(data as Row);
  }

  async listClassifications(limit = 50): Promise<Classification[]> {
    const { data, error } = await this.client
      .from("classifications")
      .select(CLASSIFICATION_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) fail("leer las clasificaciones", error);
    return (data as Row[]).map(mapRow.classification);
  }

  async addClassification(input: NewClassification): Promise<Classification> {
    const { data, error } = await this.client
      .from("classifications")
      .insert({
        predicted_class: input.predictedClass,
        confidence: input.confidence,
        location: input.location ? toEwkt(input.location) : null,
      })
      .select(CLASSIFICATION_COLUMNS)
      .single();
    if (error) fail("guardar la clasificación", error);
    return mapRow.classification(data as Row);
  }

  async correctClassification(id: string, correctedClass: string, photoUrl: string | null = null): Promise<boolean> {
    const { data, error } = await this.client.rpc("correct_classification", {
      p_id: id,
      p_class: correctedClass,
      p_photo_url: photoUrl,
    });
    if (error) fail("guardar la corrección", error);
    return data === true;
  }

  async listEvaluations(): Promise<Evaluation[]> {
    const { data, error } = await this.client
      .from("evaluations")
      .select(EVALUATION_COLUMNS)
      .order("run_at", { ascending: false });
    if (error) fail("leer las evaluaciones", error);
    return (data as Row[]).map(mapRow.evaluation);
  }

  async addEvaluation(input: NewEvaluation): Promise<Evaluation> {
    const { data, error } = await this.client
      .from("evaluations")
      .insert({
        params: input.params,
        n_recommended: input.nRecommended,
        result: input.result,
        notes: input.notes,
        simulated: input.simulated ?? false,
      })
      .select(EVALUATION_COLUMNS)
      .single();
    if (error) fail("guardar la evaluación (requiere service_role)", error);
    return mapRow.evaluation(data as Row);
  }

  async uploadPhoto(file: Blob, folder: "reportes" | "tachos" | "clasificaciones"): Promise<string> {
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await this.client.storage
      .from(PHOTO_BUCKET)
      .upload(path, file, { contentType: file.type || "image/jpeg", upsert: false });
    if (error) fail("subir la foto", error);
    return this.client.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
  }
}
