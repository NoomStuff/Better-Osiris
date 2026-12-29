import { expect, test, openSettings } from "../support/app";
import type { Locator, Page } from "@playwright/test";

const SHRINKING_BUTTONS: { name: string; open: (page: Page) => Promise<void>; locate: (page: Page) => Locator }[] = [
   { name: "grid class", open: (page) => openView(page, "Grid view"), locate: (page) => page.locator(".grid-class").first() },
   { name: "week title", open: (page) => openView(page, "Grid view"), locate: (page) => page.locator(".weekbar__content") },
   { name: "zoom option", open: (page) => openView(page, "Grid view"), locate: (page) => page.getByRole("radio", { name: "30m" }) },
   {
      name: "agenda class",
      open: (page) => openView(page, "Agenda view"),
      locate: (page) => page.locator('.day-group[data-expanded="true"] .agenda-class').first(),
   },
   { name: "settings tab", open: (page) => openSettings(page, "Alerts"), locate: (page) => page.getByRole("tab", { name: "Theme" }) },
   { name: "number step", open: (page) => openSettings(page, "Alerts"), locate: (page) => page.locator(".number-field__step").first() },
];

for (const { name, open, locate } of SHRINKING_BUTTONS) {
   test(`a press at the edge of a shrinking ${name} still clicks`, async ({ page }) => {
      await page.goto("/");
      await open(page);
      await expectEdgesToClick(page, locate(page));
   });
}

async function openView(page: Page, name: "Grid view" | "Agenda view") {
   await page.getByRole("button", { name }).click();
}

async function expectEdgesToClick(page: Page, button: Locator) {
   await page.mouse.move(0, 0);
   await expect(button).toBeVisible();
   await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity)
   );
   const box = await button.boundingBox();
   if (!box) throw new Error("The button is not visible");
   const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
   const edges = {
      left: { x: box.x + 1, y: middle.y },
      right: { x: box.x + box.width - 1, y: middle.y },
      top: { x: middle.x, y: box.y + 1 },
      bottom: { x: middle.x, y: box.y + box.height - 1 },
   };

   const missed: string[] = [];
   for (const [edge, { x, y }] of Object.entries(edges)) {
      // The bounce shrinks furthest early on, so release both there and once it has settled.
      for (const holdMs of [60, 300]) {
         await button.evaluate((element) => {
            element.removeAttribute("data-test-clicked");
            const swallowClick = (event: Event) => {
               event.stopPropagation();
               if (event.target instanceof Node && element.contains(event.target)) element.setAttribute("data-test-clicked", "");
            };
            window.addEventListener("click", swallowClick, { capture: true, once: true });
            window.addEventListener("pointerup", () => setTimeout(() => window.removeEventListener("click", swallowClick, true), 50), { once: true });
         });
         await page.mouse.move(x, y);
         await page.mouse.down();
         await page.waitForTimeout(holdMs);
         await page.mouse.up();
         await page.waitForTimeout(100);
         if ((await button.getAttribute("data-test-clicked")) === null) missed.push(`${edge} after ${holdMs}ms`);
      }
   }
   expect(missed).toEqual([]);
}
