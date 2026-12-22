import { DETAILS_SEPARATOR } from "./classFormat";
import { getNextUpSuggestion, type NextUpEntry } from "./nextUp";

const MINUTE_MS = 60_000;
/** A class further away than this leaves the tab alone. */
const UPCOMING_LIMIT_MS = 60 * MINUTE_MS;

export interface LiveTab {
   title: string;
   /** Short enough to read inside a 16 px icon. */
   badge: string;
   /** How much of the class, or of the last hour before it, is left. */
   remaining: number;
}

export function getLiveTab(entries: NextUpEntry[], now: Date): LiveTab | null {
   const suggestion = getNextUpSuggestion(entries, now);
   if (!suggestion) return null;
   const { phase, target } = suggestion;
   const left = (phase === "now" ? target.endDate : target.startDate).getTime() - now.getTime();
   if (phase === "upcoming" && left > UPCOMING_LIMIT_MS) return null;
   const total = phase === "now" ? target.endDate.getTime() - target.startDate.getTime() : UPCOMING_LIMIT_MS;
   const minutes = Math.ceil(left / MINUTE_MS);
   const lead = phase === "now" ? `${minutes} min left` : `In ${minutes} min`;
   return {
      title: [lead, target.schoolClass.room.trim() || target.schoolClass.location.trim()].filter(Boolean).join(DETAILS_SEPARATOR),
      badge: minutes < 100 ? String(minutes) : `${Math.floor(minutes / 60)}h`,
      remaining: left / total,
   };
}
