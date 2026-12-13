/**
 * Medicinae QB — Service Worker (Application Shell Only)
 *
 * IMPORTANT ARCHITECTURE RULE:
 * The Service Worker caches ONLY the application shell (HTML, CSS, JS, icons).
 * Question-bank JSON files under /data/ are deliberately EXCLUDED from automatic
 * caching so that installing the PWA does NOT count as downloading the question bank.
 * Students explicitly download chapters/subjects into IndexedDB (Stage 3).
 */

const SHELL_CACHE = "medicinae-qb-shell-v5";

const APP_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/style.css",
  "./css/reader.css",
  "./js/app.js",
  "./js/auth.js",
  "./js/bookmarks.js",
  "./js/crypto-guard.js",
  "./js/database.js",
  "./js/offline.js",
  "./js/reader.js",
  "./js/search.js",
  "./js/supabase-client.js",
  "./assets/logo.svg",
  "./assets/logo.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never auto-cache question-bank JSON payloads in the SW shell cache.
  if (url.pathname.includes("/data/") && url.pathname.endsWith(".json")) {
    event.respondWith(fetch(request));
    return;
  }

  // Navigation requests: network first with cached index.html fallback for offline launches.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Static app shell assets: cache-first, falling back to network and updating shell cache.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (!response || response.status !== 200 || response.type !== "basic") {
          return response;
        }
        const clone = response.clone();
        caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
        return response;
      });
    })
  );
});
