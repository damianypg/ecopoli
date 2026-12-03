"use client";

import { useEffect } from "react";
import { IS_STATIC_DEMO, withBase } from "@/lib/base-path";

/**
 * Registra el service worker solo en producción: en desarrollo la caché
 * esconde cambios y confunde. El SW vive en public/sw.js y arma sus rutas
 * a partir del scope ("/" en el servidor, "/ecopoli/" en GitHub Pages).
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    // En GitHub Pages las páginas terminan en "/" (trailingSlash): el SW lo necesita para precargarlas.
    const url = withBase(IS_STATIC_DEMO ? "/sw.js?slash=1" : "/sw.js");
    navigator.serviceWorker.register(url, { scope: withBase("/") }).catch((error) => {
      console.warn("No se pudo registrar el service worker", error);
    });
  }, []);

  return null;
}
