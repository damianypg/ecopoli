"use client";

import { useSyncExternalStore } from "react";
import DesktopPresentation from "./DesktopPresentation";
import { isDesktopShell, subscribeDisplayMode } from "./display-mode";

/**
 * En el celular (o dentro del iframe) muestra la app; en una ventana ancha de
 * computadora muestra la presentación con la app dentro de un teléfono.
 * El HTML del servidor siempre trae la app; el script de <head> la oculta en
 * escritorio antes de pintar (globals.css) y aquí se cambia por la presentación.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const desktop = useSyncExternalStore(subscribeDisplayMode, isDesktopShell, () => false);
  if (desktop) return <DesktopPresentation />;
  return <>{children}</>;
}
