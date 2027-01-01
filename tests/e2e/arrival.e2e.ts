import type { BrowserContext, Page } from "@playwright/test";
import { findAccessibilityProblems } from "../support/accessibility";
import { expect, test, createRosterBatch, DEFAULT_SCHOOL, installFixedClock, openSettings, routeWeeks, tokenSettings } from "../support/app";

const SCHOOL = "ma.osiris-student.nl";
/** Characters a token may hold next to those of a JWT. Losing the part behind one of them makes another token. */
const TOKEN = "Bearer made-up:token%2Fwith,odd=parts==;and|more~+/.x.y=";
const CODE = "a-made_up-code";

interface Server {
   saves: { token: string; school: string }[];
   codes: string[];
   /** Answers the next codes with this error, or with no answer at all. */
   failure: { status: number; code: string } | "no answer" | "wrong answer" | "error page" | null;
}

/** A server for every page of this browser, which may already hold a token. */
async function routeServer(context: BrowserContext, page: Page, savedSchool: string | null): Promise<Server> {
   const server: Server = { saves: [], codes: [], failure: null };
   let school = savedSchool;
   await page.unrouteAll();
   await installFixedClock(context);
   await context.route("**/api/roster/config", (route) => route.fulfill({ json: { timeZone: "Europe/Amsterdam" } }));
   await routeWeeks(context, createRosterBatch);
   const getSettings = () => tokenSettings(school !== null, "test-context", school ?? DEFAULT_SCHOOL);
   await context.route("**/api/settings/osiris-token", async (route) => {
      const isSave = route.request().method() === "PUT";
      if (isSave) {
         const access = route.request().postDataJSON() as { token: string; school: string };
         server.saves.push(access);
         school = access.school;
      }
      await route.fulfill({ json: { ...getSettings(), ...(isSave ? { verifiedBatch: createRosterBatch(0, 5) } : {}) } });
   });
   await context.route("**/api/settings/handover", async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
         const image = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>';
         await route.fulfill({ json: { link: `${new URL(request.url()).origin}/#move=${CODE}`, image, expiresInMs: 300_000 } });
         return;
      }
      server.codes.push((request.postDataJSON() as { code: string }).code);
      if (server.failure === "no answer") return route.abort();
      if (server.failure === "error page") return route.fulfill({ status: 504, contentType: "text/plain", body: "FUNCTION_INVOCATION_TIMEOUT" });
      if (server.failure === "wrong answer") return route.fulfill({ json: { ...getSettings(), verifiedBatch: createRosterBatch(0, 5) } });
      if (server.failure) {
         const { status, code } = server.failure;
         return route.fulfill({ status, json: { error: "What the server says.", code, retryable: false } });
      }
      school = SCHOOL;
      await route.fulfill({ json: { ...getSettings(), verifiedBatch: createRosterBatch(0, 5) } });
   });
   return server;
}

/** A made-up site whose Home button and Rooster button each use their own token, and a third one for another service. */
async function openSite(context: BrowserContext, page: Page, host: string) {
   await context.route("https://elsewhere.test/count", (route) =>
      route.fulfill({ headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, json: {} })
   );
   await context.route(`https://${host}/**`, (route) =>
      route.request().url().startsWith(`https://${host}/api/`)
         ? route.fulfill({ json: {} })
         : route.fulfill({ contentType: "text/html", body: "<!doctype html><title>OSIRIS</title><button>Home</button><button>Rooster</button>" })
   );
   await page.goto(`https://${host}/`);
   await page.evaluate((token) => {
      const ask = (address: string, authorization: string) => {
         const request = new XMLHttpRequest();
         request.open("GET", address);
         request.setRequestHeader("Authorization", authorization);
         request.send();
      };
      const [home, timetable] = document.querySelectorAll("button");
      home?.addEventListener("click", () => ask("/api/student/home", "Bearer a-token-for-the-home-page"));
      timetable?.addEventListener("click", () => {
         void fetch("https://elsewhere.test/count", { headers: { Authorization: "Bearer another-service" } });
         ask("/api/student/rooster/per_week?limit=5", token);
      });
   }, TOKEN);
}

async function readBookmark(page: Page) {
   await page.goto("/?school=ma");
   const address = await page.getByText("Send to Better Osiris").getAttribute("href");
   return decodeURIComponent(address?.replace("javascript:", "") ?? "");
}

const getToast = (page: Page, text: string) => page.locator(".notyf__message", { hasText: text });
const getDialog = (page: Page, name: string) => page.getByRole("alertdialog", { name });
const press = (dialog: ReturnType<typeof getDialog>, label: string) => dialog.locator(".button__control", { hasText: label }).click();

