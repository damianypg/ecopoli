import type { MetadataRoute } from "next";
import { withBase } from "@/lib/base-path";

// Se genera en el build: en GitHub Pages start_url y scope quedan en /ecopoli/.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: withBase("/"),
    name: "EcoPoli · Riobamba",
    short_name: "EcoPoli",
    description: "Calidad del aire, radiación UV, clasificación de residuos y mapa de tachos del campus ESPOCH.",
    lang: "es-EC",
    start_url: withBase("/"),
    scope: withBase("/"),
    display: "standalone",
    orientation: "portrait",
    background_color: "#FAF9F7",
    theme_color: "#1F5E43",
    categories: ["education", "utilities", "weather"],
    icons: [
      { src: withBase("/icons/icon.svg"), sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: withBase("/icons/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: withBase("/icons/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: withBase("/icons/icon-maskable-512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
