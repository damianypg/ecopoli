/**
 * Clases del clasificador: nombre en español, tacho y consejo de preparación.
 *
 * MODEL_CLASSES son las que el modelo sabe reconocer (ml/config/class_map.json;
 * un test verifica que coincidan). EXTRA_CLASSES no las reconoce todavía: solo
 * aparecen al tocar "Corregir", para ir juntando fotos propias de Peligrosos y
 * Especiales y reentrenar después.
 */
import type { WasteCategory } from "@/config/tachos";

export interface ClassInfo {
  id: string;
  label: string;
  category: WasteCategory;
  tip: string;
}

export const MODEL_CLASSES: Record<string, ClassInfo> = {
  battery: {
    id: "battery",
    label: "Pila o batería",
    category: "peligrosos",
    tip: "No la botes con la basura común: contamina el suelo y el agua. Guárdala en un frasco seco y llévala a un punto de recolección de pilas.",
  },
  biological: {
    id: "biological",
    label: "Restos de comida",
    category: "organicos",
    tip: "Sin fundas ni envases. Escurre los líquidos antes de botarlos; las cáscaras y restos de fruta sirven para compost.",
  },
  cardboard: {
    id: "cardboard",
    label: "Cartón",
    category: "reciclables",
    tip: "Desármalo y aplánalo. Si está mojado o con grasa (como una caja de pizza), va al tacho negro.",
  },
  glass: {
    id: "glass",
    label: "Vidrio",
    category: "reciclables",
    tip: "Vacíalo y enjuágalo. Si está roto, envuélvelo en papel para que nadie se corte. Focos y espejos no van aquí.",
  },
  metal: {
    id: "metal",
    label: "Lata o metal",
    category: "reciclables",
    tip: "Vacíala, enjuágala y aplástala para que ocupe menos espacio.",
  },
  paper: {
    id: "paper",
    label: "Papel",
    category: "reciclables",
    tip: "Debe estar limpio y seco. Servilletas, papel higiénico y papel con comida van al tacho negro.",
  },
  plastic: {
    id: "plastic",
    label: "Plástico (botella o envase)",
    category: "reciclables",
    tip: "Vacíala, enjuágala y aplástala antes de botarla. La tapa también es reciclable.",
  },
  trash: {
    id: "trash",
    label: "Residuo no reciclable",
    category: "no_reciclables",
    tip: "Envolturas metalizadas, servilletas usadas, colillas y empaques sucios. Si puedes, evita estos productos.",
  },
};

export const EXTRA_CLASSES: Record<string, ClassInfo> = {
  medicine: {
    id: "medicine",
    label: "Medicamento",
    category: "peligrosos",
    tip: "No lo botes a la basura ni al inodoro. Llévalo a una farmacia o centro de salud que reciba medicamentos caducados.",
  },
  chemical: {
    id: "chemical",
    label: "Envase de químico",
    category: "peligrosos",
    tip: "Pinturas, solventes, insecticidas. Mantenlo cerrado y entrégalo en un punto de residuos peligrosos.",
  },
  electronic: {
    id: "electronic",
    label: "Aparato electrónico",
    category: "especiales",
    tip: "Celulares, cables, cargadores. Entrégalo en un punto de reciclaje de electrónicos; tienen metales recuperables.",
  },
  bulky: {
    id: "bulky",
    label: "Residuo voluminoso",
    category: "especiales",
    tip: "Muebles, colchones o escombros. Coordina el retiro con el municipio; no los dejes en la calle.",
  },
};

export const ALL_CLASSES: Record<string, ClassInfo> = { ...MODEL_CLASSES, ...EXTRA_CLASSES };

export function classInfo(id: string): ClassInfo | null {
  return ALL_CLASSES[id] ?? null;
}

/** Opciones de "Corregir", agrupadas por tacho en el orden de config/tachos. */
export function correctionOptions(categories: readonly WasteCategory[]): { category: WasteCategory; options: ClassInfo[] }[] {
  return categories.map((category) => ({
    category,
    options: Object.values(ALL_CLASSES).filter((c) => c.category === category),
  }));
}
