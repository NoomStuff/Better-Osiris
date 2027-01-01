import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { chromium, devices, type BrowserContext, type Page } from "@playwright/test";
import { createRosterBatch, expect, mockAppApis, openSettings, routeWeeks, test, tokenSettings } from "../support/app";

const PUBLIC_KEY = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const TOGGLE = "Notify me before class starts";

/** Stands in for notifications and the browser's push service, which a headless browser refuses. Both outlive a reload. */
async function mockPush(target: Page) {
   await target.addInitScript((publicKey) => {
      const key = Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));
      const subscription = {
         options: { applicationServerKey: key.buffer },
         toJSON: () => ({ endpoint: "https://web.push.apple.com/device", keys: { p256dh: "key", auth: "auth" } }),
         unsubscribe: () => {
            localStorage.removeItem("test-subscribed");
            return Promise.resolve(true);
         },
      };
      Object.defineProperty(Notification, "permission", { get: () => "granted" });
      Object.assign(ServiceWorkerRegistration.prototype, {
         getNotifications: () => Promise.resolve([]),
         showNotification: (_title: string, { body }: NotificationOptions) => {
            const shown = JSON.parse(localStorage.getItem("test-shown") ?? "[]") as string[];
            localStorage.setItem("test-shown", JSON.stringify([...shown, body]));
            return Promise.resolve();
         },
      });
      Object.assign(PushManager.prototype, {
         getSubscription: () => Promise.resolve(localStorage.getItem("test-subscribed") ? subscription : null),
         subscribe: () => {
            localStorage.setItem("test-subscribed", "true");
            return Promise.resolve(subscription);
         },
      });
   }, PUBLIC_KEY);
}

async function routeAlerts(page: Page, publicKey: string | null = PUBLIC_KEY) {
   const requests: string[] = [];
   await page.route("**/api/alerts", async (route) => {
      const method = route.request().method();
      const { leadMinutes } = (route.request().postDataJSON() ?? {}) as { leadMinutes?: number };
      requests.push(leadMinutes ? `${method} ${leadMinutes}` : method);
      await route.fulfill({ json: method === "GET" ? { publicKey } : { alert: null, isPlanned: true } });
   });
   return requests;
}

test("class start alerts are planned, follow the settings and the token, and stop with both", async ({ page }) => {
   await mockPush(page);
   const requests = await routeAlerts(page);
   let account = "test-context";
   await page.route("**/api/settings/osiris-token", (route) => {
      const method = route.request().method();
      if (method === "PUT") account = "second-context";
      const settings = tokenSettings(method !== "DELETE", account);
      return route.fulfill({ json: method === "PUT" ? { ...settings, verifiedBatch: { ...createRosterBatch(0, 5), contextId: account } } : settings });
   });
   await routeWeeks(page, (offset, limit) => ({ ...createRosterBatch(offset, limit), contextId: account }));
   await page.goto("/");
   await openSettings(page, "Alerts");
   const settings = page.getByRole("dialog", { name: "Settings" });
   const toggle = settings.getByRole("switch", { name: TOGGLE });
   await expect(page.getByText("Only works while the app is open.")).toBeVisible();
   expect(requests).toEqual([]);

   await toggle.click();
   await expect(page.getByText("Class changes only arrive while the app is open.")).toBeVisible();
   expect(requests).toEqual(["GET", "POST 5"]);
   await page.getByRole("button", { name: "Increase Minutes before class" }).click();
   await expect.poll(() => requests.at(-1)).toBe("POST 6");

   await page.getByRole("tab", { name: "Access" }).click();
   await settings.getByLabel("Bearer token").fill("Bearer replacement-token");
   const before = requests.length;
   await settings.getByRole("button", { name: "Save" }).click();
   await expect.poll(() => requests.slice(before)).toContain("POST 6");

   await page.getByRole("tab", { name: "Alerts" }).click();
   await toggle.click();
   await expect.poll(() => requests.at(-1)).toBe("DELETE");
   expect(await page.evaluate(() => localStorage.getItem("test-subscribed"))).toBeNull();
   await expect(page.getByText("Only works while the app is open.")).toBeVisible();

   await toggle.click();
   await expect.poll(() => requests.at(-1)).toBe("POST 6");
   await page.getByRole("tab", { name: "Access" }).click();
   await page.getByRole("region", { name: "OSIRIS access" }).getByRole("button", { name: "Remove" }).click();
   await page.getByRole("button", { name: "Remove token", exact: true }).click();
   await expect.poll(() => requests.at(-1)).toBe("DELETE");
   expect(await page.evaluate(() => localStorage.getItem("test-subscribed"))).toBeNull();
});

