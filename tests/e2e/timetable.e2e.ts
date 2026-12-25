import { THEMES_BY_MODE } from "../../src/styles/themes/registry";
import { findAccessibilityProblems, findUnreadableText } from "../support/accessibility";
import { expect, test, createRosterBatch, openSettings, routeWeeks } from "../support/app";
import type { Locator, Page } from "@playwright/test";

test("manual agenda folding stays absolute when the automatic day changes", async ({ page }) => {
   await page.addInitScript(() => {
      localStorage.setItem("roster-devtools-enabled", "true");
      localStorage.setItem("roster-devtools-time-override", "2026-06-16T09:45:00+02:00");
   });
   await page.goto("/");
   await page.getByRole("button", { name: "Agenda view" }).click();
   const tuesday = page.locator('.day-group[data-day="2026-06-16"] .day-group__header');
   await expect(tuesday).toHaveAttribute("aria-expanded", "true");
   await tuesday.click();
   await expect(tuesday).toHaveAttribute("aria-expanded", "false");
   await openSettings(page, "Dev");
   await page.getByLabel("Fake date").fill("2026-06-17");
   await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeHidden();
   await expect(tuesday).toHaveAttribute("aria-expanded", "false");
});

test("defaults to agenda on mobile when no roster view was saved", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.goto("/");

   await expect(page.locator(".agenda-view")).toBeVisible();
   await expect(page.getByRole("button", { name: "Agenda view" })).toHaveAttribute("aria-pressed", "true");
});

test("toolbar controls and shortcuts invoke the same actions", async ({ page }) => {
   await page.goto("/");

   await page.getByRole("button", { name: "Agenda view" }).click();
   await expect(page.locator(".agenda-view")).toBeVisible();
   await page.keyboard.press("g");
   await expect(page.locator(".grid-shell")).toBeVisible();
   await page.keyboard.press("a");
   await expect(page.locator(".agenda-view")).toBeVisible();

   const dayHeaders = page.locator(".day-group__header");
   await page.getByRole("button", { name: "Collapse" }).click();
   await expect(page.locator('.day-group__header[aria-expanded="true"]')).toHaveCount(0);
   await page.keyboard.press("Control+1");
   await expect(page.locator('.day-group__header[aria-expanded="true"]')).toHaveCount(await dayHeaders.count());

   await page.keyboard.press("g");
   await page.getByRole("radio", { name: "30m" }).click();
   await expect(page.getByRole("radio", { name: "30m" })).toHaveAttribute("aria-checked", "true");
   await page.keyboard.press("Control+1");
   await expect(page.getByRole("radio", { name: "1h" })).toHaveAttribute("aria-checked", "true");

   await page.keyboard.press("i");
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
});

test("the one-hour phone grid fits a short screen without scrolling", async ({ page }) => {
   await page.setViewportSize({ width: 375, height: 600 });
   await page.addInitScript(() => {
      window.localStorage.setItem("roster-view-mode", "grid");
   });
   await page.goto("/");

   await expect(page.locator(".grid-shell")).toBeVisible();
   const metrics = await page.evaluate(() => {
      const frame = document.querySelector<HTMLElement>(".app-content-frame--grid");
      return {
         viewportHeight: window.visualViewport?.height ?? window.innerHeight,
         pageHeight: document.documentElement.scrollHeight,
         frameHeight: frame?.getBoundingClientRect().height ?? 0,
         rowMinimum: Number.parseFloat(frame ? getComputedStyle(frame).getPropertyValue("--grid-min-height") : "0"),
      };
   });

   expect(metrics.frameHeight).toBeLessThan(metrics.rowMinimum);
   expect(metrics.pageHeight).toBeLessThanOrEqual(Math.ceil(metrics.viewportHeight));
});

test("an empty mobile week does not make the page scroll", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);

      return { ...batch, weeks: batch.weeks.map((week) => ({ ...week, classes: [] })) };
   });
   await page.goto("/");

   await expect(page.locator(".roster-overlay-state")).toBeVisible();
   const metrics = await page.evaluate(() => ({
      viewportHeight: window.visualViewport?.height ?? window.innerHeight,
      pageHeight: document.documentElement.scrollHeight,
   }));
   expect(metrics.pageHeight).toBeLessThanOrEqual(Math.ceil(metrics.viewportHeight));
});

