/*
 * Service worker de EcoPoli (simple, sin dependencias).
 * Funciona igual en el servidor (scope "/") y en GitHub Pages (scope "/ecopoli/"):
 * todas las rutas se arman a partir del scope con que se registró.
 * - Precarga el "shell": páginas principales, manifest e íconos.
 * - Navegación: red primero, y si no hay conexión, la copia en caché (o la de Inicio).
 * - Recursos estáticos de Next (_next/static) e íconos: caché primero.
 * - Modelo del clasificador (models/) y resultado de tachos (data/): red primero, caché si no hay conexión.
 * - APIs externas (Open-Meteo, tiles del mapa) no se tocan: siempre van a la red.
 * Cambia VERSION para invalidar la caché al publicar cambios grandes.
 */
const VERSION = "ecopoli-v5";
const SCOPE = new URL(self.registration.scope).pathname; // "/" o "/ecopoli/"
// En GitHub Pages las páginas terminan en "/" (aire/ → aire/index.html); se avisa con ?slash=1 al registrar.
const SLASH = new URL(self.location.href).searchParams.get("slash") === "1" ? "/" : "";

const page = (p) => (p ? `${SCOPE}${p}${SLASH}` : SCOPE);
const SHELL = [
  page(""),
  page("aire"),
  page("uv"),
  page("clasificar"),
  page("mapa"),
  page("reportar"),
  page("acerca"),
  `${SCOPE}data/tachos-resultado.json`,
  `${SCOPE}manifest.webmanifest`,
  `${SCOPE}icons/ecopoli-icono.svg`,
  `${SCOPE}icons/icon-192.png`,
  `${SCOPE}icons/icon-512.png`,
];

const under = (pathname, dir) => pathname.startsWith(`${SCOPE}${dir}`);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // allSettled: si una ruta falla, el resto del shell igual queda en caché.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function networkFirst(request, fallback) {
  return fetch(request)
    .then((response) => {
      const copy = response.clone();
      if (response.ok && !response.redirected) caches.open(VERSION).then((cache) => cache.put(request, copy));
      return response;
    })
    .catch(async () => (await caches.match(request, { ignoreSearch: true })) || (fallback && (await caches.match(fallback))) || Response.error());
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  if (under(url.pathname, "api/") || under(url.pathname, "admin")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SCOPE));
    return;
  }

  // Modelo del clasificador: red primero (si se reentrena, los archivos se llaman igual)
  // y la copia en caché si no hay conexión, para clasificar offline.
  if (under(url.pathname, "models/") || under(url.pathname, "data/")) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (under(url.pathname, "_next/static/") || under(url.pathname, "icons/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            const copy = response.clone();
            if (response.ok) caches.open(VERSION).then((cache) => cache.put(request, copy));
            return response;
          }),
      ),
    );
  }
});
