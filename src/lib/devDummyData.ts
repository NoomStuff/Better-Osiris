import { readBrowserStorage, removeBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { clearWeekBrowserCache } from "./weekPersistence";

const HAS_DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS;

const DUMMY_DATA_KEY = "roster-devtools-dummy-data";

export const isDummyDataEnabled = HAS_DEV_TOOLS && readBrowserStorage("localStorage", DUMMY_DATA_KEY) === "true";

/** Reloads with an empty week cache, so real and dummy classes never end up in one timetable. */
export function setDummyDataEnabled(enabled: boolean) {
   if (enabled) writeBrowserStorage("localStorage", DUMMY_DATA_KEY, "true");
   else removeBrowserStorage("localStorage", DUMMY_DATA_KEY);
   clearWeekBrowserCache();
   window.location.reload();
}