test("class details use location and date as context for the primary facts", async ({ page }) => {
   await page.goto("/");
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();

   const dialog = page.getByRole("dialog", { name: "Class details" });
   const glance = dialog.getByRole("region", { name: "Where and when" });
   await expect(glance).toContainText("SOURCE_ROOM");
   await expect(glance).toContainText("SOURCE_LOCATION");
   await expect(glance).toContainText("Tuesday 16 June");
   await expect(glance).toContainText("09:00 – 10:30");
   const teacher = dialog.getByRole("region", { name: "Teacher" });
   await expect(teacher).toContainText("Teacher");
   await expect(teacher).toContainText("SOURCE_TEACHER");
   await expect(glance.getByRole("region", { name: "Details" })).toContainText("SOURCE_DESCRIPTION");
   await expect(dialog.getByRole("heading", { name: "Details" })).toHaveCount(0);
});

test("changed class details keep old and current room and time values together", async ({ page }) => {
   await page.addInitScript(() => {
      window.localStorage.setItem("roster-devtools-enabled", "true");
      window.localStorage.setItem("roster-devtools-status-preview", "changed");
   });
   await page.goto("/");
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();

   const dialog = page.getByRole("dialog", { name: "Class details" });
   const status = dialog.locator(".class-panel__status--changed");
   await expect(status).toContainText("changed");
   await expect(status.locator(".fa-pen")).toBeVisible();
   const place = dialog.locator(".class-panel__place");
   await expect(place.locator("s")).toHaveText("A101");
   await expect(place.locator("strong")).toHaveText("SOURCE_ROOM");
   const time = dialog.locator(".class-panel__time-value");
   await expect(time.locator("s")).toHaveText("08:30 – 10:00");
   await expect(time.locator("strong")).toHaveText("09:00 – 10:30");
});

test("a removed location is not presented as changing into the Room fallback label", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);

      return {
         ...batch,
         weeks: batch.weeks.map((week) => ({
            ...week,
            classes: week.classes.map((schoolClass, index) =>
               index === 0
                  ? {
                       ...schoolClass,
                       location: "",
                       status: "changed",
                       previous: { ...schoolClass, location: "LMSA923", status: "scheduled" },
                    }
                  : schoolClass
            ),
         })),
      };
   });
   await page.goto("/");
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();

   const context = page.getByRole("dialog", { name: "Class details" }).locator(".class-panel__place .class-panel__glance-context");
   await expect(context.locator("s")).toHaveText("LMSA923");
   await expect(context.locator("strong")).toHaveText("Not set");
   await expect(context).not.toContainText("Room");
});

test("a long teacher change stays clear of its label", async ({ page }) => {
   await page.setViewportSize({ width: 393, height: 852 });
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      batch.weeks.forEach((week) => {
         const first = week.classes[0];
         if (!first) return;
         const teacher = "Prof. dr. A. van den Berg-Hoogenboom";
         Object.assign(first, { status: "changed", teacher: "J. de Vries, M. Bakker, K. Visser", previous: { ...first, status: "scheduled", teacher } });
      });
      return batch;
   });
   await page.goto("/");
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();
   const row = page.getByRole("region", { name: "Teacher" });
   const label = await row.getByText("Teacher", { exact: true }).boundingBox();
   const value = await row.locator(".class-panel__change-values").boundingBox();
   expect(value?.x).toBeGreaterThanOrEqual((label?.x ?? Infinity) + (label?.width ?? 0));
});

test("cancelled class details strike through place, date and time", async ({ page }) => {
   await page.addInitScript(() => {
      window.localStorage.setItem("roster-devtools-enabled", "true");
      window.localStorage.setItem("roster-devtools-status-preview", "cancelled");
   });
   await page.goto("/");
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();

   const dialog = page.getByRole("dialog", { name: "Class details" });
   const status = dialog.locator(".class-panel__status--cancelled");
   await expect(status).toContainText("cancelled");
   await expect(status.locator(".fa-trash-can")).toBeVisible();
   const cancelledPlaceValues = dialog.locator(".class-panel__place .class-panel__cancelled-value");
   await expect(cancelledPlaceValues).toHaveCount(2);
   await expect(cancelledPlaceValues.nth(0)).toHaveText("SOURCE_LOCATION");
   await expect(cancelledPlaceValues.nth(1)).toHaveText("SOURCE_ROOM");
   const cancelledValues = dialog.locator(".class-panel__time .class-panel__cancelled-value");
   await expect(cancelledValues).toHaveCount(2);
   await expect(cancelledValues.nth(0)).toHaveText("Tuesday 16 June");
   await expect(cancelledValues.nth(1)).toHaveText("09:00 – 10:30");
});

