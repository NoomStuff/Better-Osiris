import {
   expect,
   test,
   createRosterBatch,
   createShiftedRosterBatch,
   installCachedLastWeek,
   openSettings,
   OSIRIS_BEARER_TOKEN_HELP_URL,
   routeWeeks,
   swipeWeek,
   tokenSettings,
} from "../support/app";

test("settings dialog opens, resets token state, and closes", async ({ page }) => {
   await page.goto("/");

   await page.getByRole("button", { name: "Open settings" }).click();
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
   await page.getByRole("group", { name: "Shown weekdays" }).getByRole("button", { name: "Sun", exact: true }).click();
   await expect(page.getByRole("group", { name: "Shown weekdays" }).getByRole("button", { name: "Sun", exact: true })).toHaveAttribute("aria-pressed", "true");

   await page.getByRole("tab", { name: "Access" }).click();
   await expect(page.getByText("Your timetable loads with your saved bearer token.")).toBeVisible();
   await expect(page.getByRole("link", { name: "How to get one" })).toHaveAttribute("href", OSIRIS_BEARER_TOKEN_HELP_URL);
   await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();

   const rosterAccess = page.getByRole("region", { name: "OSIRIS access" });
   await rosterAccess.getByRole("button", { name: "Remove" }).click();
   await expect(page.getByRole("alertdialog", { name: "Remove bearer token?" })).toBeVisible();
   await page.getByRole("button", { name: "Remove token" }).click();
   await expect(page.getByRole("alertdialog", { name: "Remove bearer token?" })).toBeHidden();
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
   await expect(page.getByText("Add a bearer token to load your timetable.")).toBeVisible();

   await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeHidden();
});

test("grid hours and agenda folding preferences control the timetable", async ({ page }) => {
   await page.addInitScript(() => window.localStorage.setItem("roster-grid-hours", "10,11"));
   await page.goto("/");

   const hiddenHoursWarning = page.getByRole("status").filter({ hasText: "2 classes are outside the grid's shown hours" });
   await expect(hiddenHoursWarning).toBeVisible();
   await hiddenHoursWarning.getByRole("button", { name: "Show 09:00–12:00" }).click();
   await expect(hiddenHoursWarning).toBeHidden();
   await expect.poll(() => page.evaluate(() => window.localStorage.getItem("roster-grid-hours"))).toBe("9,12");

   await page.getByRole("button", { name: "Open settings" }).click();
   const gridHours = page.getByRole("region", { name: "Grid hours" });
   await expect(gridHours.getByRole("slider", { name: "Grid start time" })).toHaveValue("9");
   await expect(gridHours.getByRole("slider", { name: "Grid end time" })).toHaveValue("12");
   await gridHours.getByRole("button", { name: "Default", exact: true }).click();
   await expect(gridHours.getByRole("slider", { name: "Grid start time" })).toHaveValue("8");
   await expect(gridHours.getByRole("slider", { name: "Grid end time" })).toHaveValue("18");
   await gridHours.getByRole("button", { name: "Smart", exact: true }).click();
   await expect(gridHours.getByRole("slider", { name: "Grid start time" })).toHaveValue("9");
   await expect(gridHours.getByRole("slider", { name: "Grid end time" })).toHaveValue("12");

   const folding = page.getByRole("region", { name: "Agenda folding" });
   await folding.getByRole("radio", { name: "All", exact: true }).click();
   await expect.poll(() => page.evaluate(() => window.localStorage.getItem("roster-agenda-folding"))).toBe("all");
   await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
   await page.getByRole("button", { name: "Agenda view" }).click();
   await expect(page.locator('.day-group__body[aria-hidden="false"]')).toHaveCount(5);
});

