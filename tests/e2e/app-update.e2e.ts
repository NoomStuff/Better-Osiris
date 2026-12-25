import type { ServerResponse } from "node:http";
import { devices, expect, test as base, type Page } from "@playwright/test";
import { installFixedClock } from "../support/app";
import { createBuilds, startDeployment, type BuildName, type Builds, type Deployment } from "../support/deployment";

interface Phone {
   site: Deployment;
   open: () => Promise<Page>;
}

const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices["iPhone 14 Pro"];

const test = base.extend<{ phone: Phone }, { builds: Builds }>({
   builds: [
      // eslint-disable-next-line no-empty-pattern
      async ({}, provide) => {
         const { builds, remove } = await createBuilds();
         await provide(builds);
         remove();
      },
      { scope: "worker", timeout: 60_000 },
   ],
   /** A phone that has used build A before and closed it. */
   phone: async ({ browser, builds }, provide) => {
      const site = await startDeployment(builds, "A");
      const context = await browser.newContext({ viewport, isMobile, hasTouch, deviceScaleFactor, serviceWorkers: "allow" });
      const open = async () => {
         const page = await context.newPage();
         // Chromium loses a page requested in the same millisecond as a worker takeover, faster than anyone reopens an app.
         await page.waitForTimeout(300);
         await installFixedClock(page);
         await page.goto(site.origin);
         return page;
      };
      const page = await open();
      await expect(page.locator(".agenda-class").first()).toBeVisible();
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await page.close();
      await provide({ site, open });
      await context.close();
      await site.close();
   },
});

const expectBuild = (page: Page, name: BuildName) => expect(page.locator("html")).toHaveAttribute("data-build", name, { timeout: 15_000 });
const countReloads = (page: Page) => {
   const reloads = { count: 0 };
   page.on("framenavigated", () => (reloads.count += 1));
   return reloads;
};
/** Headless pages always count as visible, so say otherwise and send the event a phone sends. */
const setVisibility = (page: Page, state: "visible" | "hidden") =>
   page
      .evaluate((value) => {
         Object.defineProperty(document, "visibilityState", { configurable: true, value });
         document.dispatchEvent(new Event("visibilitychange"));
      }, state)
      // Going to the background may replace the page before this call returns.
      .catch(() => undefined);
/** Any input counts as using the page. */
const touch = (page: Page) => page.keyboard.press("Shift");
/** Long enough for a saved build to be noticed and for a wrong reload to happen. */
const waitForReload = (page: Page) => page.waitForTimeout(1500);
const waitForSavedBuild = (page: Page) =>
   expect
      .poll(() =>
         page.evaluate(async () => {
            const names = (await caches.keys()).filter((name) => name.startsWith("osiris-shell-"));
            const pages = await Promise.all(names.map(async (name) => (await caches.open(name)).match("/")));
            return pages.filter(Boolean).length;
         })
      )
      .toBe(2);

test("a new build replaces an untouched page once, without a second open", async ({ phone: { site, open } }) => {
   site.deploy("B");
   const page = await open();
   await page.evaluate(() => localStorage.setItem("roster-class-reminders", "true"));
   const reloads = countReloads(page);
   await expectBuild(page, "B");
   await expect(page.locator(".agenda-class").first()).toBeVisible();
   await waitForReload(page);
   expect(reloads.count).toBe(1);
   expect(await page.evaluate(() => [localStorage.getItem("roster-class-reminders"), localStorage.getItem("roster-weeks-v3") !== null])).toEqual([
      "true",
      true,
   ]);
   await page.close();

   const next = await open();
   expect(await next.locator("html").getAttribute("data-build")).toBe("B");
});

test("a mouse resting on the page does not hold back a new build, moving it does", async ({ phone: { site, open } }) => {
   site.deploy("B");
   const page = await open();
   await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse" })));
   await expectBuild(page, "B");

   site.deploy("C");
   await setVisibility(page, "visible");
   await page.mouse.move(100, 100);
   await page.mouse.move(120, 110);
   await expect.poll(() => page.evaluate(async () => Boolean(await (await caches.open("osiris-versions")).match("/candidate")))).toBe(true);
   await waitForReload(page);
   await expectBuild(page, "B");
});