test("collapsed agenda days remove hidden classes from keyboard navigation", async ({ page }) => {
   await page.goto("/");
   await page.getByRole("button", { name: "Agenda view" }).click();
   const currentDay = page.locator(".day-group").filter({ hasText: "SOURCE_TITLE_0_1" });
   const currentDayHeader = currentDay.locator(".day-group__header");
   await currentDayHeader.click();

   const collapsedBody = currentDay.locator(".day-group__body");
   await expect(collapsedBody).toHaveAttribute("aria-hidden", "true");
   await expect(collapsedBody).toHaveAttribute("inert", "");
});

test("time indicators are visible and positioned for the fixed current time", async ({ page }) => {
   await page.goto("/");

   await page.getByRole("button", { name: "Agenda view" }).click();
   const agendaIndicator = page.locator(".agenda-current-indicator");
   await expect(agendaIndicator).toBeVisible();
   await expect(agendaIndicator).toHaveAttribute("data-visible", "true");
   await expect(agendaIndicator.locator(".agenda-current-indicator__progress")).toHaveCSS("height", /1[0-9]|2[0-9]|3[0-9]|4[0-9]|5[0-9]/);

   await page.getByRole("button", { name: "Grid view" }).click();
   const gridNowLine = page.locator(".grid-now-line");
   await expect(gridNowLine).toBeVisible();

   const top = await gridNowLine.evaluate((element) => Number.parseFloat((element as HTMLElement).style.top));
   expect(top).toBeGreaterThan(17);
   expect(top).toBeLessThan(18);
});

test("timeline zoom supports radio-group arrow navigation", async ({ page }) => {
   await page.goto("/");
   const hourZoom = page.getByRole("radio", { name: "1h" });
   const halfHourZoom = page.getByRole("radio", { name: "30m" });
   await hourZoom.focus();
   await page.keyboard.press("ArrowRight");

   await expect(halfHourZoom).toBeFocused();
   await expect(halfHourZoom).toHaveAttribute("aria-checked", "true");
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
});

test("schoolClass dialogs isolate the app and lock mobile page scrolling", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 500 });
   await page.goto("/");
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();
   await expect(page.getByRole("dialog")).toBeVisible();
   await expect(page.locator("#app")).toHaveAttribute("inert", "");
   await expect(page.locator("#app")).toHaveAttribute("aria-hidden", "true");

   const initialScrollY = await page.evaluate(() => window.scrollY);
   await page.mouse.move(380, 250);
   await page.mouse.wheel(0, 800);
   await page.waitForTimeout(100);
   expect(await page.evaluate(() => window.scrollY)).toBe(initialScrollY);

   // Phones have no X on sheets, so this taps the backdrop above the sheet.
   await expect(page.getByRole("dialog").getByRole("button", { name: "Close class details" })).toHaveCount(0);
   await page.getByRole("button", { name: "Close class details" }).click({ position: { x: 20, y: 20 } });
   await expect(page.getByRole("dialog")).toBeHidden();
   await expect(page.locator("#app")).not.toHaveAttribute("inert", "");
   await expect(page.locator("#app")).toHaveAttribute("aria-hidden", "false");
});

test("grid classes expose day, time, teacher, and place in their accessible names", async ({ page }) => {
   await page.goto("/");
   await expect(page.getByRole("region", { name: "Weekly timetable grid" })).toBeVisible();
   await expect(
      page.getByRole("button", {
         name: /SOURCE_TITLE_0_1, SOURCE_SUBJECT_0_1, Tuesday 16 June, 09:00-10:30, SOURCE_TEACHER, SOURCE_ROOM/,
      })
   ).toBeVisible();
});

