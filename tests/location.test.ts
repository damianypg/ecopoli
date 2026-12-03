import { describe, expect, it } from "vitest";
import { MAX_ACCURACY_M, isPreciseFix } from "@/lib/location";
import { REGION_POINTS } from "@/lib/openmeteo";

describe("ubicación del dispositivo", () => {
  it("acepta GPS o wifi y descarta la ubicación por IP o red", () => {
    expect(isPreciseFix(15)).toBe(true);
    expect(isPreciseFix(MAX_ACCURACY_M)).toBe(true);
    expect(isPreciseFix(25_000)).toBe(false); // típico de ubicación por IP
    expect(isPreciseFix(null)).toBe(false);
    expect(isPreciseFix(Number.NaN)).toBe(false);
  });
});

describe("mapa de UV", () => {
  it("consulta las 7 ciudades pedidas", () => {
    expect(REGION_POINTS.map((p) => p.name)).toEqual(["Guayaquil", "Manta", "Quito", "Riobamba", "Cuenca", "Puyo", "Tena"]);
  });
});