test("grid hour dragging keeps the captured thumb and the minimum gap", async ({ page }) => {
   await page.goto("/");
   await page.getByRole("button", { name: "Open settings" }).click();
   const hours = page.getByRole("region", { name: "Grid hours" });
   const control = hours.locator(".slider__control");
   await control.scrollIntoViewIfNeeded();
   const bounds = await control.boundingBox();
   if (!bounds) throw new Error("Grid hour slider is not laid out");
   const y = bounds.y + bounds.height / 2;
   await page.mouse.move(bounds.x + (10 / 24) * bounds.width, y);
   await page.mouse.down();
   await expect(hours.getByRole("slider", { name: "Grid start time" })).toHaveValue("10");
   await page.mouse.move(bounds.x + (20 / 24) * bounds.width, y, { steps: 5 });
   await page.mouse.up();
   await expect(hours.getByRole("slider", { name: "Grid start time" })).toHaveValue("17");
   await expect(hours.getByRole("slider", { name: "Grid end time" })).toHaveValue("18");
   await page.keyboard.press("ArrowLeft");
   await expect(hours.getByRole("slider", { name: "Grid start time" })).toHaveValue("16");
});

test("settings tabs work from the keyboard, keep a token draft and are remembered", async ({ page }) => {
   await page.goto("/");
   await page.getByRole("button", { name: "Open settings" }).click();
   const settings = page.getByRole("dialog", { name: "Settings" });
   const tab = (name: string) => settings.getByRole("tab", { name });
   await expect(tab("Timetable")).toHaveAttribute("aria-selected", "true");
   await expect(page.getByRole("img", { name: "Needs attention" })).toHaveCount(0);

   await tab("Timetable").focus();
   await page.keyboard.press("ArrowUp");
   await expect(tab("Dev")).toBeFocused();
   await page.keyboard.press("Home");
   await page.keyboard.press("ArrowDown");
   await expect(tab("Theme")).toBeFocused();
   await expect(settings.getByRole("tabpanel", { name: "Theme" })).toBeVisible();
   await expect(settings.getByRole("tabpanel")).toHaveCount(1);

   await tab("Access").click();
   await settings.getByLabel("Bearer token").fill("Bearer half-typed");
   await tab("Alerts").click();
   await tab("Access").click();
   await expect(settings.getByLabel("Bearer token")).toHaveValue("Bearer half-typed");

   await settings.getByRole("button", { name: "Close settings", exact: true }).click();
   await expect(settings).toBeHidden();
   await page.getByRole("button", { name: "Open settings" }).click();
   await expect(tab("Access")).toHaveAttribute("aria-selected", "true");
   await expect(settings.getByLabel("Bearer token")).toHaveValue("");
});

test("only the topmost dialog handles Escape and focus stays contained", async ({ page }) => {
   await page.goto("/");
   await page.getByRole("button", { name: "Open settings" }).click();
   const settings = page.getByRole("dialog", { name: "Settings" });
   await expect(settings).toBeVisible();
   const closeSettingsButton = settings.getByRole("button", { name: "Close settings" });
   await expect(closeSettingsButton).toBeFocused();
   await page.keyboard.press("Shift+Tab");
   const showShortcutsButton = settings.getByRole("button", { name: "Show", exact: true });
   await expect(showShortcutsButton).toBeFocused();
   await page.keyboard.press("Shift+Tab");
   // The tab stop of a radio group is the picked radio, not the unpicked one after it.
   await expect(settings.getByRole("radio", { name: "Smart", exact: true })).toBeFocused();
   await page.keyboard.press("Tab");
   await expect(showShortcutsButton).toBeFocused();
   await page.keyboard.press("Tab");
   await expect(closeSettingsButton).toBeFocused();
   await settings.getByRole("tab", { name: "Access" }).click();

   const resetTokenButton = settings.getByRole("region", { name: "OSIRIS access" }).getByRole("button", { name: "Remove" });
   await resetTokenButton.click();
   const confirmation = page.getByRole("alertdialog", { name: "Remove bearer token?" });
   await expect(confirmation).toBeVisible();
   await page.keyboard.press("Escape");

   await expect(confirmation).toBeHidden();
   await expect(settings).toBeVisible();
   await expect(resetTokenButton).toBeFocused();
});

