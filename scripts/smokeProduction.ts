import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { parseOsirisTokenSettings, parseWeekBatch } from "../shared/rosterValidation";
import { chromium, expect } from "@playwright/test";

const probe = createServer();
await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
const address = probe.address();
assert.ok(address && typeof address !== "string");
const port = address.port;
await new Promise<void>((resolve, reject) => probe.close((error) => (error ? reject(error) : resolve())));
const base = `http://127.0.0.1:${port}`;
const token = "Bearer synthetic-smoke-token";
const child = spawn(process.execPath, ["--preload", path.resolve("tests/support/smokeUpstream.ts"), "server.ts"], {
   cwd: process.cwd(),
   windowsHide: true,
   env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(port),
      COOKIE_SECRET: "smoke-only-secret-at-least-thirty-two-characters",
      BEARER_TOKEN: "",
      QSTASH_TOKEN: "",
      OSIRIS_ROSTER_URL: "https://smoke.osiris.test/roster",
      ROSTER_TIME_ZONE: "Europe/Amsterdam",
   },
   stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
child.stdout.on("data", (chunk: Buffer) => {
   logs += chunk.toString();
});
child.stderr.on("data", (chunk: Buffer) => {
   logs += chunk.toString();
});

async function stopServer() {
   if (child.exitCode !== null || child.signalCode !== null) return;
   const stopped = new Promise<void>((resolve) => child.once("exit", () => resolve()));
   child.kill();
   await stopped;
}
try {
   let ready = false;
   for (let attempt = 0; attempt < 100 && !ready; attempt += 1) {
      if (child.exitCode !== null) break;
      try {
         ready = (await fetch(base + "/api/roster/config")).ok;
      } catch {
         /* Process is starting. */
      }
      if (!ready) await new Promise((resolve) => setTimeout(resolve, 100));
   }
   assert.ok(ready, `Production server did not start.\n${logs.replaceAll(token, "[redacted]")}`);
   const shell = await fetch(base);
   assert.equal(shell.status, 200);
   assert.equal(shell.headers.get("cache-control"), "no-cache");
   assert.ok(shell.headers.get("content-security-policy")?.includes("default-src 'self'"));
   assert.equal(shell.headers.get("x-content-type-options"), "nosniff");
   const html = await shell.text();
   const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
   assert.ok(script);
   const asset = await fetch(base + script);
   assert.equal(asset.status, 200);
   assert.match(asset.headers.get("cache-control") ?? "", /immutable/);
   const deepLink = await fetch(base + "/some/page");
   assert.equal(await deepLink.text(), html);
   assert.equal(deepLink.headers.get("cache-control"), "no-cache");
   const unknown = await fetch(base + "/api/unknown/route");
   assert.equal(unknown.status, 404);
   assert.equal(((await unknown.json()) as { error: string }).error, "API route not found.");
   assert.deepEqual(await (await fetch(base + "/api/alerts")).json(), { publicKey: null }, "Without a scheduler the app has to alert on its own");
   const forged = await fetch(base + "/api/alerts/send", { method: "POST", body: JSON.stringify({ wakeUp: "forged" }) });
   assert.equal(forged.status, 400);
   const invalid = await fetch(base + "/api/settings/osiris-token", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{" });
   assert.equal(invalid.status, 400);
   assert.match(invalid.headers.get("cache-control") ?? "", /private, no-store/);
   assert.ok(invalid.headers.get("x-request-id"));
   const saved = await fetch(base + "/api/settings/osiris-token", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ token }),
   });
   assert.equal(saved.status, 200);
   const savedPayload = (await saved.json()) as Record<string, unknown>;
   const settings = parseOsirisTokenSettings(savedPayload);
   const verified = parseWeekBatch(savedPayload["verifiedBatch"]);
   assert.equal(verified.contextId, settings.contextId);
   assert.equal(verified.weeks[0]?.classes[0]?.title, "Smoke class");
   assert.ok(settings.contextId);
   const cookie = saved.headers.get("set-cookie");
   assert.ok(cookie);
   assert.match(cookie, /HttpOnly/);
   assert.match(cookie, /Secure/);
   assert.ok(!cookie.includes(token));
   const weeks = await fetch(base + "/api/roster/weeks?offset=0&limit=5", { headers: { Cookie: cookie.split(";")[0] ?? "" } });
   assert.equal(weeks.status, 200);
   assert.equal(weeks.headers.get("vary")?.includes("Cookie"), true);
   const batch = parseWeekBatch(await weeks.json());
   assert.equal(batch.contextId, settings.contextId);
   assert.equal(batch.weeks[0]?.classes[0]?.title, "Smoke class");
   const second = parseWeekBatch(await (await fetch(base + "/api/roster/weeks?offset=0&limit=5", { headers: { Cookie: cookie.split(";")[0] ?? "" } })).json());
   assert.equal(second.fetchedAt, batch.fetchedAt, "A server cache hit must retain the upstream fetch time");
   assert.ok(!logs.includes(token));
   assert.match(logs, /"requestId":"[^"]+".*"status":400.*"durationMs":/);
   const browser = await chromium.launch();
   try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(base);
      await page.getByLabel("Bearer token", { exact: true }).fill(token);
      await page.getByRole("button", { name: "Load timetable", exact: true }).click();
      await expect(page.locator(".grid-class").first()).toContainText("Smoke class");
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      const urls = await page.evaluate(async () => {
         const names = await caches.keys();
         const requests = await Promise.all(
            names.filter((name) => name.startsWith("osiris-shell-")).map(async (name) => (await (await caches.open(name)).keys()).map((request) => request.url))
         );
         return requests.flat();
      });
      assert.ok(urls.length > 0);
      assert.ok(
         urls.every((url) => !new URL(url).pathname.startsWith("/api/")),
         "The worker must never cache credentialed API responses"
      );
      await page.reload();
      await page.getByRole("button", { name: "Open settings" }).click();
      await page.getByRole("tab", { name: "Access" }).click();
      await page.getByRole("region", { name: "OSIRIS access" }).getByRole("button", { name: "Remove" }).click();
      await page.getByRole("button", { name: "Remove token", exact: true }).click();
      await expect(page.getByText("Add a token to see your timetable.")).toBeVisible();
      await context.setOffline(true);
      await page.reload();
      await expect(page.locator(".grid-class")).toHaveCount(0);
      await context.setOffline(false);
      await page.reload();
      await page.getByLabel("Bearer token", { exact: true }).fill(token);
      await page.getByRole("button", { name: "Load timetable", exact: true }).click();
      await expect(page.locator(".grid-class").first()).toContainText("Smoke class");
      const friend = await (await browser.newContext()).newPage();
      // The second visit comes from the saved app, which has to honour a school link as well.
      for (const visit of ["network", "saved app"]) {
         await friend.goto(`${base}/?school=ma`);
         await expect(friend.getByRole("button", { name: "School: ma" }), visit).toBeVisible();
         assert.equal(friend.url(), `${base}/`);
         await friend.waitForFunction(() => navigator.serviceWorker.controller !== null);
      }
      // The bookmark is the source text of a bundled function, so only a real build shows that it still runs on its own.
      const bookmark = await friend.getByText("Send to Better Osiris").getAttribute("href");
      const osiris = await friend.context().newPage();
      await osiris.route("https://ma.osiris-student.nl/**", (route) => route.fulfill({ contentType: "text/html", body: "<button>Rooster</button>" }));
      await osiris.goto("https://ma.osiris-student.nl/");
      await osiris.evaluate(decodeURIComponent(bookmark?.replace("javascript:", "") ?? ""));
      await osiris.evaluate(() => fetch("/student/osiris/student/rooster/per_week", { headers: { Authorization: "Bearer synthetic-second-token" } }));
      const [friendApp] = await Promise.all([friend.context().waitForEvent("page"), osiris.getByRole("button", { name: "Send", exact: true }).click()]);
      await expect(friendApp.locator(".grid-class").first()).toContainText("Second school class");
      await friendApp.getByRole("button", { name: "Show the code" }).click();
      const code = friendApp.getByRole("img", { name: "QR code with the link" });
      await expect(code).toBeVisible();
      assert.ok(await code.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth > 0)), "The security policy must allow the code");
      const link = await friendApp.evaluate(async () => {
         const response = await fetch("/api/settings/handover", { method: "POST" });
         return ((await response.json()) as { link: string }).link;
      });
      const phone = await (await browser.newContext()).newPage();
      await phone.goto(link);
      assert.equal(phone.url(), `${base}/`);
      await phone.getByRole("button", { name: "Yes, open it" }).click();
      await expect(phone.locator(".grid-class").first()).toContainText("Second school class");
      await phone.context().close();
      assert.ok(!logs.includes("synthetic-second-token") && !logs.includes(link.split("#")[1] ?? link));
      await friend.context().close();
      await context.route(`${base}/**`, () => undefined);
      await page.reload({ waitUntil: "commit", timeout: 5000 });
      await expect(page.locator(".grid-class").first(), "A stalled connection must not hold back the saved timetable").toContainText("Smoke class");
      await context.unroute(`${base}/**`);
      await stopServer();
      await page.reload();
      await expect(page.locator(".grid-class").first()).toContainText("Smoke class");
      await expect(page.locator(".warning-banner")).toContainText("This timetable is from");
      await expect(page.locator(".warning-banner")).toContainText("Can't check for updates.");
   } finally {
      await browser.close();
   }
   console.log(
      "Production smoke passed: serving, private API contracts, verified token batch, a second school from a link, the bookmark, moving to another device, offline launch, public-only worker cache, and cleared-account privacy."
   );
} finally {
   await stopServer();
}
