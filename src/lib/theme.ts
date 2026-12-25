import { readBrowserStorage } from "./browserStorage";
import { prefersReducedMotion } from "./motion";
import { THEMES_BY_MODE, type Theme, type ThemeId } from "../styles/themes/registry";

const ALL_THEMES: readonly Theme[] = [...THEMES_BY_MODE.dark, ...THEMES_BY_MODE.light];

export const THEME_STORAGE_KEY = "roster-theme";

const THEME_FADE_CLASS = "theme-fade";
const THEME_FADE_MS = 400;

let fadeTimeoutId: number | null = null;

function isThemeId(value: string | null): value is ThemeId {
   return ALL_THEMES.some((theme) => theme.id === value);
}

/** Without a saved preference, the mode primaries (Dark and Light) double as the defaults and follow the system. */
export function resolveTheme(stored: string | null): ThemeId {
   if (isThemeId(stored)) return stored;
   return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function getStoredTheme() {
   return resolveTheme(readBrowserStorage("localStorage", THEME_STORAGE_KEY));
}

export function applyTheme(theme: ThemeId, options: { animate?: boolean } = {}) {
   const root = document.documentElement;
   if (root.getAttribute("data-theme") === theme) {
      return;
   }

   if (options.animate === true && !prefersReducedMotion()) {
      root.classList.add(THEME_FADE_CLASS);

      if (fadeTimeoutId !== null) {
         window.clearTimeout(fadeTimeoutId);
      }

      fadeTimeoutId = window.setTimeout(() => {
         root.classList.remove(THEME_FADE_CLASS);
         fadeTimeoutId = null;
      }, THEME_FADE_MS);
   }

   root.setAttribute("data-theme", theme);
   const themeColor = getComputedStyle(root).getPropertyValue("--page-canvas").trim();
   if (themeColor) {
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", themeColor);
   }
}
