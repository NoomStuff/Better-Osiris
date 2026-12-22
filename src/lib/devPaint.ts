import { readBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { syncThemeColor } from "./theme";

const HAS_DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS;
const PAINT_KEY = "roster-devtools-paint";

export type DevPaint = "new" | "old";

export const DEV_PAINTS = [
   { id: "new", label: "New", tooltip: "Use the new colors, fills and shadows" },
   { id: "old", label: "Old", tooltip: "Use the look that is live now" },
] as const satisfies readonly { id: DevPaint; label: string; tooltip: string }[];

export function getDevPaint(): DevPaint {
   return HAS_DEV_TOOLS && readBrowserStorage("localStorage", PAINT_KEY) !== "old" ? "new" : "old";
}

export function applyDevPaint(paint: DevPaint) {
   document.documentElement.setAttribute("data-paint", paint);
   syncThemeColor();
}

export function changeDevPaint(paint: DevPaint) {
   writeBrowserStorage("localStorage", PAINT_KEY, paint);
   applyDevPaint(paint);
}