test("a page in use updates in the background and keeps its week, open days and scroll position", async ({ phone: { site, open } }) => {
   const page = await open();
   await page.setViewportSize({ width: 393, height: 420 });
   await page.getByRole("button", { name: "Next week" }).click();
   const days = page.locator(".day-group__header");
   await page.getByRole("button", { name: /^Expand/ }).click();
   await days.first().click();
   const openDays = () => days.evaluateAll((headers) => headers.map((header) => header.getAttribute("aria-expanded")));
   const before = await openDays();
   expect(new Set(before)).toEqual(new Set(["true", "false"]));
   const title = await page.locator(".weekbar__title").innerText();
   await page.waitForTimeout(500);
   await page.evaluate(() => window.scrollTo(0, 60));

   site.deploy("B");
   await setVisibility(page, "visible");
   await touch(page);
   await waitForSavedBuild(page);
   await waitForReload(page);
   await expectBuild(page, "A");

   await setVisibility(page, "hidden");
   await expectBuild(page, "B");
   await expect(page.locator(".weekbar__title")).toHaveText(title);
   expect(await openDays()).toEqual(before);
   expect(await page.evaluate(() => window.scrollY)).toBe(60);

   await page.reload();
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
});

test("an app that was only suspended finds the new build when it comes back", async ({ phone: { site, open } }) => {
   const page = await open();
   await touch(page);
   await page.waitForTimeout(500);
   await setVisibility(page, "hidden");
   site.deploy("B");
   await setVisibility(page, "visible");
   await expectBuild(page, "B");
});

test("nothing reloads under an open sheet, a typed token or a running request", async ({ phone: { site, open } }) => {
   const page = await open();
   await page.locator(".agenda-class").first().click();
   const sheet = page.getByRole("dialog");
   await expect(sheet).toBeVisible();
   site.deploy("B");
   await setVisibility(page, "visible");
   await waitForSavedBuild(page);
   await setVisibility(page, "hidden");
   await waitForReload(page);
   await expect(sheet).toBeVisible();
   await setVisibility(page, "visible");
   await page.keyboard.press("Escape");
   await expect(sheet).toHaveCount(0);

   site.intercept((url) => url.pathname === "/api/roster/weeks");
   await setVisibility(page, "visible");
   const pending = site.requests.length;
   await expect.poll(() => site.requests.slice(pending).includes("/api/roster/weeks") || site.requests.at(-1)).toBeTruthy();
   await touch(page);
   await setVisibility(page, "hidden");
   await waitForReload(page);
   await expectBuild(page, "A");
});

test("a half-typed token survives a new build", async ({ phone: { site, open } }) => {
   site.intercept((url, response) => {
      if (url.pathname !== "/api/settings/osiris-token") return false;
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ hasCustomToken: false, hasBearerToken: false, contextId: null }));
      return true;
   });
   const page = await open();
   const field = page.getByLabel("Bearer token", { exact: true });
   await field.fill("Bearer half-ty");
   site.deploy("B");
   await setVisibility(page, "visible");
   await waitForSavedBuild(page);
   await setVisibility(page, "hidden");
   await waitForReload(page);
   await expect(field).toHaveValue("Bearer half-ty");
   await expectBuild(page, "A");
   await field.fill("");
   await expectBuild(page, "B");
});

test("a build that cannot start is dropped, and the next good one still arrives", async ({ phone: { site, open } }) => {
   site.deploy("broken");
   const page = await open();
   const reloads = countReloads(page);
   await expect.poll(() => reloads.count, { timeout: 15_000 }).toBe(2);
   await expectBuild(page, "A");
   await expect(page.locator(".agenda-class").first()).toBeVisible();
   await waitForReload(page);
   expect(reloads.count).toBe(2);
   await page.close();

   const next = await open();
   expect(await next.locator("html").getAttribute("data-build")).toBe("A");
   site.deploy("C");
   await setVisibility(next, "visible");
   await expectBuild(next, "C");
});

