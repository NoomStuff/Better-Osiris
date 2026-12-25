import { normalizeWeeksResponse } from "../../api/_lib/osirisRosterNormalizer";
import { parseOsirisRosterResponse } from "../../api/_lib/osirisSchema";
import { shiftCalendarDate } from "../../shared/calendar";
import { createRosterBatch, expect, routeWeeks, test, WEEK_START_ISO } from "../support/app";

const createRow = (id: string, title: string, day: string, start: string, end: string) => ({
   id_rooster: id,
   datum: day,
   onderwerp: title,
   tijd_vanaf: start,
   tijd_tm: end,
   locatie: "A1",
   docenten: [{ naam: "Teacher" }],
});
type Row = Record<keyof ReturnType<typeof createRow>, unknown>;

/** Sends made-up OSIRIS rows through the code the server runs. */
function createBatch(offset: number, limit: number, edit: (rows: Row[], weekOffset: number) => unknown[]) {
   const items = Array.from({ length: limit }, (_, index) => {
      const week = offset + index;
      const start = shiftCalendarDate(WEEK_START_ISO, week * 7);
      const tuesday = shiftCalendarDate(start, 1);
      const rows = [createRow(`maths-${week}`, "Maths", tuesday, "09:00", "10:30"), createRow(`physics-${week}`, "Physics", tuesday, "11:00", "12:00")];
      return { startdatum: start, dagen: [{ datum: tuesday, rooster: edit(rows, week) }] };
   });
   return { ...createRosterBatch(offset, limit), weeks: normalizeWeeksResponse(parseOsirisRosterResponse({ offset, items }), offset, limit) };
}

test("one unreadable class only affects its own week, which names what is missing", async ({ page }) => {
   await routeWeeks(page, (offset, limit) =>
      createBatch(offset, limit, ([maths, physics], week) => {
         const broken = { ...maths, tijd_tm: "08:00" };
         return week === 0 ? [broken, physics] : week === 1 ? [broken] : [maths, physics];
      })
   );
   await page.goto("/");
   await expect(page.locator(".grid-class")).toHaveCount(1);
   await expect(page.locator(".warning-banner")).toHaveText("Can't show Maths on Tuesday. Check OSIRIS.");

   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await expect(page.getByRole("heading", { name: "Classes missing" })).toBeVisible();

   await page.getByRole("button", { name: "Next week", exact: true }).click();
   await expect(page.locator(".grid-class")).toHaveCount(2);
   await expect(page.locator(".warning-banner")).toHaveCount(0);

   await page.getByRole("button", { name: "Weeks and search" }).click();
   await expect(page.locator(".weeks-ahead__week").nth(1)).toContainText("1 class");
});

test("an update with an unreadable class keeps the saved one, and a broken update changes nothing", async ({ page }) => {
   let update: "good" | "unreadable" | "broken" = "good";
   await routeWeeks(page, (offset, limit) => {
      if (update === "broken") return { status: 502, json: { error: "OSIRIS returned a non-JSON roster response.", code: "UPSTREAM_INVALID_RESPONSE" } };
      return createBatch(offset, limit, ([maths, physics]) =>
         update === "good"
            ? [maths, physics]
            : [
                 { ...maths, tijd_vanaf: null },
                 { ...physics, locatie: "B2", status: {} },
              ]
      );
   });
   await page.goto("/");
   await expect(page.locator(".grid-class")).toHaveCount(2);

   const banner = page.locator(".warning-banner");
   const expectUncertainWeek = async () => {
      await expect(banner).toHaveText("Maths on Tuesday at 09:00 and Physics on Tuesday at 11:00 may have changed or been cancelled. Check OSIRIS.");
      await expect(page.locator(".grid-class")).toHaveCount(2);
      await expect(page.locator(".grid-class.status-cancelled")).toHaveCount(0);
      await expect(page.locator(".grid-class", { hasText: "Physics" })).toContainText("B2");
   };
   update = "unreadable";
   await page.evaluate(() => window.dispatchEvent(new Event("online")));
   await expectUncertainWeek();

   update = "broken";
   const failed = page.waitForResponse((response) => response.status() === 502);
   await page.reload();
   await failed;
   await expectUncertainWeek();
});