test("a confirming dialog stays topmost while its parent updates", async ({ page }) => {
   let releaseReset: () => void = () => undefined;
   const resetGate = new Promise<void>((resolve) => {
      releaseReset = resolve;
   });
   await page.route("**/api/settings/osiris-token", async (route) => {
      if (route.request().method() === "DELETE") {
         await resetGate;
      }
      await route.fallback();
   });

   await page.goto("/");
   await openSettings(page, "Access");
   const settings = page.getByRole("dialog", { name: "Settings" });
   await settings.getByRole("region", { name: "OSIRIS access" }).getByRole("button", { name: "Remove" }).click();

   const confirmation = page.getByRole("alertdialog", { name: "Remove bearer token?" });
   await confirmation.getByRole("button", { name: "Remove token" }).click();

   await expect(page.locator(".confirm-dialog")).not.toHaveAttribute("inert", "");
   await expect(page.locator(".settings-dialog")).toHaveAttribute("inert", "");
   await expect(confirmation.getByRole("button", { name: "Working..." })).toBeDisabled();

   releaseReset();
   await expect(confirmation).toBeHidden();
   await expect(page.locator(".settings-dialog")).not.toHaveAttribute("inert", "");
});

test("saving a replacement token refreshes roster data without reloading the page", async ({ page }) => {
   let rosterRequestCount = 0;
   let holdReplacementRequest = false;
   let releaseReplacementRequest: () => void = () => undefined;
   const replacementRequestGate = new Promise<void>((resolve) => {
      releaseReplacementRequest = resolve;
   });
   page.on("request", (request) => {
      if (request.url().includes("/api/roster/weeks?")) {
         rosterRequestCount += 1;
      }
   });
   await page.route("**/api/settings/osiris-token", async (route) => {
      if (route.request().method() === "PUT" && holdReplacementRequest) {
         await replacementRequestGate;
      }
      await route.fallback();
   });

   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   const initialRequestCount = rosterRequestCount;

   await openSettings(page, "Access");
   const settings = page.getByRole("dialog", { name: "Settings" });
   const tokenInput = settings.getByLabel("Bearer token");
   const saveButton = settings.getByRole("button", { name: "Save" });
   await tokenInput.fill("Bearer replacement-token");
   await expect(tokenInput).toHaveValue("Bearer replacement-token");
   await expect(saveButton).toBeEnabled();
   holdReplacementRequest = true;
   const tokenSave = page.waitForResponse((response) => response.url().includes("/api/settings/osiris-token") && response.request().method() === "PUT");
   await saveButton.click();

   await expect(settings.getByRole("button", { name: "Verifying..." })).toBeDisabled();
   await expect(tokenInput).toHaveValue("Bearer replacement-token");
   releaseReplacementRequest();
   await tokenSave;

   await expect.poll(() => rosterRequestCount).toBe(initialRequestCount + 1);
   await expect(settings).toBeVisible();
   await expect(tokenInput).toHaveValue("");
   await expect(page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" })).toBeVisible();
});

test("settings keeps a rejected token editable", async ({ page }) => {
   let rejectRosterRequest = false;
   await page.route("**/api/settings/osiris-token", async (route) => {
      if (route.request().method() !== "PUT" || !rejectRosterRequest) {
         await route.fallback();
         return;
      }

      await route.fulfill({ status: 401, json: { code: "AUTH_REQUIRED", error: "OSIRIS rejected the token.", retryable: false } });
   });

   await page.goto("/");
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   await openSettings(page, "Access");

   const settings = page.getByRole("dialog", { name: "Settings" });
   const tokenInput = settings.getByLabel("Bearer token");
   await tokenInput.fill("Bearer rejected-replacement");
   rejectRosterRequest = true;
   await settings.getByRole("button", { name: "Save" }).click();

   await expect(settings.getByText("OSIRIS rejected this token. Paste a fresh one and try again.")).toBeVisible();
   await expect(tokenInput).toHaveValue("Bearer rejected-replacement");
   await expect(settings.getByRole("button", { name: "Save" })).toBeEnabled();
});

test("an expired saved token keeps the timetable, stops polling and asks for a fresh one", async ({ page }) => {
   await page.addInitScript(() => {
      const realSetInterval = window.setInterval.bind(window);
      window.setInterval = ((tick: () => void, delay: number) => {
         if (delay === 5 * 60_000) window.addEventListener("test-refresh-timer", tick);
         return realSetInterval(tick, delay);
      }) as typeof window.setInterval;
   });
   const runRefreshTimer = () => page.evaluate(() => window.dispatchEvent(new Event("test-refresh-timer")));
   let isExpired = false;
   let requests = 0;
   await page.route("**/api/settings/osiris-token", async (route) => {
      const isSave = route.request().method() === "PUT";
      if (isSave) isExpired = false;
      await route.fulfill({ json: { ...tokenSettings(true), ...(isSave ? { verifiedBatch: createRosterBatch(0, 5) } : {}) } });
   });
   await routeWeeks(page, (offset, limit) => {
      requests += 1;
      return isExpired
         ? { status: 401, json: { code: "UPSTREAM_AUTH_FAILED", error: "OSIRIS answered 401.", retryable: false } }
         : createRosterBatch(offset, limit);
   });

   await page.goto("/");
   const savedClass = page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" });
   await expect(savedClass).toBeVisible();
   await expect.poll(() => requests).toBe(2);
   isExpired = true;
   await runRefreshTimer();
   const warning = page.locator(".warning-banner");
   await expect(warning).toContainText("OSIRIS rejected your saved bearer token. It likely expired.");
   await expect(savedClass).toBeVisible();
   expect(requests).toBe(3);

   await runRefreshTimer();
   await page.reload();
   await expect(warning).toContainText("OSIRIS rejected your saved bearer token.");
   await expect(savedClass).toBeVisible();
   await expect.poll(() => requests).toBe(5);

   await warning.getByRole("button", { name: "Replace token" }).click();
   const settings = page.getByRole("dialog", { name: "Settings" });
   await expect(settings.getByRole("img", { name: "Needs attention" })).toBeVisible();
   await settings.getByLabel("Bearer token").fill("Bearer fresh-token");
   await settings.getByRole("button", { name: "Save" }).click();
   await expect(warning).toHaveCount(0);
   await expect(savedClass).toBeVisible();
});

test("an unclear refusal names both possible causes, with and without a saved timetable", async ({ page }) => {
   const reason = "OSIRIS is down or your bearer token expired. It didn't say which.";
   let isRefusing = true;
   await routeWeeks(page, (offset, limit) =>
      isRefusing
         ? { status: 502, json: { code: "UPSTREAM_REFUSED", error: "OSIRIS answered 403 without JSON.", retryable: false } }
         : { ...createRosterBatch(offset, limit), fetchedAt: Date.parse("2026-06-16T08:00:00+02:00") }
   );

   await page.goto("/");
   await expect(page.getByRole("alert")).toContainText(reason);
   await expect(page.getByLabel("Bearer token")).toHaveCount(0);

   isRefusing = false;
   await page.getByRole("button", { name: "Try again" }).click();
   const savedClass = page.locator(".grid-class", { hasText: "SOURCE_TITLE_0_1" });
   await expect(savedClass).toBeVisible();
   isRefusing = true;
   await page.reload();
   await expect(page.locator(".warning-banner")).toContainText(reason);
   await expect(savedClass).toBeVisible();
});

test("missing bearer token shows an entry overlay without requesting roster data", async ({ page }) => {
   let rosterWasRequested = false;

   await page.route("**/api/settings/osiris-token", async (route) => {
      await route.fulfill({ json: tokenSettings(false) });
   });

   await routeWeeks(page, () => {
      rosterWasRequested = true;
      return { status: 500, json: { error: "Roster should not be requested before a bearer token is set." } };
   });

   await page.goto("/");

   await expect(page.getByRole("heading", { name: "Bearer token required" })).toBeVisible();
   await expect(page.locator(".grid-shell")).toHaveAttribute("inert", "");
   await expect(page.getByRole("link", { name: "Learn how to get your bearer token" })).toHaveAttribute("href", OSIRIS_BEARER_TOKEN_HELP_URL);
   const tokenInput = page.getByLabel("Bearer token");
   const saveTokenButton = page.getByRole("button", { name: "Load timetable" });
   await expect(tokenInput).toBeVisible();
   await expect(saveTokenButton).toBeDisabled();
   await tokenInput.fill("Bearer browser-token");
   await expect(saveTokenButton).toBeEnabled();
   expect(rosterWasRequested).toBe(false);
});

test("keeps token entry open until OSIRIS accepts the token", async ({ page }) => {
   let releaseRoster: () => void = () => undefined;
   const rosterGate = new Promise<void>((resolve) => {
      releaseRoster = resolve;
   });
   let hasToken = false;
   let rejectToken = true;

   await page.route("**/api/settings/osiris-token", async (route) => {
      if (route.request().method() === "PUT") {
         if (rejectToken) {
            await route.fulfill({ status: 401, json: { code: "AUTH_REQUIRED", error: "OSIRIS rejected the token.", retryable: false } });
            return;
         }
         hasToken = true;
         await rosterGate;
      }
      await route.fulfill({ json: { ...tokenSettings(hasToken), ...(route.request().method() === "PUT" ? { verifiedBatch: createRosterBatch(0, 5) } : {}) } });
   });
   await routeWeeks(page, async (offset, limit) => {
      await rosterGate;
      return createRosterBatch(offset, limit);
   });

   await page.goto("/");
   const tokenInput = page.getByLabel("Bearer token");
   await tokenInput.fill("Bearer rejected-token");
   await page.getByRole("button", { name: "Load timetable" }).click();

   await expect(page.getByRole("heading", { name: "Bearer token rejected" })).toBeVisible();
   await expect(tokenInput).toHaveValue("Bearer rejected-token");

   rejectToken = false;
   await tokenInput.fill("Bearer accepted-token");
   await page.getByRole("button", { name: "Load timetable" }).click();

   await expect(page.getByRole("heading", { name: "Checking bearer token" })).toBeVisible();
   releaseRoster();
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   await expect(page.getByRole("heading", { name: /Bearer token/ })).toHaveCount(0);
});

test("retries token settings instead of showing the entry form after a transient startup failure", async ({ page }) => {
   let settingsRequestCount = 0;
   await page.route("**/api/settings/osiris-token", async (route) => {
      settingsRequestCount += 1;
      if (settingsRequestCount === 1) {
         await route.fulfill({ status: 502, contentType: "text/plain", body: "Dev server is starting." });
         return;
      }

      await route.fulfill({ json: { ...tokenSettings(true), hasCustomToken: false } });
   });

   await page.goto("/");

   await expect(page.getByRole("heading", { name: "Bearer token required" })).toHaveCount(0);
   await expect(page.getByRole("button", { name: "SOURCE_TITLE_0_1" })).toBeVisible();
   expect(settingsRequestCount).toBeGreaterThan(1);
});

test("tooltips work inside preferences and do not reopen after focus restoration", async ({ page }) => {
   await page.setViewportSize({ width: 1280, height: 720 });
   await page.goto("/");

   const settingsButton = page.getByRole("button", { name: "Open settings" });
   await settingsButton.hover();
   await expect(page.locator('.control-tooltip[data-open="true"]')).toContainText("Open settings");
   await settingsButton.click();

   const defaultDaysButton = page.getByRole("region", { name: "Shown days" }).getByRole("button", { name: "Default", exact: true });
   await defaultDaysButton.hover();
   const preferencesTooltip = page.locator('.settings-dialog .control-tooltip[data-open="true"]');
   await expect(preferencesTooltip).toContainText("Show Monday through Friday");
   await expect(preferencesTooltip).toBeVisible();

   await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeHidden();
   await page.waitForTimeout(600);
   await expect(page.locator('.control-tooltip[data-open="true"]')).toHaveCount(0);
});

test("a complete short roster enables Smart preferences", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => {
      const batch = createShiftedRosterBatch(offset, limit, 0);
      batch.weeks = batch.weeks.slice(0, 1);
      return batch;
   });
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await page.getByRole("button", { name: "Open settings" }).click();
   await expect(page.getByRole("region", { name: "Grid hours" }).getByRole("button", { name: "Smart", exact: true })).toBeEnabled();
});

