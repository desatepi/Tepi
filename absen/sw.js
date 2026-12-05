// Service worker: membuat aplikasi bisa dipasang dan tetap terbuka walau sinyal lemah.
const CACHE = "tepi-absen-v47";
const SHELL = ["./", "index.html", "app.js", "data.js", "sky.js", "so-data.js", "libur.js", "gas.js", "config.js", "../config.js", "../supabase.js", "manifest.webmanifest", "absen-180.png", "absen-192.png", "absen-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // Firebase & font lewat jaringan biasa
  // jaringan dulu supaya versi baru langsung terpakai; cache kalau offline
  e.respondWith(
    fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});