const getShown = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("test-shown") ?? "[]") as string[]);

test("without a scheduler on the server the open app alerts as before", async ({ page }) => {
   await mockPush(page);
   const requests = await routeAlerts(page, null);
   await page.addInitScript(() => {
      localStorage.setItem("test-clock", "2026-06-16T10:55:00+02:00");
      localStorage.setItem("roster-class-reminders", "true");
   });
   await page.goto("/");
   await expect.poll(() => getShown(page)).toEqual(["SOURCE_TITLE_0_2 starts in 5 minutes in room SOURCE_ROOM"]);
   await openSettings(page, "Alerts");
   await expect(page.getByRole("switch", { name: TOGGLE })).toBeChecked();
   await expect(page.getByText("Only works while the app is open.")).toBeVisible();
   await expect(page.locator(".notyf__toast")).toHaveCount(0);
   expect(new Set(requests)).toEqual(new Set(["GET"]));
   expect(await page.evaluate(() => localStorage.getItem("test-subscribed"))).toBeNull();
});

test("an open app stays quiet about a class that was pushed, and steps in when the push is late", async ({ page }) => {
   await mockPush(page);
   await routeAlerts(page);
   await page.addInitScript(() => {
      localStorage.setItem("roster-class-reminders", "true");
      localStorage.setItem("test-clock", localStorage.getItem("test-clock") ?? "2026-06-16T08:00:00+02:00");
   });
   await page.goto("/");
   await expect.poll(() => page.evaluate(() => localStorage.getItem("roster-class-push"))).toBe("true");
   const check = async (time: string) => {
      await page.evaluate((iso) => {
         (Date as DateConstructor & { setTestTime: (iso: string) => void }).setTestTime(iso);
         document.dispatchEvent(new Event("visibilitychange"));
      }, time);
      await page.waitForTimeout(500);
      return getShown(page);
   };
   expect(await check("2026-06-16T10:55:30+02:00")).toEqual([]);
   expect(await check("2026-06-16T10:56:00+02:00")).toEqual(["SOURCE_TITLE_0_2 starts in 4 minutes in room SOURCE_ROOM"]);

   // The worker leaves this note when it shows a push.
   await page.evaluate(async () => {
      localStorage.removeItem("roster-notification-deliveries-v1");
      localStorage.removeItem("test-shown");
      await (await caches.open("osiris-alerts")).put("/pushed", new Response(String(Date.parse("2026-06-16T11:00:00+02:00"))));
   });
   expect(await check("2026-06-16T10:57:00+02:00")).toEqual([]);
});

test("an iPhone hears about the home screen when it turns an alert on in Safari", async ({ browser, baseURL }) => {
   const { defaultBrowserType: _, ...iphone } = devices["iPhone 14 Pro"];
   const context = await browser.newContext({ ...iphone, baseURL: baseURL ?? "" });
   const page = await context.newPage();
   await page.addInitScript(() => delete (window as { Notification?: unknown }).Notification);
   await mockAppApis(page);
   await page.goto("/");
   await openSettings(page, "Alerts");
   await page.getByRole("switch", { name: TOGGLE }).click();
   await expect(page.getByText("Add this app to your Home Screen and turn it on there.")).toBeVisible();
   await expect(page.getByRole("switch", { name: TOGGLE })).not.toBeChecked();
   await context.close();
});

