import { THEMES_BY_MODE } from "../../src/styles/themes/registry";
import { findUnreadableText } from "../support/accessibility";
import { expect, test, openSettings } from "../support/app";

test("the theme and view follow the device until they are chosen", async ({ page }) => {
   await page.emulateMedia({ colorScheme: "light" });
   await page.goto("/");

   await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
   await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "hsl(231 26% 92%)");
   await expect(page.locator(".grid-shell")).toBeVisible();

   await page.emulateMedia({ colorScheme: "dark" });
   await page.setViewportSize({ width: 390, height: 844 });
   await page.reload();
   await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
   await expect(page.locator(".agenda-view")).toBeVisible();

   await page.getByRole("button", { name: "Grid view" }).click();
   await openSettings(page, "Theme");
   await page.getByRole("radio", { name: "Light", exact: true }).click();
   await page.getByRole("button", { name: "Light", exact: true }).click();
   await page.reload();
   await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
   await expect(page.locator(".grid-shell")).toBeVisible();
});

test("the theme picker starts on the saved theme category and remembers the last browsed tab", async ({ page }) => {
   await page.addInitScript(() => localStorage.setItem("roster-theme", "light"));
   await page.goto("/");
   await openSettings(page, "Theme");
   await expect(page.getByRole("radio", { name: "Light", exact: true })).toHaveAttribute("aria-checked", "true");
   await expect(page.getByRole("button", { name: "Light", exact: true })).toBeVisible();
   await page.getByRole("radio", { name: "Dark", exact: true }).click();

   await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
   await page.getByRole("button", { name: "Open settings" }).click();

   await expect(page.getByRole("radio", { name: "Dark", exact: true })).toHaveAttribute("aria-checked", "true");
   await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
   await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close settings" }).click();
   await expect(page.getByRole("dialog", { name: "Settings" })).toBeHidden();
   await page.emulateMedia({ colorScheme: "light" });
   await page.getByRole("button", { name: "Open settings" }).click();
   await expect(page.getByRole("radio", { name: "Dark", exact: true })).toHaveAttribute("aria-checked", "true");
});

test("every theme is in view without sideways scrolling on any screen", async ({ page }) => {
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto("/");
   await openSettings(page, "Theme");
   const content = page.locator(".settings-dialog__content");

   for (const width of [320, 700, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const [mode, themes] of [
         ["Dark", THEMES_BY_MODE.dark],
         ["Light", THEMES_BY_MODE.light],
      ] as const) {
         await page.getByRole("radio", { name: mode, exact: true }).click();
         for (const theme of themes) await expect(page.getByRole("button", { name: theme.label, exact: true })).toBeInViewport({ ratio: 1 });
         expect(await content.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      }
   }
});

test("theme swatches stay independent of the active palette", async ({ page }) => {
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto("/");
   await openSettings(page, "Theme");

   for (const [mode, themes] of Object.entries(THEMES_BY_MODE)) {
      await page.getByRole("radio", { name: mode === "dark" ? "Dark" : "Light", exact: true }).click();
      const palettes = await page.locator(".theme-picker__swatch").evaluateAll(
         (swatches, ids) => {
            const root = document.documentElement;
            const active = root.dataset["theme"] ?? "";
            const palettes = [active, ...ids].map((id) => {
               root.dataset["theme"] = id;
               return swatches.map((swatch) => {
                  const { backgroundColor, color } = getComputedStyle(swatch);
                  return `${backgroundColor} ${color}`;
               });
            });
            root.dataset["theme"] = active;
            return palettes;
         },
         themes.map((theme) => theme.id)
      );
      for (const palette of palettes) expect(palette).toEqual(palettes[0]);
   }
});

test("every theme keeps settings text readable", async ({ page, browserName }) => {
   test.skip(browserName !== "chromium", "One browser is enough for deterministic computed-color checks.");
   test.slow();
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto("/");
   await openSettings(page, "Theme");
   const themes = [...THEMES_BY_MODE.dark, ...THEMES_BY_MODE.light];

   await page.getByRole("radio", { name: "Light", exact: true }).click();
   expect(await findUnreadableText(page, ".settings-dialog", themes)).toEqual([]);
   await page.getByRole("radio", { name: "Dark", exact: true }).click();
   for (const tab of await page.getByRole("tab").all()) {
      await tab.click();
      expect(await findUnreadableText(page, ".settings-dialog", themes)).toEqual([]);
   }
});
