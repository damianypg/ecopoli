"use client";

/**
 * Ubicación del usuario, compartida por todas las pantallas (Inicio, Aire, UV).
 *
 * - Por defecto se usa el centro del campus ESPOCH (Riobamba).
 * - La ubicación del dispositivo solo se pide cuando el usuario toca "Usar mi ubicación"
 *   (antes se explica para qué; DECISIONES-NOCHE §7). Si aceptó una vez, en las
 *   siguientes visitas se vuelve a pedir sola (el navegador ya no pregunta).
 * - Si la niega o falla, se vuelve al campus.
 * - Si llega imprecisa (precisión peor que 3 km: suele ser por IP o por la red), tampoco
 *   se usa: se muestra el campus con un aviso, para no dar datos de un lugar equivocado.
 * - Las coordenadas se redondean a 2 decimales (~1 km) y no se guardan ni se envían
 *   a ningún lado salvo a Open-Meteo.
 */

import { useEffect, useSyncExternalStore } from "react";
import { CAMPUS_CENTER } from "@/config/campus";
import { roundCoord } from "@/lib/openmeteo";

export type LocationStatus = "default" | "locating" | "device" | "imprecise" | "denied" | "unavailable";

/** Precisión máxima aceptada (metros). Peor que esto suele ser ubicación por IP o red. */
export const MAX_ACCURACY_M = 3000;

/** ¿Sirve esta posición del dispositivo? Sin dato de precisión se toma como imprecisa. */
export function isPreciseFix(accuracyM: number | null | undefined): boolean {
  return typeof accuracyM === "number" && Number.isFinite(accuracyM) && accuracyM <= MAX_ACCURACY_M;
}

export interface UserLocation {
  lat: number;
  lon: number;
  status: LocationStatus;
  /** Texto corto para la cabecera ("Riobamba" o "Tu ubicación"). */
  label: string;
  /** Precisión que informó el dispositivo (m), si la descartamos por imprecisa. */
  accuracyM?: number;
}

const PREF_KEY = "ecopoli:geo";
const DEFAULT: UserLocation = {
  lat: roundCoord(CAMPUS_CENTER.lat),
  lon: roundCoord(CAMPUS_CENTER.lon),
  status: "default",
  label: "Riobamba",
};

let state: UserLocation = DEFAULT;
let autoTried = false;
const listeners = new Set<() => void>();

function set(next: UserLocation) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function savePref(value: "granted" | "denied") {
  try {
    window.localStorage.setItem(PREF_KEY, value);
  } catch {
    // sin almacenamiento: no pasa nada
  }
}

export function requestDeviceLocation() {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    set({ ...DEFAULT, status: "unavailable" });
    return;
  }
  set({ ...state, status: "locating" });
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      savePref("granted");
      if (!isPreciseFix(pos.coords.accuracy)) {
        set({ ...DEFAULT, status: "imprecise", accuracyM: pos.coords.accuracy });
        return;
      }
      set({
        lat: roundCoord(pos.coords.latitude),
        lon: roundCoord(pos.coords.longitude),
        status: "device",
        label: "Tu ubicación",
      });
    },
    (err) => {
      const denied = err.code === err.PERMISSION_DENIED;
      if (denied) savePref("denied");
      set({ ...DEFAULT, status: denied ? "denied" : "unavailable" });
    },
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10 * 60 * 1000 },
  );
}

/** Vuelve al centro del campus y deja de pedir la ubicación automáticamente. */
export function resetToCampus() {
  try {
    window.localStorage.removeItem(PREF_KEY);
  } catch {
    // sin almacenamiento
  }
  set({ ...DEFAULT });
}

export function useUserLocation(): UserLocation {
  const loc = useSyncExternalStore(
    subscribe,
    () => state,
    () => DEFAULT,
  );

  useEffect(() => {
    if (autoTried) return;
    autoTried = true;
    let pref: string | null = null;
    try {
      pref = window.localStorage.getItem(PREF_KEY);
    } catch {
      pref = null;
    }
    if (pref === "granted") requestDeviceLocation();
  }, []);

  return loc;
}