/** Serves only the worker and the alert it asks for, and delivers pushes the way the browser's push service does. */
async function startWorker(context: BrowserContext) {
   const state = { status: 200, alert: null as object | null, requests: [] as { start: number; leadMinutes: number }[] };
   const server = createServer((request, response) => {
      if (request.url === "/notifications-sw.js") {
         response.writeHead(200, { "Content-Type": "text/javascript" }).end(readFileSync("public/notifications-sw.js"));
         return;
      }
      if (request.url !== "/api/alerts") {
         response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>App</title>");
         return;
      }
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
         state.requests.push(JSON.parse(body) as (typeof state.requests)[number]);
         response.writeHead(state.status, { "Content-Type": "application/json" }).end(JSON.stringify({ alert: state.alert, isPlanned: true }));
      });
   });
   await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
   const address = server.address();
   if (!address || typeof address === "string") throw new Error("The server has no port.");
   const origin = `http://127.0.0.1:${address.port}`;
   await context.grantPermissions(["notifications"], { origin });
   const page = await context.newPage();
   await page.goto(origin);
   const session = await context.newCDPSession(page);
   const registrationId = new Promise<string>((resolve) =>
      session.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId))
   );
   await session.send("ServiceWorker.enable");
   await page.evaluate(async () => {
      await navigator.serviceWorker.register("/notifications-sw.js");
      await navigator.serviceWorker.ready;
   });
   const push = async (start: number) => {
      const notification = { title: "Class at 13:00", body: "Couldn't check the room.", data: { start, leadMinutes: 5 } };
      const data = JSON.stringify({ web_push: 8030, mutable: true, notification });
      await session.send("ServiceWorker.deliverPushMessage", { origin, registrationId: await registrationId, data });
   };
   const close = () =>
      new Promise<void>((resolve) => {
         server.close(() => resolve());
         server.closeAllConnections();
      });
   return { state, page, push, close };
}

test("the worker shows a moved, a cancelled and an unreachable class, and a dead token", async ({ browserName }) => {
   test.skip(browserName !== "chromium", "Only Chromium can deliver a push from a test.");
   // The headless shell that runs the other tests blocks notifications.
   const browser = await chromium.launch({ channel: "chromium" });
   const { state, page, push, close } = await startWorker(await browser.newContext());
   const start = Date.now() + 5 * 60_000;
   const expiresAt = start + 3_600_000;
   const shown = () =>
      page.evaluate(async () => {
         const registration = await navigator.serviceWorker.getRegistration();
         return ((await registration?.getNotifications()) ?? []).map(({ title, body, silent }) => ({ title, body, silent }));
      });
   try {
      state.alert = { title: "C1.05, 13:00", body: "Database", expiresAt, classId: "db" };
      await push(start);
      await expect.poll(shown).toEqual([{ title: "C1.05, 13:00", body: "Database", silent: false }]);
      expect(state.requests).toEqual([{ subscription: null, start, leadMinutes: 5 }]);

      // The same wake-up once more updates the alert without a sound.
      state.alert = { title: "B2.01, 13:00", body: "Database", expiresAt };
      await push(start);
      await expect.poll(shown).toEqual([{ title: "B2.01, 13:00", body: "Database", silent: true }]);

      // The open page was first this time.
      await page.evaluate(async (later) => (await caches.open("osiris-alerts")).put("/page", new Response(String(later))), start + 60_000);
      await push(start + 60_000);
      await expect.poll(async () => state.requests.length === 3 && (await shown())[0]?.silent).toBe(true);

      state.alert = { title: "15:00 is cancelled", body: "Maths. No more classes planned", expiresAt };
      await push(start + 1);
      await expect.poll(shown).toEqual([{ title: "15:00 is cancelled", body: "Maths. No more classes planned", silent: false }]);

      state.status = 502;
      await push(start + 2);
      await expect.poll(shown).toEqual([{ title: "Class at 13:00", body: "Couldn't check the room.", silent: false }]);

      state.status = 401;
      await push(start + 3);
      await expect.poll(async () => (await shown())[0]?.title).toBe("OSIRIS needs a new token");
   } finally {
      await browser.close();
      await close();
   }
});
