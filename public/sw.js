// Makes the app installable and gives a clear page when there is no connection. Never stores chats, projects or any account data.
const C = "vantix-1", KEEP = ["/offline.html", "/icon-192.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(KEEP)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  else if (new URL(e.request.url).origin === location.origin && KEEP.includes(new URL(e.request.url).pathname)) e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
// "Work is done" notices. Quiet only when the app is already open in front of the user (iPhone always shows them, or it cancels the permission).
self.addEventListener("push", (e) => e.waitUntil((async () => {
  let d = {}; try { d = e.data.json(); } catch { /* shown with the defaults */ }
  const open = (await self.clients.matchAll({ type: "window" })).some((c) => c.visibilityState === "visible"), apple = /iP(hone|ad)|Version\/.+Safari/.test(self.navigator.userAgent);
  if (open && !apple && d.tag !== "test") return;
  await self.registration.showNotification(d.title || "VANTIX AI", { body: d.body || "", icon: "/icon-192.png", badge: "/badge-96.png", tag: d.tag, renotify: !!d.tag, lang: d.lang, dir: "auto", vibrate: [60, 40, 60], data: { url: d.url || "/" } });
})()));
self.addEventListener("notificationclick", (e) => { e.notification.close(); const url = new URL(e.notification.data?.url || "/", location.origin).href; e.waitUntil((async () => {
  const l = await self.clients.matchAll({ type: "window" }), hit = l.find((c) => c.url === url) || l[0]; if (hit) { try { await hit.focus(); if (hit.url !== url) await hit.navigate(url); return; } catch { /* open a new one */ } }
  await self.clients.openWindow(url); })()); });
