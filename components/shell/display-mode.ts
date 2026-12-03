/**
 * ¿Cómo se está mostrando la app?
 * - "desktop": ventana ancha (> 768 px), fuera de un iframe y sin instalar → presentación con el teléfono.
 * - "embedded": dentro del iframe del teléfono de la presentación.
 * - "app": celular, tablet angosta o app instalada → la app normal.
 *
 * DISPLAY_MODE_SCRIPT corre en <head> antes de pintar y deja la clase en <html>,
 * para que en escritorio no parpadee la app antes de la presentación.
 */
export const DESKTOP_QUERY = "(min-width: 769px)";

export const DISPLAY_MODE_SCRIPT = `(function(){var d=document.documentElement;try{
var top=window.self===window.top;
if(!top){d.classList.add("ecopoli-embedded");return;}
var installed=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;
if(!installed&&window.matchMedia("${DESKTOP_QUERY}").matches)d.classList.add("ecopoli-desktop");
}catch(e){d.classList.add("ecopoli-embedded");}})();`;

export function isDesktopShell(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("ecopoli-desktop");
}

export function isEmbedded(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("ecopoli-embedded");
}

/** Vuelve a evaluar el modo cuando cambia el ancho de la ventana. */
export function subscribeDisplayMode(callback: () => void): () => void {
  if (typeof window === "undefined" || isEmbedded()) return () => {};
  const media = window.matchMedia(DESKTOP_QUERY);
  const standalone = window.matchMedia("(display-mode: standalone)");
  const update = () => {
    const desktop = media.matches && !standalone.matches;
    document.documentElement.classList.toggle("ecopoli-desktop", desktop);
    callback();
  };
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