test("phone grid cards keep the title largest and never slice a detail line", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => window.localStorage.setItem("roster-view-mode", "grid"));
   await page.goto("/");
   await expect(page.locator(".grid-class__where").first()).toBeVisible();

   const problems = await page.locator(".grid-class").evaluateAll((cards) =>
      cards.flatMap((card) => {
         const bounds = card.getBoundingClientRect();
         const titleSize = Number.parseFloat(getComputedStyle(card.querySelector("strong") ?? card).fontSize);
         const lines = [...card.querySelectorAll(".grid-class__where, .grid-class__teacher, .grid-class__extra")];
         return lines
            .filter((line) => {
               const box = line.getBoundingClientRect();
               const shown = box.width > 0 && box.left < bounds.right;
               return shown && (box.bottom > bounds.bottom || Number.parseFloat(getComputedStyle(line).fontSize) >= titleSize);
            })
            .map((line) => `${card.getAttribute("aria-label") ?? ""}: ${line.className}`);
      })
   );

   expect(problems).toEqual([]);
});

test("core timetable and dialog surfaces pass automated accessibility checks", async ({ page }) => {
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto("/");
   await expect(page.locator(".next-up__handle")).toBeVisible();
   expect(await findAccessibilityProblems(page, "html")).toEqual([]);

   await page.getByRole("button", { name: "Open settings" }).click();
   for (const tab of await page.getByRole("tab").all()) {
      await tab.click();
      expect(await findAccessibilityProblems(page, ".settings-dialog")).toEqual([]);
   }
});

test("the next-up handle stays above its open card on a phone", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.goto("/");

   const handle = page.locator(".next-up__handle");
   const card = page.locator(".next-up__card");
   await expect(handle.locator(".next-up__lead")).toHaveText("Now");
   await handle.click();
   await expect(card).toBeVisible();
   await expect(card.locator(".next-up__lead")).toHaveText("Ends 10:30");

   await expect
      .poll(async () => {
         const handleBox = await handle.boundingBox();
         const cardBox = await card.boundingBox();
         return handleBox && cardBox ? cardBox.y - (handleBox.y + handleBox.height) : -1;
      })
      .toBeGreaterThan(0);

   // Hovering waits for the opening slide to finish, so the press lands on the card.
   await card.hover();
   const cardBox = await card.boundingBox();
   if (!cardBox) throw new Error("Expected the open next-up card to have a bounding box.");
   await page.mouse.down();
   await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2 + 65);
   await expect(handle).toHaveCSS("opacity", "1");
   await expect.poll(async () => Number(await card.evaluate((element) => getComputedStyle(element).opacity))).toBeLessThan(0.75);
   await page.mouse.up();
});

test("a long room name leaves the start time readable and wraps instead of running off the card", async ({ page }) => {
   const room = "Hoofdgebouw vleugel C, verdieping 2, praktijklokaal 2.20";
   await page.setViewportSize({ width: 393, height: 852 });
   await page.addInitScript(() => localStorage.setItem("roster-next-up-open", "true"));
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      batch.weeks.forEach((week) => week.classes.forEach((schoolClass) => (schoolClass.room = room)));
      return batch;
   });
   await page.goto("/");
   const card = page.locator(".next-up__card");
   await expect(card).toHaveAttribute("data-open", "true");
   const isCutOff = (selector: string) => page.locator(selector).evaluate((element) => element.scrollWidth > element.clientWidth);
   expect(await isCutOff(".next-up__card .next-up__lead")).toBe(false);
   expect(await isCutOff(".next-up__card")).toBe(false);
   expect(await isCutOff(".next-up__handle")).toBe(false);
});

test("next-up cancellation and lost capture discard the gesture without activating", async ({ page }) => {
   await page.goto("/");
   const handle = page.locator(".next-up__handle");
   await expect(handle).toHaveAttribute("aria-expanded", "false");
   await page.evaluate(() => {
      const target = document.querySelector(".next-up__handle");
      if (!(target instanceof HTMLElement)) throw new Error("Missing next-up handle");
      target.setPointerCapture = () => undefined;
      target.releasePointerCapture = () => undefined;
   });
   await handle.dispatchEvent("pointerdown", { pointerId: 1, clientY: 300 });
   await handle.dispatchEvent("pointercancel", { pointerId: 1 });
   await expect(handle).toHaveAttribute("aria-expanded", "false");
   await handle.dispatchEvent("pointerdown", { pointerId: 2, clientY: 300 });
   await handle.dispatchEvent("pointermove", { pointerId: 2, clientY: 220 });
   await expect(page.locator(".next-up")).toHaveAttribute("data-dragging", "true");
   await handle.dispatchEvent("lostpointercapture", { pointerId: 2 });
   await expect(page.locator(".next-up")).toHaveAttribute("data-dragging", "false");
   await expect(handle).toHaveAttribute("aria-expanded", "false");
   await handle.focus();
   await page.keyboard.press("Enter");
   await expect(handle).toHaveAttribute("aria-expanded", "true");
});

