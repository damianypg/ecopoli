/**
 * Categorías de residuos y colores de tacho.
 *
 * Basado en NTE INEN 2841:2014 (Gestión ambiental. Estandarización de colores para
 * recipientes de depósito y almacenamiento temporal de residuos sólidos).
 * POR CONFIRMAR con la norma vigente y con el municipio de Riobamba.
 *
 * Espejo para Python: ml/config/tachos.json (un test verifica que coincidan).
 */

export const WASTE_CATEGORIES = [
  "reciclables",
  "organicos",
  "no_reciclables",
  "peligrosos",
  "especiales",
] as const;

export type WasteCategory = (typeof WASTE_CATEGORIES)[number];

export const BIN_COLORS = ["azul", "verde", "negro", "rojo", "naranja"] as const;
export type BinColor = (typeof BIN_COLORS)[number];

export interface TachoInfo {
  category: WasteCategory;
  label: string;
  color: BinColor;
  colorLabel: string;
  hex: string;
  examples: string[];
}

export const TACHOS_NOTA = "Colores según NTE INEN 2841:2014, por confirmar con la norma y el municipio.";

export const TACHOS: Record<WasteCategory, TachoInfo> = {
  reciclables: {
    category: "reciclables",
    label: "Reciclables",
    color: "azul",
    colorLabel: "Azul",
    hex: "#2F6FD6",
    examples: ["Plástico PET", "Vidrio", "Latas", "Papel y cartón limpio"],
  },
  organicos: {
    category: "organicos",
    label: "Orgánicos",
    color: "verde",
    colorLabel: "Verde",
    hex: "#3FA34D",
    examples: ["Restos de comida", "Cáscaras"],
  },
  no_reciclables: {
    category: "no_reciclables",
    label: "No reciclables",
    color: "negro",
    colorLabel: "Negro",
    hex: "#16181D",
    examples: ["Servilletas usadas", "Envolturas metalizadas", "Colillas"],
  },
  peligrosos: {
    category: "peligrosos",
    label: "Peligrosos",
    color: "rojo",
    colorLabel: "Rojo",
    hex: "#D9443C",
    examples: ["Pilas", "Medicamentos", "Químicos"],
  },
  especiales: {
    category: "especiales",
    label: "Especiales",
    color: "naranja",
    colorLabel: "Naranja",
    hex: "#EC8B2F",
    examples: ["Electrónicos", "Voluminosos"],
  },
};

export function isWasteCategory(value: unknown): value is WasteCategory {
  return typeof value === "string" && (WASTE_CATEGORIES as readonly string[]).includes(value);
}
