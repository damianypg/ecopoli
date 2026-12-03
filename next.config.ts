import type { NextConfig } from "next";

/**
 * Dos modos de compilación:
 * - Normal (servidor, `npm run build && npm run start`): igual que siempre.
 * - GitHub Pages (`GITHUB_PAGES=true npm run build`): exportación estática en `out/`,
 *   servida bajo /ecopoli. Sin rutas de API ni middleware.
 */
const isPages = process.env.GITHUB_PAGES === "true";
const basePath = isPages ? "/ecopoli" : "";

const nextConfig: NextConfig = {
  env: {
    // Disponible en el cliente para armar URLs de archivos de public/ (modelo, JSON, íconos, sw.js).
    NEXT_PUBLIC_BASE_PATH: basePath,
    // La versión estática nunca lleva claves de Supabase, aunque existan en .env.local.
    ...(isPages ? { NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "" } : {}),
  },
  ...(isPages
    ? {
        output: "export" as const,
        // Carpeta aparte (con export, Next deja ahí el sitio final): no pisa el .next del servidor.
        distDir: "out",
        basePath,
        // /ecopoli/aire/ → aire/index.html: GitHub Pages lo sirve sin reglas extra.
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {
        async headers() {
          return [
            {
              // El service worker no debe quedar en caché del navegador para que las actualizaciones lleguen.
              source: "/sw.js",
              headers: [
                { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
                { key: "Service-Worker-Allowed", value: "/" },
              ],
            },
          ];
        },
      }),
};

export default nextConfig;