test("unused browser shortcuts and composing or handled keys remain unclaimed", async ({ page }) => {
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   expect(
      await page.evaluate(() => {
         const events = [
            new KeyboardEvent("keydown", { key: "9", ctrlKey: true, cancelable: true }),
            new KeyboardEvent("keydown", { key: "ArrowRight", isComposing: true, cancelable: true }),
            new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }),
         ];
         events[2]?.preventDefault();
         return events.map((event) => {
            window.dispatchEvent(event);
            return event.defaultPrevented;
         });
      })
   ).toEqual([false, false, true]);
   await expect(page.locator(".weekbar__label")).toHaveText("This week");
});

test("the desktop app fills the viewport", async ({ page }) => {
   await page.setViewportSize({ width: 1280, height: 720 });
   await page.goto("/");

   await expect
      .poll(() =>
         page.evaluate(() => {
            const appHeight = document.querySelector("#app")?.getBoundingClientRect().height ?? 0;
            return Math.abs(appHeight - window.innerHeight);
         })
      )
      .toBeLessThanOrEqual(1);
   await expect
      .poll(() =>
         page.evaluate(() => {
            const app = document.querySelector("#app");
            const frame = document.querySelector(".app-content-frame");
            if (!app || !frame) return null;
            const appRect = app.getBoundingClientRect();
            const frameRect = frame.getBoundingClientRect();
            return Math.round(appRect.bottom - frameRect.bottom);
         })
      )
      .toBe(20);

   await page.getByRole("radio", { name: "30m" }).click();
   await expect.poll(() => page.locator("#app").evaluate((app) => app.getBoundingClientRect().height)).toBeGreaterThan(720);
});

test("overlapping and cancelled agenda classes do not invent a break or hide status", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      const week = batch.weeks[0];
      const first = week?.classes[0];
      if (week && first)
         week.classes = [
            { ...first, end: first.end.replace("10:30", "12:00") },
            {
               ...first,
               id: first.id + "short",
               title: "Short overlap",
               start: first.start.replace("09:00", "09:30"),
               end: first.end.replace("10:30", "10:00"),
            },
            {
               ...first,
               id: first.id + "third",
               title: "Third overlap",
               start: first.start.replace("09:00", "11:00"),
               end: first.end.replace("10:30", "11:30"),
            },
            { ...first, id: first.id + "cancelled", title: "Cancelled example", status: "cancelled" },
         ];
      return batch;
   });
   await page.goto("/");
   await expect(page.getByRole("button", { name: /Cancelled.*Cancelled example/ })).toBeVisible();
   await expect(page.locator(".agenda-breaktime")).toHaveCount(0);
   await expect(page.locator('.day-group[data-day="2026-06-16"] .day-group__meta')).toContainText("3 classes");
});

test("status rows expose readable text in both views across themes", async ({ page, browserName }) => {
   test.skip(browserName !== "chromium", "Computed contrast is deterministic in one browser.");
   await page.emulateMedia({ reducedMotion: "reduce" });
   await routeWeeks(page, (offset, limit) => {
      const batch = createRosterBatch(offset, limit);
      batch.weeks.forEach((week) => {
         const first = week.classes[0];
         if (first) first.status = "cancelled";
         const second = week.classes[1];
         if (second) Object.assign(second, { status: "changed", previous: { ...second, status: "scheduled", room: "OLD_ROOM" } });
      });
      return batch;
   });
   await page.goto("/");
   await expect(page.locator(".grid-class.status-cancelled")).toBeVisible();
   const themes = [...THEMES_BY_MODE.dark, ...THEMES_BY_MODE.light];
   expect(await findUnreadableText(page, ".grid-shell", themes)).toEqual([]);
   await page.getByRole("button", { name: "Agenda view", exact: true }).click();
   await expect(page.locator(".agenda-class.status-cancelled")).toBeVisible();
   expect(await findUnreadableText(page, ".agenda-view", themes)).toEqual([]);
   await page.addInitScript(() => localStorage.setItem("test-clock", "2026-06-16T11:30:00+02:00"));
   await page.reload();
   const handle = page.locator('.next-up__handle[data-phase="now"][data-status="changed"]');
   const colorOf = (selector: string) => handle.locator(selector).evaluate((element) => getComputedStyle(element).color);
   await expect(handle).toContainText("Now");
   // Axe skips text in exactly its background's color, so compare it with the room next to it.
   expect(await colorOf(".next-up__lead")).toBe(await colorOf(".next-up__destination"));
});

