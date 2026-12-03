"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useUserLocation, type UserLocation } from "@/lib/location";

type Loader<T> = (lat: number, lon: number, force: boolean) => Promise<T>;

export interface RemoteState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
  location: UserLocation;
}

/**
 * Carga datos de Open-Meteo para la ubicación actual del usuario.
 * Mientras se obtiene la ubicación del dispositivo no se pide nada (evita una
 * petición doble). El estado de carga se deriva de la clave, sin setState en el efecto.
 */
export function useOpenMeteo<T>(load: Loader<T>): RemoteState<T> {
  const location = useUserLocation();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null } | null>(null);

  const waiting = location.status === "locating";
  const key = `${location.lat},${location.lon}#${attempt}`;

  useEffect(() => {
    if (waiting) return;
    let cancelled = false;
    load(location.lat, location.lon, attempt > 0)
      .then((data) => {
        if (!cancelled) setResult({ key, data, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "Error desconocido";
        setResult({ key, data: null, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [key, waiting, load, location.lat, location.lon, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const fresh = result?.key === key;

  return {
    // Mientras carga la nueva ubicación se sigue mostrando el dato anterior.
    data: result?.data ?? null,
    error: fresh ? result.error : null,
    loading: waiting || !fresh,
    retry,
    location,
  };
}

function subscribeMinute(callback: () => void) {
  const id = window.setInterval(callback, 30_000);
  return () => window.clearInterval(id);
}

/** Minuto actual (se actualiza cada 30 s). En el servidor devuelve 0. */
export function useNowMinute(): number {
  return useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / 60_000),
    () => 0,
  );
}

export function updatedAgo(fetchedAt: number, nowMinute: number): string {
  if (!nowMinute) return "actualizado recién";
  const mins = Math.max(0, nowMinute - Math.floor(fetchedAt / 60_000));
  if (mins < 1) return "actualizado recién";
  if (mins < 60) return `actualizado hace ${mins} min`;
  const h = Math.floor(mins / 60);
  return `actualizado hace ${h} h`;
}
