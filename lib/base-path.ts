/**
 * Prefijo de la app. Vacío en el servidor normal y "/ecopoli" en GitHub Pages
 * (lo fija next.config.ts). `<Link>` de Next lo agrega solo; esto es para URLs
 * escritas a mano: fetch de archivos de public/, <img>, service worker, manifest.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** "/models/x.json" → "/ecopoli/models/x.json" en GitHub Pages. */
export function withBase(path: string): string {
  return `${BASE_PATH}${path}`;
}

/** Modo GitHub Pages: sitio estático de demostración. */
export const IS_STATIC_DEMO = BASE_PATH !== "";
