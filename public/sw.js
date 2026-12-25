// Makes the app installable and gives a clear page when there is no connection. Never stores chats, projects or any account data.
const C = "nexus-1", KEEP = ["/offline.html", "/icon-192.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(KEEP)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  else if (new URL(e.request.url).origin === location.origin && KEEP.includes(new URL(e.request.url).pathname)) e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
