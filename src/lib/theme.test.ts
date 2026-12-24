import assert from "node:assert/strict";
import { it } from "node:test";
import { resolveTheme } from "./theme";

const setDeviceMode = (mode: "light" | "dark") => {
   window.matchMedia = ((query: string) => ({ matches: query === `(prefers-color-scheme: ${mode})` })) as typeof window.matchMedia;
};

void it("follows the device until a known theme is saved", () => {
   for (const mode of ["light", "dark"] as const) {
      setDeviceMode(mode);
      assert.equal(resolveTheme(null), mode);
      assert.equal(resolveTheme("removed-theme"), mode);
      assert.equal(resolveTheme("frost"), "frost");
   }
});