/** Firefox drops the initial about:blank from history, so back needs a real page to land on. */
async function openAfterPreviousPage(page: Page) {
   await page.goto("/favicon.svg");
   await page.goto("/");
}

test("the browser back button closes overlays and UI closes hand the history back", async ({ page }) => {
   await openAfterPreviousPage(page);
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   const baseHistoryLength = await page.evaluate(() => history.length);

   // Opening an overlay claims one history entry, and back spends it on closing the drawer.
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();
   const drawer = page.getByRole("dialog", { name: "Class details" });
   await expect(drawer).toBeVisible();
   await expect.poll(() => page.evaluate(() => history.length)).toBe(baseHistoryLength + 1);

   await page.goBack();
   await expect(drawer).toBeHidden();
   await expect(page.locator(".weekbar__label")).toHaveText("This week");

   // Stacked dialogs close one per back press, newest first.
   await openSettings(page, "Access");
   const settings = page.getByRole("dialog", { name: "Settings" });
   await expect(settings).toBeVisible();
   await settings.getByRole("region", { name: "OSIRIS access" }).getByRole("button", { name: "Remove" }).click();
   const confirmation = page.getByRole("alertdialog", { name: "Remove bearer token?" });
   await expect(confirmation).toBeVisible();
   await expect.poll(() => page.evaluate(() => history.length)).toBe(baseHistoryLength + 2);

   await page.goBack();
   await expect(confirmation).toBeHidden();
   await expect(settings).toBeVisible();

   await page.goBack();
   await expect(settings).toBeHidden();
   await expect(page.locator(".weekbar__label")).toHaveText("This week");

   // Closing through the UI must give its entry back too, so the next back leaves the page.
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();
   await expect(drawer).toBeVisible();
   await drawer.getByRole("button", { name: "Close class details" }).click();
   await expect(drawer).toBeHidden();
   // The panel hands its entry back with an asynchronous history.back() after unmounting. Pressing
   // back before that traversal lands would race it, so wait until the overlay entry is gone.
   await expect.poll(() => page.evaluate(() => (history.state as Record<string, unknown> | null)?.["betterOsirisOverlay"] ?? null)).toBeNull();
   await page.goBack();
   await expect(page).toHaveURL("/favicon.svg");
});

test("a reload with an overlay open does not swallow the next back press", async ({ page }) => {
   await openAfterPreviousPage(page);
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await page.getByRole("button", { name: /SOURCE_TITLE_0_1/ }).click();
   await expect(page.getByRole("dialog", { name: "Class details" })).toBeVisible();

   // WebKit reports a request cut off by navigation as a page error.
   await page.waitForLoadState("networkidle");
   await page.reload();
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await page.waitForLoadState("networkidle");

   // Startup handed the dead overlay entry back, so back immediately leaves the page again.
   await page.goBack();
   await expect(page).toHaveURL("/favicon.svg");
});

test("reopening an overlay before its history entry is handed back keeps it open", async ({ page }) => {
   await page.addInitScript(() => {
      const back = history.back.bind(history);
      history.back = () => void setTimeout(back, 500);
      // Marked well after the traversal, so a panel it closes has finished closing.
      window.addEventListener("popstate", () => setTimeout(() => (document.documentElement.dataset["handedBack"] = "true"), 500));
   });
   await openAfterPreviousPage(page);
   const lesson = page.getByRole("button", { name: /SOURCE_TITLE_0_1/ });
   const drawer = page.getByRole("dialog", { name: "Class details" });

   await lesson.click();
   await drawer.getByRole("button", { name: "Close class details" }).click();
   await expect(drawer).toBeHidden();
   await lesson.click();
   await expect(drawer).toBeVisible();
   await expect(page.locator("html")).toHaveAttribute("data-handed-back", "true");
   await expect(drawer).toBeVisible();

   await page.goBack();
   await expect(drawer).toBeHidden();
   await page.goBack();
   await expect(page).toHaveURL("/favicon.svg");
});

