// Bump VERSION on every deploy so stale shells are evicted on activate.
const VERSION = "v3";
const SHELL_CACHE = `urdfi-shell-${VERSION}`;
const RUNTIME_CACHE = `urdfi-runtime-${VERSION}`;
// Under output: "export" every route is prerendered to its own document with
// its own embedded RSC payload, so an offline navigation must be answered with
// the document for that route. Precache all of them: a first-ever offline visit
// to /reports/ has nothing route-specific to fall back to otherwise.
const APP_SHELL = [
  "/",
  "/budgets/",
  "/categories/",
  "/cover/",
  "/people/",
  "/recurring/",
  "/reports/",
  "/settings/",
  "/sources/",
  "/tools/ocr/",
  "/transactions/",
  "/transactions/scan/",
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/urdfi-192.png",
  "/icons/urdfi-512.png",
  "/icons/maskable-512.png",
  "/icons/urdfi.svg",
  "/icons/maskable.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAppShell());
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
  // back to the cached document for this route only when the network fails.
  if (event.request.mode === "navigate") {
    event.respondWith(handleNavigation(event, url));

    return;
  }

  // Hashed build assets are content-addressed/immutable, so cache-first is
  // always correct and fastest.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleImmutableAsset(event));

    return;
  }

  // Everything else same-origin (non-hashed RSC .txt payloads, manifest, icons,
  // offline.html): network-first so a redeploy's fresh payloads win, falling
  // back to the cached copy when offline.
  event.respondWith(handleNetworkFirst(event));
});

async function precacheAppShell() {
  const cache = await caches.open(SHELL_CACHE);

  // Per-entry rather than addAll: addAll is all-or-nothing, so one timed-out
  // icon on a flaky first load would reject install and leave the app with no
  // offline support at all, not even /offline.html. Whatever is missed here is
  // filled in by the runtime caching below the first time it is requested.
  await Promise.all(
    APP_SHELL.map((path) =>
      // cache: "reload" bypasses the HTTP cache so a fresh deploy never
      // precaches the previous deploy's still-cached documents.
      cache.add(new Request(path, { cache: "reload" })).catch(() => undefined),
    ),
  );

  await self.skipWaiting();
}

async function handleNavigation(event, url) {
  let response;

  try {
    response = await fetch(event.request);
  } catch {
    return offlineDocument(url);
  }

  // Only cache successful navigations; otherwise a transient 500/404 HTML page
  // gets stored and later replayed as the offline copy. Navigation requests are
  // redirect: "manual", so an opaqueredirect is ok === false here and is handed
  // back to the browser uncached.
  if (response.ok) {
    putInRuntimeCache(event, documentKey(url), response.clone());
  }

  return response;
}

async function handleImmutableAsset(event) {
  const cached = await matchCached(event.request);

  if (cached) {
    return cached;
  }

  const response = await fetch(event.request);

  if (response.ok) {
    putInRuntimeCache(event, event.request, response.clone());
  }

  return response;
}

async function handleNetworkFirst(event) {
  let response;

  try {
    response = await fetch(event.request);
  } catch {
    return (
      (await matchCached(event.request)) ??
      new Response("Offline", {
        headers: { "Content-Type": "text/plain" },
        status: 503,
      })
    );
  }

  if (response.ok) {
    putInRuntimeCache(event, event.request, response.clone());
  }

  return response;
}

// caches.match() without a cacheName searches caches in creation order, and
// SHELL_CACHE is opened during install, so its precached copy would permanently
// shadow the fresher runtime copy of the same URL. Read runtime first.
async function matchCached(request) {
  const runtime = await caches.open(RUNTIME_CACHE);
  const fresh = await runtime.match(request);

  if (fresh) {
    return fresh;
  }

  const shell = await caches.open(SHELL_CACHE);

  return shell.match(request);
}

function putInRuntimeCache(event, key, response) {
  // waitUntil keeps the worker alive past respondWith, which is otherwise free
  // to terminate it before the put lands. The catch covers QuotaExceededError —
  // base64 receipt photos share this origin's storage budget — because a failed
  // cache write must never reject the response the page is waiting on.
  event.waitUntil(
    caches
      .open(RUNTIME_CACHE)
      .then((cache) => cache.put(key, response))
      .catch(() => undefined),
  );
}

// One prerendered document per route, and the query string never changes which
// one is served, so navigation entries are keyed by path alone.
function documentKey(url) {
  return `${url.origin}${url.pathname}`;
}

async function offlineDocument(url) {
  const key = documentKey(url);
  // trailingSlash: true puts every route document at a path ending in "/".
  // Online a bare "/reports" 301s there; offline there is no redirect to
  // follow, so try the slashed form as well.
  const candidates = key.endsWith("/") ? [key] : [key, `${key}/`];

  for (const candidate of candidates) {
    const cached = await matchCached(candidate);

    if (cached) {
      return cached;
    }
  }

  // Never fall back to the home document. Each route embeds its own RSC
  // payload, so serving "/" for /reports/ hydrates the Home dashboard under the
  // Reports URL — a wrong screen with no error, worse than saying we're offline.
  return (
    (await matchCached("/offline.html")) ??
    new Response("Offline", {
      headers: { "Content-Type": "text/plain" },
      status: 503,
    })
  );
}
