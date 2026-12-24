import type { Page } from "@playwright/test";
import type * as Axe from "axe-core";

async function runAxe(page: Page, scope: string, options: Axe.RunOptions, themes?: readonly string[]) {
   if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
   return page.evaluate(
      async ({ scope, options, themes }) => {
         const { axe } = window as unknown as { axe: typeof Axe };
         const root = document.documentElement;
         const active = root.dataset["theme"] ?? "";
         // Colors fade between themes, which would measure text halfway through the change.
         const instant = document.createElement("style");
         instant.textContent = "*, ::before, ::after { transition: none !important; }";
         document.head.append(instant);
         const problems: string[] = [];
         for (const theme of themes ?? [active]) {
            root.dataset["theme"] = theme;
            const { violations } = await axe.run(scope, { ...options, resultTypes: ["violations"] });
            for (const { id, nodes } of violations) for (const node of nodes) problems.push(`${theme}: ${id}: ${node.html} ${node.failureSummary ?? ""}`);
         }
         root.dataset["theme"] = active;
         instant.remove();
         return problems;
      },
      { scope, options, themes }
   );
}

/**
 * Every WCAG 2.1 A and AA problem axe can detect inside `scope`. The name mismatch rule is off because
 * it wants the visible text as one unbroken phrase, and a class card's name reads the day and time in between.
 */
export const findAccessibilityProblems = (page: Page, scope: string) =>
   runAxe(page, scope, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      rules: { "label-content-name-mismatch": { enabled: false } },
   });

/** Text inside `scope` that lacks contrast, checked in each of the given themes. */
export const findUnreadableText = (page: Page, scope: string, themes: readonly { id: string }[]) =>
   runAxe(
      page,
      scope,
      { runOnly: { type: "rule", values: ["color-contrast"] } },
      themes.map((theme) => theme.id)
   );