test("a panel's late initial focus leaves an already focused field alone", async ({ page }) => {
   await page.goto("/");
   await expect(page.getByRole("heading", { name: /Week 25:/ })).toBeVisible();
   await page.evaluate(() => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => window.setTimeout(() => frame(callback), 500);
   });
   await openSettings(page, "Access");
   const input = page.getByRole("dialog", { name: "Settings" }).getByLabel("Bearer token");
   await input.focus();
   // Outlasts the delayed frame that used to move focus to the close button.
   await page.waitForTimeout(800);
   await expect(input).toBeFocused();
});

test("a phone sheet follows a downward drag, settles back from a short one and closes from a long one", async ({ page }) => {
   await page.setViewportSize({ width: 390, height: 844 });
   await page.addInitScript(() => window.localStorage.setItem("roster-view-mode", "grid"));
   await page.goto("/");
   await page.locator(".grid-class").first().click();
   const dialog = page.getByRole("dialog", { name: "Class details" });
   await expect(dialog).toBeVisible();

   // Moves the finger through `path`, one point every 40 ms, and returns the sheet offset before release.
   const drag = (path: number[]) =>
      page.locator(".class-panel__header").evaluate(async (header, path) => {
         const sheet = header.closest<HTMLElement>(".overlay-panel__surface");
         const fire = (type: string, clientY: number) => {
            const event = new Event(type, { bubbles: true, cancelable: true });
            const touch = { identifier: 1, target: header, clientX: 200, clientY };
            Object.defineProperty(event, type === "touchend" ? "changedTouches" : "touches", { value: [touch] });
            if (type === "touchend") Object.defineProperty(event, "touches", { value: [] });
            header.dispatchEvent(event);
         };
         fire("touchstart", 200);
         for (const offset of path) {
            await new Promise((resolve) => setTimeout(resolve, 40));
            fire("touchmove", 200 + offset);
         }
         const followed = sheet?.style.translate ?? "";
         fire("touchend", 200 + (path.at(-1) ?? 0));
         return followed;
      }, path);
   const settled = () => expect.poll(() => dialog.evaluate((element) => element.style.translate)).toBe("");

   expect(await drag([10, 20])).toBe("0px 20px");
   await expect(dialog).toBeVisible();
   await settled();

   // Far down but heading back up stays open.
   await drag([120, 260, 340, 320, 290]);
   await expect(dialog).toBeVisible();
   await settled();

   // Pulling up stretches a little and springs back.
   const stretched = await drag([-40, -120, -200]);
   expect(Number.parseFloat(stretched.split(" ")[1] ?? "0")).toBeGreaterThan(-80);
   await settled();

   await drag([100, 250, 400]);
   await expect(dialog).toHaveCount(0);
});

test("wide screens open panels next to the timetable and class details next to the class", async ({ page }) => {
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.setViewportSize({ width: 1440, height: 900 });
   await page.goto("/");
   const grid = page.locator(".grid-shell");
   const label = page.locator(".weekbar__label");
   const leftOf = async (locator: Locator) => (await locator.boundingBox())?.x ?? Number.NaN;
   const rightOf = async (locator: Locator) => {
      const box = await locator.boundingBox();
      return box ? box.x + box.width : Number.NaN;
   };

   for (const [key, name] of [
      ["i", "Settings"],
      ["Shift+?", "Keyboard shortcuts"],
      ["f", "Weeks and search"],
   ] as const) {
      await expect(grid).toBeVisible();
      await page.keyboard.press(key);
      const panel = page.getByRole("dialog", { name });
      await expect(panel).toBeVisible();
      await expect.poll(async () => (await rightOf(grid)) <= (await leftOf(panel))).toBe(true);
      if (name === "Weeks and search") {
         await panel.getByRole("button", { name: /^Next week/ }).click();
         await expect(label).toHaveText("Next week");
         await expect(panel).toBeVisible();
      }
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
   }

   const schoolClass = page.locator(".grid-class").first();
   await schoolClass.click();
   const drawer = page.getByRole("dialog", { name: "Class details" });
   await expect.poll(async () => Math.round((await leftOf(drawer)) - (await rightOf(schoolClass)))).toBe(10);
});
