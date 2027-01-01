import type { ClassAlert } from "../../shared/alerts.js";
import { getZoneDateFormatter, resolveWallTime } from "../../shared/timeZone.js";
import type { ClassDetails, ClassStatus, Week } from "../../shared/weeks.js";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** More than a day of classes, so a phone that misses a few alerts still gets the next one. */
const PLANNED_CLASSES = 8;
/** Every wake-up has to show a notification, so a vacation gets few of them. */
const VACATION_CHECK_MS = 14 * DAY_MS;
const RECENTLY_STARTED_MS = 5 * 60_000;

/** A class with its wall times resolved, so the server can compare it against "now". */
export interface TimedClass extends Pick<ClassDetails, "id" | "title" | "room"> {
   status: ClassStatus;
   start: number;
   end: number;
}

export interface PlannedWakeUp {
   at: number;
   /** The start of the class it is about, or 0 for a check-in that keeps the plan going. */
   start: number;
}

export function getTimedClasses(weeks: readonly Week[], timeZone: string): TimedClass[] {
   return weeks
      .flatMap((week) => week.classes)
      .map(({ id, title, room, status, start, end }) => ({
         ...{ id, title, room, status },
         start: resolveWallTime(start, timeZone),
         end: resolveWallTime(end, timeZone),
      }))
      .sort((a, b) => a.start - b.start || a.end - b.end);
}

const isAttended = ({ status }: TimedClass) => status !== "cancelled";

export const hasClassAhead = (classes: readonly TimedClass[], now: number) => classes.some((entry) => isAttended(entry) && entry.start > now);

/** One wake-up per class start, and a check-in after the last one in case none of them gets an answer. */
export function planClassAlerts(classes: readonly TimedClass[], leadMs: number, now: number, alertedStart = 0): PlannedWakeUp[] {
   const starts = new Set(classes.filter(isAttended).map(({ start }) => start));
   const planned = [...starts]
      .filter((start) => start - leadMs > now && start !== alertedStart)
      .slice(0, PLANNED_CLASSES)
      .map((start) => ({ at: start - leadMs, start }));
   const last = planned.at(-1);
   return [...planned, { at: last ? last.at + DAY_MS : now + VACATION_CHECK_MS, start: 0 }];
}

/** What to show for the class at `expectedStart`, or for the next one. Null when the timetable can't tell. */
export function describeClassAlert(weeks: readonly Week[], timeZone: string, now: number, expectedStart: number): ClassAlert | null {
   const classes = getTimedClasses(weeks, timeZone);
   const next = classes.find((entry) => isAttended(entry) && entry.start > now);
   // Asking OSIRIS takes a moment, in which the class can start.
   const expected = expectedStart > now - RECENTLY_STARTED_MS ? expectedStart : 0;
   const shownStart = expected || next?.start;
   const shown = classes.filter((entry) => isAttended(entry) && entry.start === shownStart);

   if (shown[0]) {
      return {
         title: formatPlace(shown, shown[0].start, now, timeZone),
         body: shown.map(({ title }) => title).join(" or "),
         expiresAt: Math.max(...shown.map(({ end }) => end)),
         classId: shown[0].id,
      };
   }
   if (!expected) return { title: "No classes planned", body: "OSIRIS has nothing for the coming weeks.", expiresAt: now + DAY_MS };

   const cancelled = classes.find(({ start }) => start === expected);
   if (!cancelled && !isDayComplete(weeks, getZoneDateFormatter(timeZone).format(expected))) return null;
   return {
      title: `${formatClassTime(expected, timeZone)} is ${cancelled ? "cancelled" : "gone from OSIRIS"}`,
      body: [cancelled?.title, next ? `Next: ${formatPlace([next], next.start, now, timeZone)}` : "No more classes planned"].filter(Boolean).join(". "),
      expiresAt: next?.start ?? expected + HOUR_MS,
      ...(cancelled ? { classId: cancelled.id } : {}),
   };
}

/** OSIRIS can drop a week before it ends, and can hold classes the app can't read. Neither means that a class is gone. */
function isDayComplete(weeks: readonly Week[], day: string) {
   const week = weeks.find(({ week: { start, end } }) => start <= day && day <= end);
   return week !== undefined && !week.unreadable?.some((entry) => entry.day === null || entry.day === day);
}

/** Names every room of classes that start together: "C1.05 or A0.12, 13:00". */
function formatPlace(classes: readonly TimedClass[], start: number, now: number, timeZone: string) {
   const rooms = new Set(classes.map(({ room }) => room.trim() || "No room yet"));
   return `${[...rooms].join(" or ")}, ${formatDay(start, now, timeZone)}${formatClassTime(start, timeZone)}`;
}

function formatDay(instant: number, now: number, timeZone: string) {
   const day = getZoneDateFormatter(timeZone);
   if (day.format(instant) === day.format(now)) return "";
   const date = instant - now > 6 * DAY_MS ? ({ day: "numeric", month: "short" } as const) : {};
   return `${new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", ...date }).format(instant).replace(",", "")} `;
}

export function formatClassTime(instant: number, timeZone: string) {
   return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(instant);
}
