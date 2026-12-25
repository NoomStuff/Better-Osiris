// Notification scheduling belongs to the page. The build supplies offlineShell for public assets only.
async function closeExpiredNotifications() {
   for (const notification of await self.registration.getNotifications()) {
      if (typeof notification.data?.expiresAt === "number" && notification.data.expiresAt <= Date.now()) notification.close();
   }
}
self.addEventListener("install", (event) => {
   if (!self.offlineShell) {
      event.waitUntil(self.skipWaiting());
      return;
   }
   // Do not replace a running version until its tabs close. Its HTML and hashed files stay together.
   event.waitUntil(
      caches
         .open(self.offlineShell.cache)
         .then((cache) => cache.addAll(self.offlineShell.urls.map((url) => new Request(url, { credentials: "omit", cache: "reload" }))))
   );
});
self.addEventListener("activate", (event) =>
   event.waitUntil(
      Promise.all([
         self.clients.claim(),
         closeExpiredNotifications(),
         self.offlineShell
            ? caches
                 .keys()
                 .then((keys) =>
                    Promise.all(keys.filter((key) => key.startsWith("osiris-shell-") && key !== self.offlineShell.cache).map((key) => caches.delete(key)))
                 )
            : Promise.resolve(),
      ])
   )
);
// The saved app always opens first: waiting for a bad connection would hold back a timetable that is already here.
// The browser looks for a new version on every launch, and the next launch opens it.
async function openShell(request) {
   const next = self.registration.waiting;
   const isLastPage = (await self.clients.matchAll({ type: "window" })).length <= 1;
   const names = (await caches.keys()).filter((name) => name.startsWith("osiris-shell-"));
   if (next && isLastPage) {
      for (const name of names.filter((name) => name !== self.offlineShell.cache).reverse()) {
         const shell = await (await caches.open(name)).match("/");
         if (!shell) continue;
         next.postMessage("activate");
         return shell;
      }
   }
   const shell = await (await caches.open(self.offlineShell.cache)).match("/");
   return shell ?? fetch(request).catch(() => new Response("The saved app is unavailable. Reconnect and reload.", { status: 503 }));
}
self.addEventListener("message", (event) => {
   if (event.data === "activate") event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
   if (!self.offlineShell || event.request.method !== "GET") return;
   const url = new URL(event.request.url);
   if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
   if (event.request.mode === "navigate") event.respondWith(openShell(event.request));
   else if (url.pathname.startsWith("/assets/") || self.offlineShell.urls.includes(url.pathname))
      // Asset names carry a hash, so a match from the version about to start is just as right.
      event.respondWith(
         caches
            .open(self.offlineShell.cache)
            .then(async (cache) => (await cache.match(url.pathname)) ?? (await caches.match(url.pathname)) ?? fetch(event.request))
      );
});
self.addEventListener("notificationclick", (event) => {
   event.notification.close();
   const classId = event.notification.data?.classId;
   event.waitUntil(
      closeExpiredNotifications()
         .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
         .then(async (clients) => {
            const apps = clients.filter((client) => new URL(client.url).origin === self.location.origin);
            const app = apps.find((client) => client.visibilityState === "visible") ?? apps[0];
            if (app) {
               try {
                  if (classId) app.postMessage({ type: "open-class", classId });
                  return await app.focus();
               } catch {
                  /* Open a window if the old tab closed. */
               }
            }
            return self.clients.openWindow(classId ? `/?class=${encodeURIComponent(classId)}` : "/");
         })
   );
});
