// Damit Lanepick als App startet, auch mit wackeligem Netz. Immer zuerst das Neueste aus dem Netz, der Speicher springt nur ein.
// Anfragen an /api/ mit deinem Key fasst dieses Skript nicht an.
const CACHE = "lanepick-1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.endsWith("/helper.txt")) return;
  e.respondWith((async () => {
    const store = await caches.open(CACHE);
    try {
      const r = await fetch(e.request);
      if (r.ok && r.status === 200) e.waitUntil(store.put(e.request, r.clone()));
      return r;
    } catch (x) {
      const old = await store.match(e.request, { ignoreSearch: true });
      if (old) return old;
      throw x;
    }
  })());
});
