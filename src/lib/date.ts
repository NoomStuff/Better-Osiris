import { shiftCalendarDate } from "../../shared/calendar";
import { getZoneDateFormatter, getZoneParts, resolveWallTime } from "../../shared/timeZone";
import { getRosterTimeZone } from "./rosterTimeZone";

interface RosterFormatters {
   dayLabel: Intl.DateTimeFormat;
   dayShortLabel: Intl.DateTimeFormat;
   monthDayLabel: Intl.DateTimeFormat;
   fullDayLabel: Intl.DateTimeFormat;
   timeLabel: Intl.DateTimeFormat;
   dateKey: Intl.DateTimeFormat;
}

interface RosterZone {
   timeZone: string;
   formatters: RosterFormatters;
   /** Resolving a wall time takes several Intl calls and every view needs the same ones, so each is resolved once. */
   instants: Map<string, number>;
}

let zoneCache: RosterZone | null = null;

function getZone() {
   const timeZone = getRosterTimeZone();
   if (zoneCache?.timeZone !== timeZone) {
      zoneCache = { timeZone, formatters: createFormatters(timeZone), instants: new Map() };
   }
   return zoneCache;
}

function createFormatters(timeZone: string): RosterFormatters {
   return {
      dayLabel: new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone }),
      dayShortLabel: new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone }),
      monthDayLabel: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }),
      fullDayLabel: new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone }),
      timeLabel: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }),
      dateKey: getZoneDateFormatter(timeZone),
   };
}

function lazyLabel(select: (formatters: RosterFormatters) => Intl.DateTimeFormat) {
   return { format: (date: Date) => select(getZone().formatters).format(date) };
}

export const dayLabel = lazyLabel((formatters) => formatters.dayLabel);
export const dayShortLabel = lazyLabel((formatters) => formatters.dayShortLabel);
export const monthDayLabel = lazyLabel((formatters) => formatters.monthDayLabel);
export const fullDayLabel = lazyLabel((formatters) => formatters.fullDayLabel);
export const timeLabel = lazyLabel((formatters) => formatters.timeLabel);

/** Noon of a date key, so the moment falls on that date whatever daylight saving does. */
export function parseIsoDateToLocal(isoDate: string) {
   return parseLocalDateTime(`${isoDate}T12:00:00`);
}

/** Reads a zoneless roster time as wall time in the roster zone. A time with its own zone keeps it. */
export function parseLocalDateTime(isoDateTime: string) {
   const { instants } = getZone();
   let instant = instants.get(isoDateTime);
   if (instant === undefined) {
      instant = resolveWallTime(isoDateTime, getRosterTimeZone());
      instants.set(isoDateTime, instant);
   }
   return new Date(instant);
}

export function toDayKey(date: Date) {
   return getZone().formatters.dateKey.format(date);
}

export function getLocalWeekStartIso(date: Date) {
   const dayKey = toDayKey(date);
   const day = getIsoWeekday(dayKey);
   return shiftCalendarDate(dayKey, 1 - day);
}

export function formatWeekTitle(startIso: string, endIso: string, weekNumber: number) {
   const start = parseIsoDateToLocal(startIso);
   const end = parseIsoDateToLocal(endIso);
   return `Week ${weekNumber}: ${monthDayLabel.format(start)} - ${monthDayLabel.format(end)}`;
}

export function getMinutesFromMidnight(date: Date) {
   const { hour, minute } = getZoneParts(date.getTime(), getRosterTimeZone());
   return hour * 60 + minute;
}

export function getRosterWeekBounds(date: Date, offset: number) {
   const start = shiftCalendarDate(getLocalWeekStartIso(date), offset * 7);
   return { start, end: shiftCalendarDate(start, 6) };
}

/** ISO weekday number: 1 = Monday … 7 = Sunday. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** ISO weekday number of a date key: 1 = Monday … 7 = Sunday. */
export function getIsoWeekday(isoDate: string): IsoWeekday {
   const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
   return (day === 0 ? 7 : day) as IsoWeekday;
}

export function formatClock(minutes: number) {
   return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
