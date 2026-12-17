// Retire the offline-first worker on existing installations. Other Pages apps
// share this origin, so only remove this app's old cache names.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => /^silvester-v[1-6]$/.test(key)).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  ),
);