test("the bookmark hands over the whole token with its school, and only after Send", async ({ page, context }) => {
   const server = await routeServer(context, page, null);
   const bookmark = await readBookmark(page);
   await openSite(context, page, SCHOOL);
   const sent: string[] = [];
   page.on("request", (request) => sent.push(request.url()));
   await page.evaluate(bookmark);
   await page.getByRole("button", { name: "Home" }).click();
   await expect.poll(() => sent.length).toBe(1);
   await expect(page.getByText("Now click Rooster.")).toBeVisible();
   await page.getByRole("button", { name: "Rooster" }).click();
   await expect(page.getByText("Got it. Send it to Better Osiris?")).toBeVisible();
   expect(sent.every((url) => url.startsWith(`https://${SCHOOL}/api/`) || url === "https://elsewhere.test/count")).toBe(true);
   expect(server.saves).toEqual([]);

   const [app] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Send", exact: true }).click()]);
   await expect(getDialog(app, "Your timetable is in")).toBeVisible();
   await expect(app.getByText("SOURCE_TITLE_0_1").first()).toBeAttached();
   expect(server.saves).toEqual([{ token: TOKEN, school: SCHOOL }]);
   expect(new URL(app.url()).hash).toBe("");
   await expect(page.getByText("Send it to Better Osiris?")).toBeHidden();

   await press(getDialog(app, "Your timetable is in"), "Show the code");
   await expect(app.getByRole("img", { name: "QR code with the link" })).toBeVisible();
});

test("the bookmark asks before it replaces a saved token", async ({ page, context }) => {
   const server = await routeServer(context, page, null);
   const bookmark = await readBookmark(page);
   await context.unrouteAll();
   const saved = await routeServer(context, page, DEFAULT_SCHOOL);
   await openSite(context, page, SCHOOL);
   await page.evaluate(bookmark);
   await page.getByRole("button", { name: "Rooster" }).click();
   const [app] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Send", exact: true }).click()]);
   const question = getDialog(app, "Replace your saved token?");
   await expect(question.getByText("You have one for mborijnland. The new one is for ma.")).toBeVisible();
   expect([...server.saves, ...saved.saves]).toEqual([]);
   await press(question, "Replace");
   await expect(question).toHaveCount(0);
   expect(saved.saves).toEqual([{ token: TOKEN, school: SCHOOL }]);
});

test("the bookmark does nothing outside OSIRIS, and no other site can hand over a token", async ({ page, context, baseURL }) => {
   const server = await routeServer(context, page, null);
   const bookmark = await readBookmark(page);
   await openSite(context, page, "ma.osiris-student.nl.attacker.test");
   await page.evaluate(bookmark);
   await expect(page.getByText("This isn't OSIRIS.")).toBeVisible();
   await page.getByRole("button", { name: "Rooster" }).click();
   await expect(page.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);

   const opened = context.waitForEvent("page");
   await page.evaluate(
      (url) => {
         const target = window.open(url);
         window.addEventListener("message", () => (document.title = "ready"));
         setInterval(() => target?.postMessage({ type: "better-osiris:token", token: "Bearer planted" }, "*"), 20);
      },
      `${baseURL ?? ""}/#bookmark`
   );
   const app = await opened;
   await expect(app.getByRole("heading", { name: "Add your timetable" })).toBeVisible();
   // The app is listening by now, so the planted messages have arrived and were ignored.
   await expect(page).toHaveTitle("ready");
   await app.waitForTimeout(200);
   expect(server.saves).toEqual([]);
   await expect(app.getByRole("alertdialog")).toHaveCount(0);
});

