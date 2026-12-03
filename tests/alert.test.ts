import { describe, expect, it } from "vitest";
import { greeting, pickAlert } from "@/lib/alert";

describe("alerta principal de Inicio", () => {
  it("sin datos no hay alerta", () => {
    expect(pickAlert({ aqi: null, uvNow: null })).toBeNull();
  });

  it("gana la peor condición: UV muy alto frente a aire bueno", () => {
    const a = pickAlert({ aqi: 30, uvNow: 9.2 })!;
    expect(a.kind).toBe("uv");
    expect(a.title).toBe("UV muy alto: 9");
    expect(a.href).toBe("/uv");
  });

  it("gana el aire si está peor que el UV", () => {
    const a = pickAlert({ aqi: 170, uvNow: 1 })!;
    expect(a.kind).toBe("air");
    expect(a.title).toContain("AQI 170");
    expect(a.href).toBe("/aire");
  });

  it("en empate gana el UV", () => {
    expect(pickAlert({ aqi: 120, uvNow: 7 })!.kind).toBe("uv");
  });

  it("avisa del pico de más tarde si ahora el UV es bajo", () => {
    const a = pickAlert({ aqi: 20, uvNow: 1, uvPeakLater: { value: 12, time: "2026-12-02T12:00" } })!;
    expect(a.kind).toBe("uv_peak");
    expect(a.title).toBe("UV extremo a las 12h: 12");
  });

  it("todo bajo → mensaje tranquilo", () => {
    expect(pickAlert({ aqi: 20, uvNow: 0 })!.kind).toBe("ok");
  });

  it("saludo según la hora", () => {
    expect(greeting(7)).toBe("Buenos días");
    expect(greeting(15)).toBe("Buenas tardes");
    expect(greeting(22)).toBe("Buenas noches");
    expect(greeting(3)).toBe("Buenas noches");
  });
});
