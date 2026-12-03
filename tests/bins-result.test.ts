import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isInsideCampus } from "@/config/campus";
import { TACHOS, WASTE_CATEGORIES } from "@/config/tachos";
import { type BinsResult, fetchBinsResult } from "@/lib/bins-result";
import seed from "@/lib/data/seed/campus-simulado.json";

const result = JSON.parse(readFileSync("public/data/tachos-resultado.json", "utf-8")) as BinsResult;

describe("resultado del modelo de tachos (public/data)", () => {
  it("está marcado como simulado y es coherente con la semilla", () => {
    expect(result.simulated).toBe(true);
    expect(result.aviso).toMatch(/SIMULADOS/);
    expect(result.summary.existingBins).toBe(seed.bins.length);
    const s = result.summary;
    expect(s.keep + s.relocate + s.new).toBe(s.recommended);
    expect(s.keep + s.relocate + s.surplus).toBe(s.existingBins);
    expect(result.recommended).toHaveLength(s.recommended);
  });

  it("cada tacho recomendado está en el campus, con color válido", () => {
    const seedIds = new Set(seed.bins.map((b) => b.id));
    for (const r of result.recommended) {
      expect(isInsideCampus(r.lat, r.lon)).toBe(true);
      expect(WASTE_CATEGORIES).toContain(r.category);
      expect(r.color).toBe(TACHOS[r.category].color);
      if (r.action !== "nuevo") expect(seedIds.has(r.binId!)).toBe(true);
      if (r.action === "reubicar") expect(r.from).toBeDefined();
    }
  });

  it("la curva de cobertura crece con el número de tachos", () => {
    const pct = result.coverageCurve.map((c) => c.coveredPct);
    expect(pct).toEqual([...pct].sort((a, b) => a - b));
  });

  it("fetchBinsResult valida el formato", async () => {
    const ok = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
    await expect(fetchBinsResult(ok(result))).resolves.toMatchObject({ version: 1 });
    await expect(fetchBinsResult(ok({ version: 2 }))).rejects.toThrow("formato");
    const fail = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(fetchBinsResult(fail)).rejects.toThrow("No se pudo");
  });
});
