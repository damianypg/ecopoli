/**
 * Contraste de texto (WCAG AA, ≥ 4.5:1) de los colores fijos de la app.
 * La app es solo de modo claro: estos pares no cambian con el tema del sistema.
 */
import { describe, expect, it } from "vitest";
import { AQI_LEVELS } from "@/lib/aqi";
import { contrastRatio } from "@/lib/color";
import { UV_LEVELS } from "@/lib/uv";

const PAGE = "#FAF9F7";
const SURFACE = "#FFFFFF";
const MAP = "#1C2433";
const PRIMARY = "#1F5E43";
const PRIMARY_SOFT = "#E1EDE6";

const FIXED: [string, string, string][] = [
  ["texto principal", "#16181D", PAGE],
  ["texto secundario en fondo", "#5E6168", PAGE],
  ["texto secundario en tarjeta", "#5E6168", SURFACE],
  ["texto secundario en verde suave", "#5E6168", PRIMARY_SOFT],
  ["enlace verde", PRIMARY, PAGE],
  ["botón primario", "#FFFFFF", PRIMARY],
  ["tarjeta oscura: título", "#FFFFFF", MAP],
  ["tarjeta oscura: etiqueta", "#C9CFDB", MAP],
  ["tarjeta oscura: texto", "#DCE1EA", MAP],
  ["botón de cámara (barra inferior)", "#FFFFFF", MAP],
  ["ícono sobre acento", MAP, "#9FD3B4"],
  ["aviso simulado", "#3F3305", "#FBF5DD"],
  ["aviso de error", "#8A3A12", "#FBEDE6"],
  ["error de formulario", "#B3261E", PAGE],
  ["ícono aire (Inicio)", "#1F5E43", "#E1EDE6"],
  ["ícono UV (Inicio)", "#A3302B", "#F7E3DF"],
  ["ícono clasificar (Inicio)", "#1F5C94", "#DCE7F3"],
  ["ícono reportar (Inicio)", "#9A4F12", "#F6E6D3"],
  ["escritorio: texto", "#CFE6D8", "#143D2C"],
  ["escritorio: acento", "#9FD3B4", "#143D2C"],
];

describe("contraste ≥ 4.5:1", () => {
  it.each(FIXED)("%s", (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(AQI_LEVELS.map((l) => [l.label, l] as const))("etiqueta de aire %s", (_n, l) => {
    expect(contrastRatio(l.badgeFg, l.badgeBg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UV_LEVELS.map((l) => [l.label, l] as const))("UV %s: etiqueta y consejos", (_n, l) => {
    expect(contrastRatio(l.badgeFg, l.badgeBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(l.tipFg, l.tipBg)).toBeGreaterThanOrEqual(4.5);
  });
});
