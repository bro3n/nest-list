const CACHE_VERSION = "__BUILD_ID__";
const CACHE_NAME = `nest-list-${CACHE_VERSION}`;

const APP_SHELL = ["/", "/manifest.webmanifest", "/icon-192-v2.png", "/icon-512-v2.png"];

self.addEventListener("install", (event) => {
  // Pre-cache the app shell. Do NOT call skipWaiting() here — the client decides.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never cache API calls — auth/session and future data must hit the network.
  if (url.pathname.startsWith("/api/")) return;

  // NetworkFirst for navigation requests (HTML).
  // Never persist /p/:token URLs in Cache Storage so capability tokens aren't stored on shared devices.
  if (request.mode === "navigate") {
    const isPublicLink = url.pathname.startsWith("/p/");
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!isPublicLink) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          (isPublicLink ? caches.match("/") : caches.match(request).then((c) => c || caches.match("/"))),
        ),
    );
    return;
  }

  // StaleWhileRevalidate for other assets.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