test("a failed first token save retains the draft and does not promise an automatic save retry", async ({ page }) => {
   let saves = 0;
   await page.route("**/api/settings/osiris-token", (route) => {
      if (route.request().method() === "PUT") {
         saves += 1;
         return route.fulfill({ status: 503, json: { error: "Unavailable", retryable: true } });
      }
      return route.fulfill({ json: tokenSettings(false) });
   });
   await page.goto("/");
   await page.getByLabel("Bearer token", { exact: true }).fill("Bearer same-token");
   await page.getByRole("button", { name: "Load timetable" }).click();
   await expect(page.getByText("Couldn't save bearer token", { exact: true })).toBeVisible();
   await expect(page.getByLabel("Bearer token", { exact: true })).toHaveValue("Bearer same-token");
   await expect(page.getByText(/loads once it's back/)).toHaveCount(0);
   await page.getByRole("button", { name: "Load timetable" }).click();
   await expect.poll(() => saves).toBe(2);
});

test("replacing a token from the cache-only previous week returns to the current roster", async ({ page }) => {
   await installCachedLastWeek(page);
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   await page.getByRole("button", { name: "Previous week", exact: true }).click();
   await expect(page.locator(".weekbar__label")).toHaveText("Last week");
   await openSettings(page, "Access");
   const settings = page.getByRole("dialog", { name: "Settings" });
   await settings.getByLabel("Bearer token").fill("Bearer replacement-from-last-week");
   await settings.getByRole("button", { name: "Save", exact: true }).click();
   await expect(settings.getByLabel("Bearer token")).toHaveValue("");
   await settings.getByRole("button", { name: "Close settings", exact: true }).click();
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
   await expect(page.locator(".grid-class").first()).toContainText("SOURCE_TITLE_0_1");
});

test("toggles and selectors follow a sideways drag", async ({ page }) => {
   await page.goto("/");
   await openSettings(page, "Timetable");
   const folding = page.getByRole("radiogroup", { name: "Agenda folding" });
   await expect(folding.getByRole("radio", { name: "Smart" })).toBeChecked();
   const single = await folding.getByRole("radio", { name: "Single" }).boundingBox();
   const all = await folding.getByRole("radio", { name: "All" }).boundingBox();
   if (!single || !all) throw new Error("Missing selector options");
   await page.mouse.move(single.x + single.width / 2, single.y + single.height / 2);
   await page.mouse.down();
   await page.mouse.move(all.x + all.width / 2, all.y + all.height / 2, { steps: 6 });
   await expect(folding.getByRole("radio", { name: "All" })).toBeChecked();
   await page.mouse.up();
   await expect(folding.getByRole("radio", { name: "All" })).toBeChecked();

   await page.getByRole("tab", { name: "Dev" }).click();
   const toggle = page.getByRole("switch", { name: "Enable devtools" });
   const before = await toggle.getAttribute("aria-checked");
   const box = await toggle.boundingBox();
   if (!box) throw new Error("Missing switch");
   const fromLeft = before === "false";
   await page.mouse.move(box.x + (fromLeft ? 8 : box.width - 8), box.y + box.height / 2);
   await page.mouse.down();
   await page.mouse.move(box.x + (fromLeft ? box.width - 8 : 8), box.y + box.height / 2, { steps: 4 });
   await page.mouse.up();
   await expect(toggle).toHaveAttribute("aria-checked", fromLeft ? "true" : "false");
});

test("a sideways swipe in settings moves between tabs", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.goto("/");
   await page.getByRole("button", { name: "Open settings" }).click();
   const tabs = page.getByRole("tab");
   const first = tabs.first();
   const second = tabs.nth(1);
   await expect(first).toHaveAttribute("aria-selected", "true");

   await swipeWeek(page, "previous", ".settings-dialog__content");
   await expect(first).toHaveAttribute("aria-selected", "true");
   await swipeWeek(page, "next", ".settings-dialog__content");
   await expect(second).toHaveAttribute("aria-selected", "true");
   await swipeWeek(page, "previous", ".settings-dialog__content");
   await expect(first).toHaveAttribute("aria-selected", "true");
});
