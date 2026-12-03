/**
 * Escala del Índice de Calidad del Aire de EE. UU. (US AQI, EPA), la que devuelve
 * Open-Meteo como `us_aqi`. Cortes: 0–50, 51–100, 101–150, 151–200, 201–300, 301–500.
 * Colores del mockup (Aire.dc.html). Textos de recomendación basados en la guía
 * de la EPA (AirNow) adaptados al español.
 */

export type AqiLevelId = "good" | "moderate" | "usg" | "unhealthy" | "very_unhealthy" | "hazardous";

export interface AqiLevel {
  id: AqiLevelId;
  /** Límite superior inclusivo del tramo. */
  max: number;
  label: string;
  /** Color de la escala y las barras. */
  color: string;
  /** Fondo y texto de la etiqueta (contraste ≥ 4.5:1). */
  badgeBg: string;
  badgeFg: string;
  advice: { title: string; text: string };
}

export const AQI_LEVELS: readonly AqiLevel[] = [
  {
    id: "good",
    max: 50,
    label: "Buena",
    color: "#3FA34D",
    badgeBg: "#D7EBDD",
    badgeFg: "#1F5E43",
    advice: {
      title: "Puedes salir con normalidad",
      text: "Buen momento para caminar o hacer ejercicio al aire libre.",
    },
  },
  {
    id: "moderate",
    max: 100,
    label: "Moderada",
    color: "#E8C33A",
    badgeBg: "#F6ECC2",
    badgeFg: "#5C4A06",
    advice: {
      title: "Aceptable para la mayoría",
      text: "Si eres muy sensible a la contaminación, reduce el esfuerzo fuerte y prolongado al aire libre.",
    },
  },
  {
    id: "usg",
    max: 150,
    label: "Dañina para sensibles",
    color: "#EC8B2F",
    badgeBg: "#FBE1C8",
    badgeFg: "#7A3D0A",
    advice: {
      title: "Cuidado si eres sensible",
      text: "Niños, adultos mayores y personas con asma o problemas del corazón deben reducir el ejercicio intenso al aire libre.",
    },
  },
  {
    id: "unhealthy",
    max: 200,
    label: "Dañina",
    color: "#D9443C",
    badgeBg: "#F7DAD7",
    badgeFg: "#8A231E",
    advice: {
      title: "Reduce el tiempo afuera",
      text: "Todos pueden sentir efectos. Evita el ejercicio intenso al aire libre; los grupos sensibles, mejor bajo techo.",
    },
  },
  {
    id: "very_unhealthy",
    max: 300,
    label: "Muy dañina",
    color: "#8E3FA0",
    badgeBg: "#EBDDF0",
    badgeFg: "#5A2268",
    advice: {
      title: "Evita salir si puedes",
      text: "Alerta sanitaria: evita actividades al aire libre y mantén ventanas cerradas.",
    },
  },
  {
    id: "hazardous",
    max: Infinity,
    label: "Peligrosa",
    color: "#6B1F2A",
    badgeBg: "#6B1F2A",
    badgeFg: "#FFFFFF",
    advice: {
      title: "Quédate bajo techo",
      text: "Emergencia sanitaria: permanece en interiores y sigue las indicaciones de las autoridades.",
    },
  },
];

export function aqiLevel(aqi: number): AqiLevel {
  const v = Math.max(0, Math.round(aqi));
  return AQI_LEVELS.find((l) => v <= l.max) ?? AQI_LEVELS[AQI_LEVELS.length - 1];
}

/**
 * Posición (0–1) del marcador sobre la barra de 6 tramos iguales.
 * Cada tramo ocupa 1/6 aunque su rango numérico sea distinto (como en el mockup).
 */
export function aqiScalePosition(aqi: number): number {
  const bounds = [0, 50, 100, 150, 200, 300, 500];
  const v = Math.min(Math.max(aqi, 0), 500);
  for (let i = 0; i < 6; i++) {
    if (v <= bounds[i + 1]) {
      const frac = (v - bounds[i]) / (bounds[i + 1] - bounds[i]);
      return (i + frac) / 6;
    }
  }
  return 1;
}
