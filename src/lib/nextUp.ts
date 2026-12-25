import { shiftCalendarDate } from "../../shared/calendar";
import { parseLocalDateTime, toDayKey } from "./date";
import type { Class, Week } from "../types/weeks";

/** A class with its times resolved to instants, ready to compare against "now". */
export interface NextUpEntry {
   schoolClass: Class;
   startDate: Date;
   endDate: Date;
}

export interface NextUpSuggestion {
   /** "now" while the target class is running, "upcoming" before it starts. */
   phase: "now" | "upcoming";
   target: NextUpEntry;
   /** The primary lead shown in the pill. */
   lead: string;
   /** The next class of the day, set once a running class is about to end. */
   following: NextUpEntry | null;
}

/** How long before a change the card turns to what comes next. */
const ADVANCE_SWITCH_MS = 10 * 60_000;
/** The card only cares about the next day: classes further out than this never surface. */
const VISIBILITY_LIMIT_MS = 24 * 3_600_000;
/** Hours above this round to whole hours instead of carrying minutes. */
const MINUTES_IN_LEAD_LIMIT_MS = 3 * 3_600_000;
/** Durations tick up to this horizon; past it the calendar word "Tomorrow" reads better. */
const HOURS_IN_LEAD_LIMIT_MS = 12 * 3_600_000;

/**
 * Resolves class times once per roster change; picking a suggestion then only compares dates,
 * so minute ticks stay cheap. Cancelled classes are ignored entirely: the card always points
 * at the next class the user can actually attend.
 */
export function collectNextUpEntries(weeks: Week[]): NextUpEntry[] {
   return weeks
      .flatMap((week) => week.classes)
      .filter((schoolClass) => schoolClass.status !== "cancelled")
      .map((schoolClass) => ({ schoolClass, startDate: parseLocalDateTime(schoolClass.start), endDate: parseLocalDateTime(schoolClass.end) }))
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime() || a.endDate.getTime() - b.endDate.getTime());
}

export function getNextUpSuggestion(entries: NextUpEntry[], now: Date): NextUpSuggestion | null {
   const nowTime = now.getTime();
   const running = entries.find((entry) => entry.startDate.getTime() <= nowTime && nowTime < entry.endDate.getTime());
   const upcoming = entries.find((entry) => entry.startDate.getTime() > nowTime);
   const upcomingVisible = upcoming !== undefined && upcoming.startDate.getTime() - nowTime <= VISIBILITY_LIMIT_MS;

   if (running) {
      // A class starting soon is more useful than the current one. The current class remains
      // visible through its final minutes when the next class is still separated by a break.
      if (upcomingVisible && upcoming.startDate.getTime() - nowTime <= ADVANCE_SWITCH_MS) {
         return getUpcomingSuggestion(upcoming, now);
      }

      const remainingMs = running.endDate.getTime() - nowTime;
      const following = remainingMs <= ADVANCE_SWITCH_MS ? findFollowing(entries, running) : null;
      return {
         phase: "now",
         target: running,
         lead: following ? `${Math.ceil(remainingMs / 60_000)} min left` : "Now",
         following,
      };
   }

   return upcomingVisible ? getUpcomingSuggestion(upcoming, now) : null;
}

/** The first class still to come from this week on, or null when a week before it is not loaded. */
export function getFirstClassFromWeek(weeks: Week[], weekOffset: number, now: Date): (NextUpEntry & { weekOffset: number }) | null {
   const week = weeks.find((item) => item.week.offset === weekOffset);
   if (!week) return null;
   const first = collectNextUpEntries([week]).find((entry) => entry.startDate > now);
   return first ? { ...first, weekOffset } : getFirstClassFromWeek(weeks, weekOffset + 1, now);
}

function findFollowing(entries: NextUpEntry[], running: NextUpEntry) {
   const day = toDayKey(running.startDate);
   return entries.find((entry) => entry.startDate >= running.endDate && toDayKey(entry.startDate) === day) ?? null;
}

function getUpcomingSuggestion(target: NextUpEntry, now: Date): NextUpSuggestion {
   return {
      phase: "upcoming",
      target,
      lead: getLeadLabel(target.startDate.getTime() - now.getTime(), now),
      following: null,
   };
}

/**
 * Time until a class starts, in speaking order: minutes, hours, then "Tomorrow".
 * Only ever called within the visibility window, so no further horizons are needed.
 */
export function getLeadLabel(deltaMs: number, now: Date): string {
   const totalMinutes = Math.max(1, Math.ceil(deltaMs / 60_000));
   if (totalMinutes < 60) return `In ${totalMinutes} minute${totalMinutes === 1 ? "" : "s"}`;

   if (deltaMs < MINUTES_IN_LEAD_LIMIT_MS) {
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      return `In ${hours} hour${hours === 1 ? "" : "s"}${minutes > 0 ? `, ${minutes} minute${minutes === 1 ? "" : "s"}` : ""}`;
   }

   const roundedHours = Math.min(23, Math.round(deltaMs / 3_600_000));
   if (deltaMs < HOURS_IN_LEAD_LIMIT_MS || toDayKey(new Date(now.getTime() + deltaMs)) === toDayKey(now)) {
      return `In ${roundedHours} hours`;
   }
   return "Tomorrow";
}

/** "Tomorrow" for a class on the next calendar day; null when it falls on today. */
export function getNextUpDayLabel(entry: NextUpEntry, now: Date): string | null {
   return toDayKey(entry.startDate) === shiftCalendarDate(toDayKey(now), 1) ? "Tomorrow" : null;
}
