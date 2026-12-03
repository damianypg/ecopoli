import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAMPUS_CENTER, CAMPUS_POLYGON, isInsideCampus } from "@/config/campus";
import { TACHOS, WASTE_CATEGORIES } from "@/config/tachos";
import { createDataStore, LocalStore, MemoryStorage } from "@/lib/data";
import { toEwkt } from "@/lib/data/supabase-store";
import seed from "@/lib/data/seed/campus-simulado.json";

const fixedNow = () => new Date("2026-12-02T12:00:00Z");
const fresh = () => new LocalStore({ storage: new MemoryStorage(), now: fixedNow });
const N_BINS = seed.bins.length;
const N_REPORTS = seed.litterReports.length;

describe("semilla simulada", () => {
  it("tiene 20 tachos y 240 reportes (escenario de ml/bins/simulate.py), todos simulados", () => {
    expect(seed.bins).toHaveLength(20);
    expect(seed.litterReports).toHaveLength(240);
    for (const row of [...seed.bins, ...seed.litterReports, ...seed.candidateSites]) {
      expect(row.simulated).toBe(true);
    }
  });

  it("todos los puntos están dentro del polígono del campus", () => {
    for (const row of [...seed.bins, ...seed.litterReports, ...seed.candidateSites]) {
      expect(isInsideCampus(row.location.lat, row.location.lon)).toBe(true);
    }
  });

  it("cada tacho usa el color que corresponde a su categoría", () => {
    for (const b of seed.bins) {
      expect(WASTE_CATEGORIES).toContain(b.category);
      expect(b.color).toBe(TACHOS[b.category as keyof typeof TACHOS].color);
    }
  });
});

describe("config", () => {
  it("el centro del campus está dentro del polígono y fuera queda fuera", () => {
    expect(isInsideCampus(CAMPUS_CENTER.lat, CAMPUS_CENTER.lon)).toBe(true);
    expect(isInsideCampus(-1.67, -78.65)).toBe(false); // centro de Riobamba
  });

  it("los espejos de Python coinciden con config/*.ts", () => {
    const campus = JSON.parse(readFileSync("ml/config/campus.json", "utf-8"));
    expect(campus.polygon).toEqual(CAMPUS_POLYGON);
    expect(campus.center).toEqual(CAMPUS_CENTER);
    const tachos = JSON.parse(readFileSync("ml/config/tachos.json", "utf-8")).categorias;
    expect(Object.keys(tachos).sort()).toEqual([...WASTE_CATEGORIES].sort());
    for (const cat of WASTE_CATEGORIES) {
      expect(tachos[cat].color).toBe(TACHOS[cat].color);
      expect(tachos[cat].hex).toBe(TACHOS[cat].hex);
    }
  });
});

