import { readBrowserStorage, removeBrowserStorage, writeBrowserStorage } from "./browserStorage";

const HAS_DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS;

const ROOM_FIRST_KEY = "roster-devtools-room-first";

export const isRoomFirst = HAS_DEV_TOOLS && readBrowserStorage("localStorage", ROOM_FIRST_KEY) === "true";

if (isRoomFirst) document.documentElement.dataset["roomFirst"] = "";

export function setRoomFirst(enabled: boolean) {
   if (enabled) writeBrowserStorage("localStorage", ROOM_FIRST_KEY, "true");
   else removeBrowserStorage("localStorage", ROOM_FIRST_KEY);
   window.location.reload();
}
