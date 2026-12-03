/**
 * Escala del índice UV (OMS): ≤2 Bajo · ≤5 Moderado · ≤7 Alto · ≤10 Muy alto · 11+ Extremo.
 * Colores de CLAUDE.md / mockup UV.dc.html. El índice se redondea al entero más
 * cercano antes de clasificarlo, como hace la OMS al publicarlo.
 */

export type UvLevelId = "low" | "moderate" | "high" | "very_high" | "extreme";

export interface UvLevel {
  id: UvLevelId;
  max: number;
  label: string;
  color: string;
  /** Etiqueta sobre el fondo oscuro de la tarjeta (contraste ≥ 4.5:1). */
  badgeBg: string;
  badgeFg: string;
  /** Tarjetas de consejos. */
  tipBg: string;
  tipFg: string;
  tipIcon: string;
  tips: readonly string[];
}

export const UV_LEVELS: readonly UvLevel[] = [
  {
    id: "low",
    max: 2,
    label: "Bajo",
    color: "#3FA34D",
    badgeBg: "#2E7D3A",
    badgeFg: "#FFFFFF",
    tipBg: "#E1EDE6",
    tipFg: "#1F3B2C",
    tipIcon: "#1F5E43",
    tips: ["Sin protección especial", "Gafas si hay reflejo", "Protector si estarás horas afuera", "Revisa el pico del día"],
  },
  {
    id: "moderate",
    max: 5,
    label: "Moderado",
    color: "#E8C33A",
    badgeBg: "#E8C33A",
    badgeFg: "#16181D",
    tipBg: "#F6ECC2",
    tipFg: "#3F3305",
    tipIcon: "#7A6209",
    tips: ["Protector FPS 30+", "Gorra y gafas UV", "Sombra al mediodía", "Reaplica cada 2 h"],
  },
  {
    id: "high",
    max: 7,
    label: "Alto",
    color: "#EC8B2F",
    badgeBg: "#EC8B2F",
    badgeFg: "#16181D",
    tipBg: "#FBE1C8",
    tipFg: "#4D2606",
    tipIcon: "#A6520F",
    tips: ["Protector FPS 50+", "Gorra y gafas UV", "Sombra de 11 a 15 h", "Reaplica cada 2 h"],
  },
  {
    id: "very_high",
    max: 10,
    label: "Muy alto",
    color: "#D9443C",
    badgeBg: "#C23A34",
    badgeFg: "#FFFFFF",
    tipBg: "#F7E3DF",
    tipFg: "#4A1B18",
    tipIcon: "#A3302B",
    tips: ["Protector FPS 50+", "Gorra y gafas UV", "Sombra de 11 a 15 h", "Reaplica cada 2 h"],
  },
  {
    id: "extreme",
    max: Infinity,
    label: "Extremo",
    color: "#9B59C7",
    badgeBg: "#8A47B5",
    badgeFg: "#FFFFFF",
    tipBg: "#EFE3F6",
    tipFg: "#3B1A4F",
    tipIcon: "#7A3BA3",
    tips: ["Evita el sol de 10 a 16 h", "FPS 50+ cada 2 h", "Gorra de ala ancha y gafas UV", "Manga larga y sombra"],
  },
];

export function roundUv(uv: number): number {
  return Math.max(0, Math.round(uv));
}

export function uvLevel(uv: number): UvLevel {
  const v = roundUv(uv);
  return UV_LEVELS.find((l) => v <= l.max) ?? UV_LEVELS[UV_LEVELS.length - 1];
}

/**
 * Posición (0–1) del marcador en la barra del mockup, cuyos tramos miden
 * 3fr 3fr 2fr 3fr 2fr (0–2, 3–5, 6–7, 8–10, 11+). Cada unidad de índice = 1/13.
 */
export function uvScalePosition(uv: number): number {
  const v = Math.min(roundUv(uv), 12);
  return Math.min((v + 0.5) / 13, 1);
}
