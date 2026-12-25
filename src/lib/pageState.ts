import type { GridDay } from "../hooks/useDayPager";
import type { GridZoom } from "../types/weeks";
import { GRID_ZOOM_ORDER } from "./appView";
import { readBrowserStorage, removeBrowserStorage, writeBrowserStorage } from "./browserStorage";

const STORAGE_KEY = "roster-page-state";

/** What a page shows that is not saved elsewhere. The next build picks it up, so an update leaves the page as it was. */
export interface PageState {
   /** Null while the app is still looking for the home week. */
   week: { offset: number; anchor: string } | null;
   openDays: [day: string, isOpen: boolean][];
   gridDay: GridDay | null;
   gridZoom: GridZoom;
}

export const savePageState = (state: PageState) => writeBrowserStorage("sessionStorage", STORAGE_KEY, JSON.stringify(state));

export function parsePageState(saved: string | null): PageState | null {
   try {
      const state = JSON.parse(saved ?? "null") as Partial<PageState> | null;
      if (!state || !Array.isArray(state.openDays)) return null;
      const { gridDay, week } = state;
      return {
         week: Number.isInteger(week?.offset) && typeof week?.anchor === "string" && !Number.isNaN(Date.parse(week.anchor)) ? week : null,
         openDays: state.openDays.filter((day) => Array.isArray(day) && typeof day[0] === "string" && typeof day[1] === "boolean"),
         gridDay: Number.isInteger(gridDay?.index) && (gridDay?.index ?? -1) >= 0 && typeof gridDay?.today === "string" ? gridDay : null,
         gridZoom: GRID_ZOOM_ORDER.find((zoom) => zoom === state.gridZoom) ?? "hour",
      };
   } catch {
      return null;
   }
}

/** Set when an update just reloaded this page. Read once, so an ordinary reload still opens on the home week. */
export const restoredPageState = parsePageState(readBrowserStorage("sessionStorage", STORAGE_KEY));
removeBrowserStorage("sessionStorage", STORAGE_KEY);
