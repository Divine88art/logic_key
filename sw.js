const CACHE_NAME = "edt-v25";
const ASSETS = [
  "./",
  "./style.css",
  "./css/overlays.css",
  "./css/events.css",
  "./css/drawer.css",
  "./css/ripple.css",
  "./css/print.css",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./js/utils.js",
  "./js/store.js",
  "./js/events.js",
  "./js/guideline.js",
  "./js/recommendations.js",
  "./js/notifyPrefs.js",
  "./js/holiday.js",
  "./js/pdfExport.js",
  "./js/pwa.js",
  "./js/drawer.js",
  "./js/ripple.js",
  "./js/audio.js",
  "./js/reminders.js",
  "./js/island.js",
  "./js/schedule.js",
  "./js/homework.js",
  "./js/grades.js",
  "./js/life.js",
  "./js/splash.js",
  "./js/legal.js",
  "./js/keynote.js",
  "./js/keynote3d.js",
  "./js/main.js"
];

const OPTIONAL_VENDOR = [
  "./js/vendor/three.esm.min.js",
  "./js/vendor/three.module.min.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(ASSETS);
      for (const url of OPTIONAL_VENDOR) {
        try { await cache.add(url); } catch (e) {}
      }
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(
      caches.match("./").then((cachedIndex) => {
        return cachedIndex || fetch(req).then((res) => {
          if (res && res.ok && !res.redirected) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./", copy));
          }
          return res;
        }).catch(() => caches.match("./"));
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => {
        // Repli silencieux si une ressource secondaire échoue hors-ligne
        return caches.match("./");
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
