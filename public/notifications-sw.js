// The build supplies offlineShell for public assets only.
async function closeExpiredNotifications() {
   for (const notification of await self.registration.getNotifications()) {
      if (typeof notification.data?.expiresAt === "number" && notification.data.expiresAt <= Date.now()) notification.close();
   }
}
const SHELL_PREFIX = "osiris-shell-";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Two builds can be saved at once. "current" has shown a timetable on this device, "candidate" is newer and has yet to start.
const VERSIONS = "osiris-versions";
async function readVersion(role) {
   const saved = await (await caches.open(VERSIONS)).match(`/${role}`);
   return saved ? saved.text() : null;
}
const saveVersion = async (role, name) => (await caches.open(VERSIONS)).put(`/${role}`, new Response(name));
const clearCandidate = async () => (await caches.open(VERSIONS)).delete("/candidate");
const matchIn = async (name, path) => (name && (await caches.has(name)) ? (await caches.open(name)).match(path) : undefined);

// A request that never gets an answer would block every later check for a new build.
const DOWNLOAD_LIMIT_MS = 30_000;
// A host that no longer has a file, or a Wi-Fi login page, can answer with HTML and a 200.
async function fetchPublicFile(path) {
   const response = await fetch(new Request(path, { credentials: "omit", cache: "no-cache", signal: AbortSignal.timeout(DOWNLOAD_LIMIT_MS) }));
   const isPage = response.headers.get("content-type")?.includes("text/html") === true;
   if (!response.ok || response.redirected || isPage !== (path === "/")) throw new Error(`Unexpected response for ${path}`);
   return response;
}
async function installShell({ cache: name, urls }) {
   const cache = await caches.open(name);
   // Files land one by one, so an install cut off by a short visit continues where it stopped.
   await Promise.all(
      urls
         .filter((path) => path !== "/")
         .map(async (path) => {
            const saved = path.startsWith("/assets/") ? await caches.match(path) : undefined;
            await cache.put(path, saved ?? (await fetchPublicFile(path)));
         })
   );
   const page = await fetchPublicFile("/");
   const assets = (await page.clone().text()).match(/\/assets\/[^"]+/g) ?? [];
   if (assets.length === 0 || !assets.every((path) => urls.includes(path))) throw new Error("The page belongs to another build");
   await cache.put("/", page);
   if (!(await readVersion("current"))) {
      const previous = (await caches.keys()).filter((key) => key.startsWith(SHELL_PREFIX) && key !== name).at(-1);
      if (previous) await saveVersion("current", previous);
   }
   if (!(await matchIn(name, "/"))) throw new Error("The saved files were removed during the download");
   await saveVersion("candidate", name);
}
async function removeOldShells() {
   if (self.registration.installing) return;
   const kept = [await readVersion("current"), await readVersion("candidate")];
   for (const name of await caches.keys()) if (name.startsWith(SHELL_PREFIX) && !kept.includes(name)) await caches.delete(name);
}
self.addEventListener("install", (event) => {
   // This worker takes over once every page is closed. A page requested during a takeover can get lost, and there is no
   // hurry: the running worker opens the new build too, because the saved versions decide which one a page gets.
   event.waitUntil(self.offlineShell ? installShell(self.offlineShell) : self.skipWaiting());
});
self.addEventListener("activate", (event) => event.waitUntil(Promise.all([self.clients.claim(), closeExpiredNotifications(), removeOldShells()])));

// The saved app always opens first: waiting for a bad connection would hold back a timetable that is already here.
async function openShell(event) {
   const candidate = await readVersion("candidate");
   const next = await matchIn(candidate, "/");
   if (next) {
      event.waitUntil(watchStart(candidate, event.resultingClientId));
      return next;
   }
   const shell = (await matchIn(await readVersion("current"), "/")) ?? (await matchIn(self.offlineShell.cache, "/"));
   return shell ?? fetch(event.request).catch(() => new Response("The saved app is unavailable. Reconnect and reload.", { status: 503 }));
}
const startedPages = new Set();
/** A build that does not start within 3 seconds on screen is dropped, and the page goes back to the one that worked. */
async function watchStart(name, clientId) {
   let missed = 0;
   for (let check = 0; check < 60 && missed < 6; check += 1) {
      await wait(500);
      if (startedPages.has(clientId)) return;
      const client = await self.clients.get(clientId);
      if (!client) return;
      // A phone can freeze a hidden page and keep the worker going, so only time on screen counts.
      if (client.visibilityState === "visible") missed += 1;
   }
   if (missed < 6 || !(await matchIn(await readVersion("current"), "/"))) return;
   if ((await readVersion("candidate")) === name) await clearCandidate();
   await (await self.clients.get(clientId))?.navigate("/");
}
/** A page reports the files it runs on. The answer says whether a reload would open a newer build. */
async function handleRunning(client, assets) {
   startedPages.add(client.id);
   const candidate = await readVersion("candidate");
   const isCandidate = (await Promise.all(assets.map((path) => matchIn(candidate, path)))).every(Boolean);
   if (isCandidate) {
      await saveVersion("current", candidate);
      await clearCandidate();
   }
   client.postMessage({ type: "update", isReady: !isCandidate && Boolean(await matchIn(candidate, "/")) });
}
self.addEventListener("message", (event) => {
   if (self.offlineShell && event.source && event.data?.type === "running") event.waitUntil(handleRunning(event.source, event.data.assets));
});
self.addEventListener("fetch", (event) => {
   if (!self.offlineShell || event.request.method !== "GET") return;
   const url = new URL(event.request.url);
   if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
   if (event.request.mode === "navigate") event.respondWith(openShell(event));
   else if (url.pathname.startsWith("/assets/") || self.offlineShell.urls.includes(url.pathname))
      // Asset names carry a hash, so a match from any saved build is right.
      event.respondWith(
         matchIn(self.offlineShell.cache, url.pathname).then(async (saved) => saved ?? (await caches.match(url.pathname)) ?? fetch(event.request))
      );
});
// A push only wakes this worker. The class comes from the server, which reads this device's own cookie.
self.addEventListener("push", (event) => event.waitUntil(showClassAlert(event.notification ?? event.data.json().notification)));
async function showClassAlert(planned) {
   const { start } = planned.data;
   const { title, body, ...data } = (await checkClass(planned.data)) ?? planned;
   const isShown = start > 0 && (await wasAlerted(start));
   for (const notification of await self.registration.getNotifications())
      if (/^class-(push|reminder):/.test(notification.tag) && notification.tag !== `class-push:${start}`) notification.close();
   await closeExpiredNotifications();
   await self.registration.showNotification(title, { body, tag: `class-push:${start}`, icon: "/icon-192.png", silent: isShown, data });
}
/** Answers null when the class couldn't be checked, and the planned text says so. */
async function checkClass({ start, leadMinutes }) {
   try {
      const response = await fetch("/api/alerts", {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({ subscription: await self.registration.pushManager.getSubscription(), start, leadMinutes }),
         signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 401) return { title: "OSIRIS needs a new token", body: "No more class alerts until you paste one." };
      return response.ok ? (await response.json()).alert : null;
   } catch {
      return null;
   }
}
/** An open page alerts as well when a push takes too long. Both note the class they did, see src/lib/classPush.ts. */
async function wasAlerted(start) {
   try {
      const alerts = await caches.open("osiris-alerts");
      const notes = await Promise.all(["/pushed", "/page"].map(async (path) => (await alerts.match(path))?.text()));
      await alerts.put("/pushed", new Response(String(start)));
      return notes.includes(String(start));
   } catch {
      return false;
   }
}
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
