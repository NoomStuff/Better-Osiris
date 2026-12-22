import { THEMES_BY_MODE } from "../../src/styles/themes/registry";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, openSettings } from "../support/app";

test("a fresh theme follows the system color scheme", async ({ page }) => {
   await page.emulateMedia({ colorScheme: "light" });
   await page.goto("/");

   await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
   await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "hsl(219 38% 89%)");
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

for (const width of [320, 700, 1280]) {
   test(`every theme is in view without sideways scrolling at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      await openSettings(page, "Theme");
      const content = page.locator(".settings-dialog__content");

      for (const [mode, themes] of [
         ["Dark", THEMES_BY_MODE.dark],
         ["Light", THEMES_BY_MODE.light],
      ] as const) {
         await page.getByRole("radio", { name: mode, exact: true }).click();
         for (const theme of themes) await expect(page.getByRole("button", { name: theme.label, exact: true })).toBeInViewport({ ratio: 1 });
         expect(await content.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      }
   });
}

test("theme swatches stay independent of the active palette", async ({ page, browserName }) => {
   test.slow(browserName === "webkit", "A single click after a theme change can take 20 seconds in WebKit on Windows.");
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto("/");
   await openSettings(page, "Theme");

   for (const [mode, themes] of Object.entries(THEMES_BY_MODE)) {
      await page.getByRole("radio", { name: mode === "dark" ? "Dark" : "Light", exact: true }).click();
      const swatches = page.locator(".theme-picker__swatch");
      const readColors = () =>
         swatches.evaluateAll((elements) =>
            elements.map((element) => {
               const style = getComputedStyle(element);
               return [style.backgroundColor, style.color];
            })
         );
      const initialColors = await readColors();
      // Check the whole cascade synchronously, without waiting for 18 native repaints.
      // The contrast test separately clicks every theme through the picker.
      const palettes = await swatches.evaluateAll((elements, themes) => {
         const root = document.documentElement;
         const selected = root.dataset["theme"];
         const palettes = themes.map((theme) => {
            root.dataset["theme"] = theme.id;
            return elements.map((element) => {
               const style = getComputedStyle(element);
               return [style.backgroundColor, style.color];
            });
         });
         root.dataset["theme"] = selected;
         return palettes;
      }, themes);
      for (const colors of palettes) expect(colors).toEqual(initialColors);

      const selectedTheme = themes[1];
      await page.getByRole("button", { name: selectedTheme.label, exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", selectedTheme.id);
      expect(await readColors()).toEqual(initialColors);
   }
});

// One test per mode: every theme is checked on every settings tab, which is too much for a single time budget.
for (const [mode, themes] of [
   ["Dark", THEMES_BY_MODE.dark],
   ["Light", THEMES_BY_MODE.light],
] as const) {
   test(`every ${mode.toLowerCase()} theme keeps settings text readable`, async ({ page, browserName }) => {
      test.skip(browserName !== "chromium", "One browser is enough for deterministic computed-color checks.");
      test.slow();
      await page.emulateMedia({ reducedMotion: "reduce" });

      await page.goto("/");
      await openSettings(page, "Theme");

      for (const theme of themes) {
         await page.getByRole("tab", { name: "Theme" }).click();
         await page.getByRole("radio", { name: mode, exact: true }).click();
         await page.getByRole("button", { name: theme.label, exact: true }).click();

         for (const tab of await page.getByRole("tab").all()) {
            await tab.click();
            const results = await new AxeBuilder({ page }).include(".settings-dialog").withRules(["color-contrast"]).analyze();
            expect(results.violations, `${theme.label} should pass text contrast checks`).toEqual([]);
         }
      }
   });
}

test("switching the look changes paint, moves nothing and survives a reload", async ({ page }) => {
   await page.emulateMedia({ reducedMotion: "reduce" });
   await page.goto("/");
   await expect(page.locator(".grid-class").first()).toBeVisible();
   const measure = () =>
      page.locator("#app *").evaluateAll((elements) =>
         elements.map((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return [element.getAttribute("class") ?? "", x, y, width, height].join(" ");
         })
      );
   const settledLayout = async () => {
      let layout: string[] = [];
      await expect(async () => {
         const earlier = layout;
         layout = (await measure()).filter((line) => !line.startsWith("overlay-scrollbar"));
         expect(layout).toEqual(earlier);
      }).toPass({ intervals: [300] });
      return layout;
   };
   const background = () =>
      page
         .locator(".grid-class")
         .first()
         .evaluate((element) => getComputedStyle(element).backgroundColor);
   const newLayout = await settledLayout();
   const newBackground = await background();

   await openSettings(page, "Dev");
   await page.getByRole("radiogroup", { name: "Look" }).getByRole("radio", { name: "Old", exact: true }).click();
   await expect(page.locator("html")).toHaveAttribute("data-paint", "old");
   await page.reload();
   await expect(page.locator(".grid-class").first()).toBeVisible();

   await expect(page.locator("html")).toHaveAttribute("data-paint", "old");
   expect(await background()).not.toBe(newBackground);
   expect(await settledLayout()).toEqual(newLayout);
});