test("a login page, missing files or a deploy halfway never replace the saved app", async ({ phone: { site, open } }) => {
   const answerHtml = (response: ServerResponse) => response.writeHead(200, { "Content-Type": "text/html" }).end("<title>Log in to the Wi-Fi</title>");
   site.deploy("B");
   // A login page answers everything, then only the files, then the page already belongs to the next deploy.
   for (const isWrong of [() => true, (path: string) => path.startsWith("/assets/"), (path: string) => path === "/"]) {
      site.intercept((url, response) => {
         if (!isWrong(url.pathname)) return false;
         answerHtml(response);
         return true;
      });
      const page = await open();
      await expect(page.locator(".agenda-class").first()).toBeVisible();
      await waitForReload(page);
      await expectBuild(page, "A");
      await page.close();
   }
   site.intercept(null);
   await expectBuild(await open(), "B");
});

test("a download cut off halfway continues on the next visit", async ({ phone: { site, open } }) => {
   site.deploy("B");
   site.requests.length = 0;
   site.intercept((url, response) => {
      if (!url.pathname.startsWith("/assets/")) return false;
      response.writeHead(200, { "Content-Type": "text/javascript", "Content-Length": 300_000 });
      response.write("x".repeat(100_000), () => response.destroy());
      return true;
   });
   const page = await open();
   await expect.poll(() => site.requests.some((path) => path.startsWith("/assets/"))).toBe(true);
   await waitForReload(page);
   await expectBuild(page, "A");
   await page.close();
   site.intercept((_url, response) => {
      response.destroy();
      return true;
   });
   const offline = await open();
   await expect(offline.locator(".agenda-class").first()).toBeVisible();
   await expectBuild(offline, "A");
   await offline.close();
   site.intercept(null);
   await expectBuild(await open(), "B");
});

test("two open pages update on their own, and the one in use keeps its files", async ({ phone: { site, open } }) => {
   const inUse = await open();
   const other = await open();
   site.deploy("B");
   await touch(inUse);
   await setVisibility(other, "visible");
   await expectBuild(other, "B");
   await waitForReload(inUse);
   await expectBuild(inUse, "A");
   const isWhole = await inUse.evaluate(async () => {
      const files = performance.getEntriesByType("resource").filter((entry) => new URL(entry.name).pathname.startsWith("/assets/"));
      return (await Promise.all(files.map((file) => caches.match(file.name)))).every(Boolean);
   });
   expect(isWhole).toBe(true);
   await setVisibility(inUse, "hidden");
   await expectBuild(inUse, "B");
});

test("going back to the previous build works like any other deploy", async ({ phone: { site, open } }) => {
   site.deploy("B");
   const page = await open();
   await expectBuild(page, "B");
   await waitForReload(page);
   site.deploy("A");
   await setVisibility(page, "visible");
   await expectBuild(page, "A");
   const reloads = countReloads(page);
   await waitForReload(page);
   expect(reloads.count).toBe(0);
});

test("notifications keep working across an update", async ({ builds, playwright, browserName }) => {
   test.skip(browserName !== "chromium", "Only Chromium can grant notifications in a test.");
   // The default headless build has no notifications.
   const browser = await playwright.chromium.launch({ channel: "chromium" });
   const site = await startDeployment(builds, "A");
   try {
      const context = await browser.newContext({ permissions: ["notifications"] });
      const page = await context.newPage();
      await installFixedClock(page);
      await page.goto(site.origin);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      const show = (tag: string) =>
         page.evaluate(async (name) => {
            const registration = await navigator.serviceWorker.ready;
            await registration.showNotification("Better Osiris", { tag: name, data: { classId: "class-0-2" } });
            return (await registration.getNotifications()).map((notification) => notification.tag).sort();
         }, tag);
      expect(await show("before")).toEqual(["before"]);
      site.deploy("B");
      await setVisibility(page, "visible");
      await expectBuild(page, "B");
      expect(await show("later")).toEqual(["before", "later"]);

      await context
         .serviceWorkers()
         .at(-1)
         ?.evaluate(async () => {
            const worker = globalThis as unknown as { registration: ServiceWorkerRegistration };
            const [notification] = await worker.registration.getNotifications({ tag: "before" });
            const click = new Event("notificationclick");
            Object.assign(click, { notification, waitUntil: () => undefined });
            globalThis.dispatchEvent(click);
         });
      await expect(page.getByRole("dialog")).toContainText("SOURCE_TITLE_0_2");
   } finally {
      await browser.close();
      await site.close();
   }
});
