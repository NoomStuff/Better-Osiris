import type { Page } from "@playwright/test";
import { FIXED_NOW_ISO, createRosterBatch, expect, routeWeeks, test } from "../support/app";

test.skip(({ browserName }) => browserName === "firefox", "Firefox cannot emulate a phone");
test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

/** Visible controls that stop answering within 21px above or below their centre, which leaves less than 43px to hit. */
const findSmallTargets = (page: Page) =>
   page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("button, a[href]")]
         .filter((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            const answers = (offset: number) => element.contains(document.elementFromPoint(x + width / 2, y + height / 2 + offset));
            return width > 0 && answers(0) && !(answers(-21) && answers(21));
         })
         .map((element) => element.getAttribute("aria-label") ?? element.innerText)
   );

test("every control is tall enough for a finger", async ({ page }) => {
   await page.goto("/");
   await expect(page.locator(".next-up__handle")).toBeVisible();
   await expect.poll(() => findSmallTargets(page)).toEqual([]);
   await page.getByRole("button", { name: "Open settings" }).tap();
   await expect.poll(() => findSmallTargets(page)).toEqual([]);
});

test("a tapped control does not stay lit as if it were selected", async ({ page }) => {
   await page.goto("/");
   const settings = page.getByRole("button", { name: "Open settings" });
   const surface = settings.locator(".icon-button__surface");
   const resting = await surface.evaluate((element) => getComputedStyle(element).backgroundColor);
   await settings.tap();
   await expect(page.getByRole("dialog")).toBeVisible();
   await page.goBack();
   await expect(page.getByRole("dialog")).toBeHidden();
   await expect(surface).toHaveCSS("background-color", resting);
});

test("enlarged text keeps every toolbar control on screen", async ({ page }) => {
   await page.setViewportSize({ width: 262, height: 568 });
   await page.goto("/");
   for (const button of await page.locator(".mobile-bottom-bar button").all()) await expect(button).toBeInViewport({ ratio: 1 });
});

test("a slow update shows how old the saved timetable is", async ({ page }) => {
   await routeWeeks(page, (offset, limit) => ({ ...createRosterBatch(offset, limit), fetchedAt: Date.parse(FIXED_NOW_ISO) }));
   await page.goto("/");
   await expect(page.locator(".agenda-class").first()).toBeVisible();
   await routeWeeks(page, () => new Promise<ReturnType<typeof createRosterBatch>>(() => undefined));
   await page.addInitScript(() => localStorage.setItem("test-clock", "2026-06-16T11:45:00+02:00"));
   await page.reload();
   await expect(page.locator(".agenda-class").first()).toBeVisible();
   await expect(page.locator(".pull-to-refresh")).toHaveText("Saved 09:45");
   await expect(page.locator(".warning-banner")).toHaveCount(0);
});