describe("LocalStore", () => {
  it("lista la semilla sin datos del usuario", async () => {
    const store = fresh();
    expect(await store.listBins()).toHaveLength(N_BINS);
    expect(await store.listLitterReports()).toHaveLength(N_REPORTS);
    expect(await store.listClassifications()).toEqual([]);
  });

  it("agrega un reporte anónimo, no simulado, y persiste en el almacenamiento", async () => {
    const storage = new MemoryStorage();
    const store = new LocalStore({ storage, now: fixedNow });
    const r = await store.addLitterReport({
      location: { lat: -1.654, lon: -78.68 },
      wasteType: "reciclables",
      quantity: "mucha",
      photoUrl: null,
    });
    expect(r.simulated).toBe(false);
    expect(r.source).toBe("app");
    expect(r.createdAt).toBe("2026-12-02T12:00:00.000Z");

    const again = new LocalStore({ storage });
    const list = await again.listLitterReports();
    expect(list).toHaveLength(N_REPORTS + 1);
    expect(list[0].id).toBe(r.id); // el más reciente primero
  });

  it("rechaza ubicaciones inválidas", async () => {
    await expect(
      fresh().addLitterReport({
        location: { lat: Number.NaN, lon: 0 },
        wasteType: "organicos",
        quantity: "poca",
        photoUrl: null,
      }),
    ).rejects.toThrow("Ubicación inválida");
  });

  it("agrega tachos y sitios candidatos sin tocar la semilla", async () => {
    const store = fresh();
    await store.addBin({
      location: { lat: -1.655, lon: -78.679 },
      color: "verde",
      category: "organicos",
      capacityL: 120,
      condition: "bueno",
      fillLevel: "medio",
      litterAround: "poca",
      photoUrl: null,
      notes: null,
      campusZone: "Centro",
    });
    await store.addCandidateSite({ location: { lat: -1.655, lon: -78.679 }, description: "Junto a la cancha", feasible: true });
    expect(await store.listBins()).toHaveLength(N_BINS + 1);
    expect(await store.listCandidateSites()).toHaveLength(seed.candidateSites.length + 1);
    expect(await fresh().listBins()).toHaveLength(N_BINS);
  });

  it("corrige una clasificación una sola vez", async () => {
    const store = fresh();
    const c = await store.addClassification({ predictedClass: "plastic", confidence: 0.82, location: null });
    expect(c.correctedClass).toBeNull();
    expect(await store.correctClassification(c.id, "glass", "data:image/jpeg;base64,AAAA")).toBe(true);
    expect(await store.correctClassification(c.id, "paper")).toBe(false);
    expect(await store.correctClassification("no-existe", "paper")).toBe(false);
    const [saved] = await store.listClassifications();
    expect(saved.correctedClass).toBe("glass");
    expect(saved.photoUrl).toBe("data:image/jpeg;base64,AAAA");
  });

  it("valida la confianza entre 0 y 1", async () => {
    await expect(fresh().addClassification({ predictedClass: "x", confidence: 1.5, location: null })).rejects.toThrow();
  });

  it("guarda evaluaciones y las lista de la más reciente a la más antigua", async () => {
    let t = Date.parse("2026-01-01T00:00:00Z");
    const store = new LocalStore({ storage: new MemoryStorage(), now: () => new Date((t += 1000)) });
    await store.addEvaluation({ params: { radio_m: 50 }, nRecommended: 10, result: {}, notes: "primera" });
    await store.addEvaluation({ params: { radio_m: 60 }, nRecommended: 8, result: {}, notes: "segunda" });
    const list = await store.listEvaluations();
    expect(list.map((e) => e.notes)).toEqual(["segunda", "primera"]);
  });

  it("ignora datos corruptos en el almacenamiento", async () => {
    const storage = new MemoryStorage();
    storage.setItem("ecopoli:v1:litter_reports", "{no es json");
    expect(await new LocalStore({ storage }).listLitterReports()).toHaveLength(N_REPORTS);
  });

  it("convierte fotos pequeñas a data URL y rechaza las grandes", async () => {
    const store = fresh();
    const url = await store.uploadPhoto(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }));
    expect(url).toBe("data:image/png;base64,AQID");
    await expect(store.uploadPhoto(new Blob([new Uint8Array(1_000_001)]))).rejects.toThrow("muy grande");
  });

  it("reset borra solo lo agregado por el usuario", async () => {
    const store = fresh();
    await store.addCandidateSite({ location: { lat: -1.655, lon: -78.679 }, description: null, feasible: true });
    store.reset();
    expect(await store.listCandidateSites()).toHaveLength(seed.candidateSites.length);
  });
});

describe("selección de adaptador", () => {
  it("usa LocalStore sin variables de Supabase", () => {
    expect(createDataStore({}).kind).toBe("local");
    expect(createDataStore({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" }).kind).toBe("local");
  });

  it("usa SupabaseStore con URL y clave anon", () => {
    const store = createDataStore({
      NEXT_PUBLIC_SUPABASE_URL: "https://ejemplo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "clave-de-prueba",
    });
    expect(store.kind).toBe("supabase");
  });

  it("escribe los puntos como EWKT lon/lat", () => {
    expect(toEwkt({ lat: -1.654, lon: -78.68 })).toBe("SRID=4326;POINT(-78.68 -1.654)");
  });
});
