/** Contraste WCAG: elige el color de texto legible sobre un fondo dado. */

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Color no válido: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const INK = "#16181D";
export const WHITE = "#FFFFFF";

/** Blanco o tinta, el que tenga más contraste con el fondo. */
export function readableTextOn(bg: string): string {
  return contrastRatio(bg, WHITE) >= contrastRatio(bg, INK) ? WHITE : INK;
}

function darken(hex: string, amount: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const f = (c: number) => Math.round(c * (1 - amount));
  const rgb = [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
  return `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * Fondo + texto con contraste ≥ `min` (WCAG AA = 4.5). Si el color original no
 * llega ni con blanco ni con tinta, se oscurece un poco hasta que el blanco llegue.
 */
export function readablePair(bg: string, min = 4.5): { bg: string; fg: string } {
  let candidate = bg;
  for (let step = 0; step <= 10; step++) {
    const fg = readableTextOn(candidate);
    if (contrastRatio(candidate, fg) >= min) return { bg: candidate, fg };
    candidate = darken(bg, (step + 1) * 0.05);
  }
  return { bg: INK, fg: WHITE };
}
