/**
 * Adaptador local: la app funciona completa sin Supabase.
 *
 * - Lectura = semilla JSON (datos SIMULADOS) + lo que el usuario agregó en este dispositivo.
 * - Escritura = solo en localStorage (clave "ecopoli:v1:<tabla>"); la semilla nunca se modifica.
 * - Sin `window` (render en el servidor, tests) usa un almacenamiento en memoria.
 */
import seedJson from "./seed/campus-simulado.json";
import type {
  Bin,
  CandidateSite,
  Classification,
  DataStore,
  Evaluation,
  LitterReport,
  NewBin,
  NewCandidateSite,
  NewClassification,
  NewEvaluation,
  NewLitterReport,
} from "./types";

/** Subconjunto de la Web Storage API que usamos (permite inyectar un falso en tests). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

interface SeedData {
  bins: Bin[];
  litterReports: LitterReport[];
  candidateSites: CandidateSite[];
  evaluations?: Evaluation[];
}

const SEED = seedJson as unknown as SeedData;
const PREFIX = "ecopoli:v1:";
/** Tope para fotos guardadas como data URL (localStorage suele permitir ~5 MB en total). */
export const LOCAL_PHOTO_MAX_BYTES = 1_000_000;

type Table = "bins" | "litter_reports" | "candidate_sites" | "classifications" | "evaluations";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultStorage(): StorageLike {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  } catch {
    // Safari en modo privado puede lanzar al acceder a localStorage.
  }
  return new MemoryStorage();
}

function byDateDesc<T>(key: (item: T) => string) {
  return (a: T, b: T) => key(b).localeCompare(key(a));
}

function assertPoint(lat: number, lon: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error("Ubicación inválida");
  }
}

export class LocalStore implements DataStore {
  readonly kind = "local" as const;
  private storage: StorageLike;
  private seed: SeedData;
  private now: () => Date;

  constructor(opts: { storage?: StorageLike; seed?: SeedData; now?: () => Date } = {}) {
    this.storage = opts.storage ?? defaultStorage();
    this.seed = opts.seed ?? SEED;
    this.now = opts.now ?? (() => new Date());
  }

  private read<T>(table: Table): T[] {
    const raw = this.storage.getItem(PREFIX + table);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return []; // dato corrupto: se ignora en vez de romper la app
    }
  }

  private write<T>(table: Table, rows: T[]) {
    try {
      this.storage.setItem(PREFIX + table, JSON.stringify(rows));
    } catch {
      throw new Error("No hay espacio en el dispositivo para guardar el registro.");
    }
  }

  private append<T>(table: Table, row: T): T {
    this.write(table, [...this.read<T>(table), row]);
    return row;
  }

  /** Borra todo lo agregado en este dispositivo (la semilla queda intacta). */
  reset() {
    (["bins", "litter_reports", "candidate_sites", "classifications", "evaluations"] as Table[]).forEach((t) =>
      this.storage.removeItem(PREFIX + t),
    );
  }

  async listBins(): Promise<Bin[]> {
    return [...this.seed.bins, ...this.read<Bin>("bins")];
  }

  async addBin(input: NewBin): Promise<Bin> {
    assertPoint(input.location.lat, input.location.lon);
    return this.append<Bin>("bins", {
      ...input,
      id: newId(),
      recordedAt: input.recordedAt ?? this.now().toISOString(),
      simulated: false,
    });
  }

  async listLitterReports(): Promise<LitterReport[]> {
    return [...this.seed.litterReports, ...this.read<LitterReport>("litter_reports")].sort(
      byDateDesc((r) => r.createdAt),
    );
  }

  async addLitterReport(input: NewLitterReport): Promise<LitterReport> {
    assertPoint(input.location.lat, input.location.lon);
    return this.append<LitterReport>("litter_reports", {
      ...input,
      source: input.source ?? "app",
      id: newId(),
      createdAt: this.now().toISOString(),
      simulated: false,
    });
  }

  async listCandidateSites(): Promise<CandidateSite[]> {
    return [...this.seed.candidateSites, ...this.read<CandidateSite>("candidate_sites")];
  }

  async addCandidateSite(input: NewCandidateSite): Promise<CandidateSite> {
    assertPoint(input.location.lat, input.location.lon);
    return this.append<CandidateSite>("candidate_sites", { ...input, id: newId(), simulated: false });
  }

  async listClassifications(limit = 50): Promise<Classification[]> {
    return this.read<Classification>("classifications")
      .sort(byDateDesc((c) => c.createdAt))
      .slice(0, limit);
  }

  async addClassification(input: NewClassification): Promise<Classification> {
    if (!(input.confidence >= 0 && input.confidence <= 1)) throw new Error("Confianza fuera de rango (0–1)");
    if (input.location) assertPoint(input.location.lat, input.location.lon);
    return this.append<Classification>("classifications", {
      ...input,
      id: newId(),
      correctedClass: null,
      photoUrl: null,
      createdAt: this.now().toISOString(),
    });
  }

  async correctClassification(id: string, correctedClass: string, photoUrl: string | null = null): Promise<boolean> {
    if (!correctedClass) return false;
    const rows = this.read<Classification>("classifications");
    const row = rows.find((c) => c.id === id);
    if (!row || row.correctedClass !== null) return false;
    row.correctedClass = correctedClass;
    row.photoUrl = photoUrl;
    this.write("classifications", rows);
    return true;
  }

  async listEvaluations(): Promise<Evaluation[]> {
    return [...(this.seed.evaluations ?? []), ...this.read<Evaluation>("evaluations")].sort(
      byDateDesc((e) => e.runAt),
    );
  }

  async addEvaluation(input: NewEvaluation): Promise<Evaluation> {
    return this.append<Evaluation>("evaluations", {
      ...input,
      simulated: input.simulated ?? false,
      id: newId(),
      runAt: this.now().toISOString(),
    });
  }

  async uploadPhoto(file: Blob): Promise<string> {
    if (file.size > LOCAL_PHOTO_MAX_BYTES) {
      throw new Error("La foto es muy grande para guardarla en el dispositivo (máx. 1 MB).");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:${file.type || "image/jpeg"};base64,${btoa(binary)}`;
  }
}
