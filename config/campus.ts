/**
 * Zona de estudio: campus de la ESPOCH, Riobamba.
 *
 * Verificado el 2026-12-02 con Nominatim (OpenStreetMap): el campus es el polígono
 * OSM way 268181656 "Escuela Superior Politécnica de Chimborazo" (≈120 ha), con
 * centro en lat −1.6544579, lon −78.6798893. El valor inicial de CLAUDE.md
 * (−1.654, −78.677) estaba ≈320 m al este; se corrigió.
 *
 * El polígono está simplificado (29 vértices, área ≈ 120 ha, igual que el original)
 * con scripts/simplify-campus.py. Es aproximado: sirve para generar datos simulados
 * y encuadrar el mapa, no como límite legal.
 *
 * Datos © colaboradores de OpenStreetMap (ODbL).
 * Espejo para Python: ml/config/campus.json (un test verifica que coincidan).
 */

export type LonLat = [lon: number, lat: number];

export const CAMPUS_NAME = "Campus ESPOCH";

export const CAMPUS_CENTER = { lat: -1.6544579, lon: -78.6798893 } as const;

/** Anillo cerrado en orden [lon, lat] (convención GeoJSON). */
export const CAMPUS_POLYGON: LonLat[] = [
  [-78.688158, -1.648095],
  [-78.686587, -1.649689],
  [-78.687694, -1.651107],
  [-78.686707, -1.65187],
  [-78.686058, -1.65133],
  [-78.684029, -1.653097],
  [-78.685093, -1.653892],
  [-78.683959, -1.65458],
  [-78.682103, -1.654976],
  [-78.679747, -1.656682],
  [-78.68035, -1.6586],
  [-78.680322, -1.659379],
  [-78.681311, -1.660057],
  [-78.675956, -1.661584],
  [-78.675829, -1.661054],
  [-78.675186, -1.661235],
  [-78.675323, -1.659745],
  [-78.675077, -1.659585],
  [-78.674519, -1.66017],
  [-78.673978, -1.659654],
  [-78.674752, -1.658976],
  [-78.672258, -1.656171],
  [-78.673552, -1.653916],
  [-78.674459, -1.653152],
  [-78.675472, -1.654623],
  [-78.676872, -1.652457],
  [-78.67669, -1.652198],
  [-78.684475, -1.647227],
  [-78.688158, -1.648095],
];

/** Límites [[sur, oeste], [norte, este]] para encuadrar el mapa (formato Leaflet). */
export const CAMPUS_BOUNDS: [[number, number], [number, number]] = [
  [-1.6615837, -78.6881582],
  [-1.6472272, -78.6722581],
];

/**
 * Zonas aproximadas del campus usadas en los datos SIMULADOS (división geométrica
 * simple, no corresponde a facultades ni edificios reales).
 */
export const CAMPUS_ZONES = ["Noroeste", "Centro", "Sureste", "Sur"] as const;
export type CampusZone = (typeof CAMPUS_ZONES)[number];

/** Punto en polígono (ray casting). Suficiente para un área de ~1 km². */
export function isInsideCampus(lat: number, lon: number, polygon: LonLat[] = CAMPUS_POLYGON): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const crosses = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}
