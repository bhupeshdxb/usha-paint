const CACHE_NAME = "usha-paints-v18";
const APP_SHELL = [
  "/",
  "/index.html",
  "/news.html",
  "/news.css",
  "/news.js",
  "/data/news.json",
  "/styles.css",
  "/script.js",
  "/manifest.webmanifest",
  "/assets/app-icon.svg",
  "/assets/apple-touch-icon.png",
  "/assets/usha-logo.jpg",
  "/assets/story-gmers.jpg",
  "/assets/product-interior.jpg",
  "/assets/product-exterior.jpg",
  "/assets/product-metal.jpg",
  "/assets/product-enamel.jpg",
  "/assets/colour-shades-1.jpg",
  "/assets/project-institution.jpg",
  "/assets/project-school.jpg",
  "/assets/project-residential.jpg",
  "/assets/project-residential-modern.jpg",
  "/assets/project-residential-interior.jpg",
  "/assets/project-apartment-building.jpg",
  "/assets/project-residential-home.jpg",
  "/assets/paint-application-stages.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("usha-paints-") && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname === "/data/news.json") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match(request)) || Response.error();
      }
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put("/", response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match(request)) || (await caches.match("/"));
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      return cached || Response.error();
    }
  })());
});
