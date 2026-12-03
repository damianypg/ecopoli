/**
 * Alerta principal de Inicio: la peor condición entre aire y UV en tu ubicación.
 *
 * Severidad común (0–4) para comparar dos escalas distintas:
 *   UV  (OMS):  Bajo 0 · Moderado 1 · Alto 2 · Muy alto 3 · Extremo 4
 *   AQI (EPA):  Buena 0 · Moderada 1 · Dañina para sensibles 2 · Dañina 3 · Muy dañina/Peligrosa 4
 * En empate gana el UV: en Riobamba (2 750 m) es el riesgo más frecuente y el que
 * pide una acción concreta (protector, gorra).
 * Si el UV de ahora es bajo pero el pico de más tarde hoy es peor, se avisa del pico.
 */
import { AQI_LEVELS, aqiLevel } from "./aqi";
import { roundUv, UV_LEVELS, uvLevel } from "./uv";

export interface AlertInput {
  aqi: number | null;
  uvNow: number | null;
  /** Pico de UV que todavía falta hoy (hora local "YYYY-MM-DDTHH:mm"), si existe. */
  uvPeakLater?: { value: number; time: string } | null;
}

export interface HomeAlert {
  kind: "uv" | "uv_peak" | "air" | "ok";
  severity: number;
  title: string;
  text: string;
  /** Color de la escala del nivel (para el ícono). */
  color: string;
  href: "/uv" | "/aire";
}

function airSeverity(aqi: number): number {
  const idx = AQI_LEVELS.indexOf(aqiLevel(aqi));
  return Math.min(idx, 4);
}

function uvSeverity(uv: number): number {
  return UV_LEVELS.indexOf(uvLevel(uv));
}

const UV_TEXT = [
  "Puedes salir sin protección especial.",
  "Usa protector FPS 30+ y gafas si vas a estar afuera.",
  "Usa protector FPS 50+ y gorra si vas a salir.",
  "Usa protector FPS 50+ y gorra si vas a salir.",
  "Evita el sol directo; si sales, FPS 50+, gorra y manga larga.",
];

export function pickAlert({ aqi, uvNow, uvPeakLater }: AlertInput): HomeAlert | null {
  if (aqi === null && uvNow === null) return null;

  const candidates: HomeAlert[] = [];

  if (uvNow !== null) {
    const level = uvLevel(uvNow);
    const sev = uvSeverity(uvNow);
    candidates.push({
      kind: "uv",
      severity: sev,
      title: `UV ${level.label.toLowerCase()}: ${roundUv(uvNow)}`,
      text: UV_TEXT[sev],
      color: level.color,
      href: "/uv",
    });
  }

  if (uvPeakLater && (uvNow === null || uvSeverity(uvPeakLater.value) > uvSeverity(uvNow))) {
    const level = uvLevel(uvPeakLater.value);
    const sev = uvSeverity(uvPeakLater.value);
    if (sev >= 2) {
      candidates.push({
        kind: "uv_peak",
        // Un pico futuro pesa un poco menos que lo de ahora a igual nivel.
        severity: sev - 0.25,
        title: `UV ${level.label.toLowerCase()} a las ${Number(uvPeakLater.time.slice(11, 13))}h: ${roundUv(uvPeakLater.value)}`,
        text: `Más tarde sube el sol. ${UV_TEXT[sev]}`,
        color: level.color,
        href: "/uv",
      });
    }
  }

  if (aqi !== null) {
    const level = aqiLevel(aqi);
    candidates.push({
      kind: "air",
      // Empate → gana el UV (se resta un poco al aire).
      severity: airSeverity(aqi) - 0.1,
      title: `Aire ${level.label.toLowerCase()}: AQI ${Math.round(aqi)}`,
      text: level.advice.text,
      color: level.color,
      href: "/aire",
    });
  }

  const worst = candidates.reduce((a, b) => (b.severity > a.severity ? b : a));
  if (worst.severity < 0.5) {
    return {
      kind: "ok",
      severity: 0,
      title: "Aire y sol sin riesgo",
      text: "Buen momento para salir. Revisa el UV antes del mediodía.",
      color: UV_LEVELS[0].color,
      href: worst.href,
    };
  }
  return { ...worst, severity: Math.max(0, Math.round(worst.severity)) };
}

/** Saludo según la hora local del dispositivo. */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Buenos días";
  if (hour >= 12 && hour < 19) return "Buenas tardes";
  return "Buenas noches";
}
