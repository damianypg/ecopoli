import { describe, expect, it } from "vitest";
import { CAMPUS_CENTER } from "@/config/campus";
import { fitWithin } from "@/lib/classifier/image";
import { LocalStore, MemoryStorage } from "@/lib/data";
import { pointFromParams, toNewReport, validateReport } from "@/lib/report-form";

const inside = { lat: CAMPUS_CENTER.lat, lon: CAMPUS_CENTER.lon };
const params = (o: Record<string, string>) => new URLSearchParams(o);

describe("formulario /reportar", () => {
  it("toma el punto de la URL solo si está dentro del campus", () => {
    expect(pointFromParams(params({ lat: String(inside.lat), lon: String(inside.lon) }))).toEqual(inside);
    expect(pointFromParams(params({ lat: "-0.18", lon: "-78.47" }))).toBeNull(); // Quito
    expect(pointFromParams(params({ lat: "abc", lon: "1" }))).toBeNull();
    expect(pointFromParams(params({}))).toBeNull();
  });

  it("exige punto en el campus, tipo y cantidad", () => {
    expect(Object.keys(validateReport({ point: null, wasteType: null, quantity: null }))).toEqual([
      "point",
      "wasteType",
      "quantity",
    ]);
    expect(validateReport({ point: { lat: -0.18, lon: -78.47 }, wasteType: "organicos", quantity: "poca" }).point).toMatch(
      /campus/,
    );
    expect(validateReport({ point: inside, wasteType: "organicos", quantity: "poca" })).toEqual({});
  });

  it("guarda en litter_reports con source app, anónimo y no simulado", async () => {
    const store = new LocalStore({ storage: new MemoryStorage() });
    const before = (await store.listLitterReports()).length;
    const saved = await store.addLitterReport(
      toNewReport({ point: { lat: -1.6544579123, lon: -78.67988931 }, wasteType: "reciclables", quantity: "mucha" }, null),
    );
    expect(saved.source).toBe("app");
    expect(saved.simulated).toBe(false);
    expect(saved.location).toEqual({ lat: -1.654458, lon: -78.679889 });
    expect(Object.keys(saved)).not.toContain("recordedBy");
    expect((await store.listLitterReports()).length).toBe(before + 1);
  });

  it("toNewReport lanza si el borrador no es válido", () => {
    expect(() => toNewReport({ point: inside, wasteType: null, quantity: "poca" }, null)).toThrow();
  });

  it("reduce fotos sin deformarlas", () => {
    expect(fitWithin(4000, 3000, 1024)).toEqual({ w: 1024, h: 768 });
    expect(fitWithin(800, 600, 1024)).toEqual({ w: 800, h: 600 });
  });
});
