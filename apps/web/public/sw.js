// Bump VERSION on every deploy so stale shells are evicted on activate.
const VERSION = "v2";
const SHELL_CACHE = `urdfi-shell-${VERSION}`;
const RUNTIME_CACHE = `urdfi-runtime-${VERSION}`;
const APP_SHELL = [
  "/",
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/urdfi-192.png",
  "/icons/urdfi-512.png",
  "/icons/maskable-512.png",
  "/icons/urdfi.svg",
  "/icons/maskable.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL_CACHE, RUNTIME_CACHE]);

  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !keep.has(key)).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  // Navigations: network-first. A fresh deploy's HTML references new hashed
  // chunks, so serving a cache-first stale shell causes ChunkLoadError. Fall
  // back to cache / app shell / offline page only when the network fails.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          // Only cache successful navigations; otherwise a transient 500/404 HTML
          // page gets stored and later replayed as the offline copy.
          if (response.ok) {
            const clone = response.clone();
            caches
              .open(RUNTIME_CACHE)
              .then((cache) => cache.put(event.request, clone));
          }

          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(event.request)) ??
            (await caches.match("/")) ??
            (await caches.match("/offline.html")) ??
            new Response("Offline", {
              headers: { "Content-Type": "text/plain" },
              status: 503,
            })
          );
        }),
    );

    return;
  }

  // Hashed build assets are content-addressed/immutable, so cache-first is
  // always correct and fastest.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        return (
          cached ??
          fetch(event.request).then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches
                .open(RUNTIME_CACHE)
                .then((cache) => cache.put(event.request, clone));
            }

            return response;
          })
        );
      }),
    );

    return;
  }

  // Everything else same-origin (non-hashed RSC .txt payloads, manifest, icons,
  // offline.html): network-first so a redeploy's fresh payloads win, falling
  // back to the cached copy when offline.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches
            .open(RUNTIME_CACHE)
            .then((cache) => cache.put(event.request, clone));
        }

        return response;
      })
      .catch(async () => {
        return (
          (await caches.match(event.request)) ??
          new Response("Offline", {
            headers: { "Content-Type": "text/plain" },
            status: 503,
          })
        );
      }),
  );
});