test("a link from another device asks whose timetable it is, and leaves the address bar at once", async ({ page, context }) => {
   const server = await routeServer(context, page, null);
   const requested: string[] = [];
   page.on("request", (request) => requested.push(request.url()));
   await page.goto(`/#move=${CODE}`);
   await expect(page).toHaveURL("/");
   const question = getDialog(page, "Is this your own timetable?");
   await expect(question).toBeVisible();
   expect(await findAccessibilityProblems(page, ".overlay-panel")).toEqual([]);
   expect(server.codes).toEqual([]);
   await press(question, "No");
   await expect(question).toHaveCount(0);

   // The same link in a page that is already open only changes the hash.
   await page.evaluate((code) => (window.location.hash = `#move=${code}`), CODE);
   await press(question, "Yes, open it");
   await expect(page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(page).toHaveURL("/");
   expect(server.codes).toEqual([CODE]);
   expect(requested.filter((url) => url.includes(CODE))).toEqual([]);
});

test("a device with a token asks before a link replaces it, and an expired link changes nothing", async ({ page, context }) => {
   const server = await routeServer(context, page, DEFAULT_SCHOOL);
   server.failure = { status: 410, code: "HANDOVER_INVALID" };
   await page.goto(`/#move=${CODE}`);
   const question = getDialog(page, "Replace the timetable on this device?");
   await expect(question.getByText("It now shows the one from mborijnland.")).toBeVisible();
   await press(question, "Replace");
   await expect(getToast(page, "This link doesn't work anymore. Get a new one on your other device.")).toBeVisible();
   await expect(question).toHaveCount(0);
   await expect(page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" })).toBeVisible();
   await openSettings(page, "Access");
   await expect(page.getByRole("button", { name: "School: mborijnland" })).toBeVisible();
});

test("a link that fails says who is to blame, and one more tap tries it again", async ({ page, context }) => {
   const server = await routeServer(context, page, null);
   await page.goto(`/#move=${CODE}`);
   const question = getDialog(page, "Is this your own timetable?");
   const failures: [Server["failure"], string][] = [
      [{ status: 502, code: "UPSTREAM_UNAVAILABLE" }, "OSIRIS is down or too slow. Try again later."],
      [{ status: 502, code: "UPSTREAM_REFUSED" }, "OSIRIS is down or your token expired."],
      [{ status: 502, code: "UPSTREAM_INVALID_RESPONSE" }, "OSIRIS didn't hand over the goods. Try again later."],
      [{ status: 502, code: "UPSTREAM_NOT_FOUND" }, "Couldn't find your school's OSIRIS."],
      [{ status: 500, code: "INTERNAL_ERROR" }, "The server failed (500 INTERNAL_ERROR)."],
      [{ status: 403, code: "INVALID_REQUEST" }, "The server failed (403 INVALID_REQUEST)."],
      ["error page", "This device couldn't use the answer: Settings API returned invalid JSON (HTTP 504)."],
      ["wrong answer", "This device couldn't use the answer: The verified timetable does not match the saved token."],
      ["no answer", "Couldn't reach Better Osiris. Check your connection and try again."],
   ];
   for (const [failure, text] of failures) {
      server.failure = failure;
      await press(question, "Yes, open it");
      await expect(getToast(page, text).last()).toBeVisible();
   }
   // Toasts normally leave after 5 seconds, which is too short to pass a message on.
   await page.waitForTimeout(5_500);
   await expect(getToast(page, "The verified timetable does not match the saved token.")).toBeVisible();
   await expect(getToast(page, "OSIRIS is down or too slow.")).toHaveCount(0);
   server.failure = null;
   await press(question, "Yes, open it");
   await expect(page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(question).toHaveCount(0);
   expect(server.codes).toHaveLength(failures.length + 1);

   await page.evaluate((code) => (window.location.hash = `#move=${code}`), CODE);
   server.failure = { status: 401, code: "UPSTREAM_AUTH_FAILED" };
   const replacement = getDialog(page, "Replace the timetable on this device?");
   await press(replacement, "Replace");
   await expect(getToast(page, "OSIRIS doesn't accept this token anymore. Your other device needs a new one first.")).toBeVisible();
   await expect(replacement).toHaveCount(0);
});

test("a pasted link works right away on a new device and asks on one with a token", async ({ page, context, baseURL }) => {
   const server = await routeServer(context, page, null);
   await page.addInitScript(
      (link) => {
         Object.defineProperty(navigator, "clipboard", { value: { readText: () => Promise.resolve(link) } });
      },
      `${baseURL ?? ""}/#move=${CODE}`
   );
   await page.goto("/");
   await page.getByRole("button", { name: "Paste token" }).click();
   await expect(page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" })).toBeVisible();
   expect(server.codes).toEqual([CODE]);

   await openSettings(page, "Access");
   await page.getByRole("button", { name: "Paste token" }).click();
   await expect(getDialog(page, "Replace the timetable on this device?")).toBeVisible();
   expect(server.codes).toEqual([CODE]);
});

test("the code for another device says how long it works, and gives way to a new one", async ({ page, context }) => {
   await routeServer(context, page, SCHOOL);
   await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: (text: string) => Promise.resolve((document.title = text)) } });
   });
   await page.goto("/");
   await openSettings(page, "Access");
   await page.getByRole("button", { name: "Add a device" }).click();
   const panel = page.getByRole("dialog", { name: "Add your own device" });
   await expect(panel.getByText("Works for 5:00")).toBeVisible();
   await expect(panel.getByText("Only for you.")).toBeVisible();
   expect(await findAccessibilityProblems(page, ".handover-panel")).toEqual([]);
   await panel.getByRole("button", { name: "Copy link for myself" }).click();
   await expect(page).toHaveTitle(new RegExp(`/#move=${CODE}$`));

   await page.evaluate(() => (Date as unknown as { setTestTime: (iso: string) => void }).setTestTime("2026-06-16T09:50:01+02:00"));
   await expect(panel.getByText("Expired")).toBeVisible();
   await expect(panel.getByRole("button", { name: "Copy link for myself" })).toBeDisabled();
   // A code that arrives between two ticks of the clock must not promise more than its lifetime.
   await page.evaluate(() => (Date as unknown as { setTestTime: (iso: string) => void }).setTestTime("2026-06-16T09:50:01.900+02:00"));
   await panel.getByRole("button", { name: "New code" }).click();
   await expect(panel.getByText(/^Works for/)).toHaveText("Works for 5:00", { timeout: 300 });
});
