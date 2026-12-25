import { MAX_WEEK_OFFSET, MIN_WEEK_OFFSET, type Week } from "../../shared/weeks";
import { isoWeekNumber, shiftCalendarDate } from "../../shared/calendar";
import { formatWeekTitle, getIsoWeekday, toDayKey, type IsoWeekday } from "./date";
import { DEFAULT_SHOWN_WEEKDAYS } from "./weekLayout";
import { isSameClassDetails } from "./classSnapshot";
import type { WeekLoadError } from "./weekLoadError";

export interface WeekEntry {
   data: Week | null;
   error: WeekLoadError | null;
   isFetching: boolean;
   isHydrated: boolean;
   isOmitted: boolean;
   retryAt: number;
   retryDelayMs: number;
   updatedAt: number;
   fetchedAt: number;
}

export type WeekEntries = Partial<Record<number, WeekEntry>>;

export const ROSTER_BATCH_SIZE = 5;
const SYNC_WARNING_AGE_MS = 15 * 60_000;

/** Old enough that its age matters while an update is late or failing. */
export const isOutdated = (fetchedAt: number, now: number) => now - fetchedAt >= SYNC_WARNING_AGE_MS;

/** Keep transient failures quiet while the upstream snapshot is still recent. */
export function getVisibleWeekError(entry: WeekEntry | undefined, now: number): WeekLoadError | null {
   if (!entry?.error) return null;
   if (!entry.data || entry.error.isAuthRelated || isOutdated(entry.fetchedAt, now)) return entry.error;
   return null;
}

export function formatWeekLabel(weekOffset: number) {
   if (weekOffset === 0) {
      return "This week";
   }

   if (weekOffset === 1) {
      return "Next week";
   }

   if (weekOffset === -1) {
      return "Last week";
   }

   return weekOffset > 0 ? `In ${weekOffset} weeks` : `${-weekOffset} weeks ago`;
}

export function createWeekEntry(data: Week | null, overrides?: Partial<WeekEntry>): WeekEntry {
   return {
      data,
      error: null,
      isFetching: false,
      isHydrated: false,
      isOmitted: false,
      retryAt: 0,
      retryDelayMs: 0,
      updatedAt: data ? Date.now() : 0,
      fetchedAt: 0,
      ...overrides,
   };
}

export function getDerivedWeekTitle(offset: number, entries: WeekEntries) {
   const activeEntry = entries[offset];
   if (activeEntry?.data) {
      const { start, end, number } = activeEntry.data.week;
      return formatWeekTitle(start, end, number);
   }

   const closestEntry = Object.keys(entries)
      .map((entryOffset) => ({ offset: Number(entryOffset), entry: entries[Number(entryOffset)] }))
      .filter((entry): entry is { offset: number; entry: WeekEntry } => Boolean(entry.entry?.data))
      .sort((left, right) => Math.abs(left.offset - offset) - Math.abs(right.offset - offset))[0];

   const closestData = closestEntry?.entry.data ?? null;
   const closestOffset = closestEntry?.offset;
   if (!closestData || closestOffset === undefined) {
      return "Loading week...";
   }

   const offsetDelta = offset - closestOffset;
   const derivedStart = shiftCalendarDate(closestData.week.start, offsetDelta * 7);
   const derivedEnd = shiftCalendarDate(closestData.week.end, offsetDelta * 7);
   return formatWeekTitle(derivedStart, derivedEnd, isoWeekNumber(derivedStart));
}

export function getBatchStart(targetOffset: number) {
   return targetOffset < 0 ? MIN_WEEK_OFFSET : Math.max(MIN_WEEK_OFFSET, Math.floor(targetOffset / ROSTER_BATCH_SIZE) * ROSTER_BATCH_SIZE);
}

export function getBatchOffsets(startOffset: number) {
   if (startOffset < 0) {
      return [MIN_WEEK_OFFSET];
   }

   const endOffset = Math.min(startOffset + ROSTER_BATCH_SIZE - 1, MAX_WEEK_OFFSET);
   return Array.from({ length: endOffset - startOffset + 1 }, (_, index) => startOffset + index);
}

/** Open the week containing the next displayed day, including today. */
export function getHomeWeek(
   entries: WeekEntries,
   sourceShift: number | null,
   now: Date,
   shownWeekdays: readonly IsoWeekday[] = DEFAULT_SHOWN_WEEKDAYS
): { offset: number | null; pendingOffset: number | null } {
   const today = getIsoWeekday(toDayKey(now));
   const target = shownWeekdays.some((day) => day >= today) ? 0 : 1;
   if (entries[target]?.data) return { offset: target, pendingOffset: null };
   const offset = Math.max(target, sourceShift ?? 0);
   if (offset > MAX_WEEK_OFFSET || entries[offset]?.isOmitted) return { offset: null, pendingOffset: null };
   return entries[offset]?.data ? { offset, pendingOffset: null } : { offset: null, pendingOffset: offset };
}

/** Where the shown week sits once the calendar moves on, or null when only Home still makes sense. */
export function getOffsetAfterRollover(offset: number, weeksPassed: number) {
   const moved = offset - weeksPassed;
   return moved > 0 && moved <= MAX_WEEK_OFFSET ? moved : null;
}

export function canNavigateToWeek(offset: number, entries: WeekEntries, sourceShift: number | null = null) {
   if (offset < MIN_WEEK_OFFSET || offset > MAX_WEEK_OFFSET) {
      return false;
   }

   const entry = entries[offset];
   if (entry?.data) return true;
   if (offset < 0 || entry?.isOmitted || (sourceShift !== null && offset < sourceShift)) return false;
   return !entry?.error;
}

export function getAdjacentWeekOffset(offset: number, direction: -1 | 1, entries: WeekEntries, sourceShift: number | null) {
   for (let target = offset + direction; target >= MIN_WEEK_OFFSET && target <= MAX_WEEK_OFFSET; target += direction) {
      if (canNavigateToWeek(target, entries, sourceShift)) return target;
      if (sourceShift === null || target >= sourceShift) break;
   }
   return null;
}

export function isSameWeekData(left: Week | null | undefined, right: Week) {
   if (
      left?.week.number !== right.week.number ||
      left.week.start !== right.week.start ||
      left.week.end !== right.week.end ||
      left.classes.length !== right.classes.length ||
      JSON.stringify(left.unreadable) !== JSON.stringify(right.unreadable)
   ) {
      return false;
   }

   return left.classes.every((schoolClass, index) => {
      const nextClass = right.classes[index];
      if (!nextClass) {
         return false;
      }

      return (
         schoolClass.id === nextClass.id &&
         schoolClass.status === nextClass.status &&
         isSameClassDetails(schoolClass, nextClass) &&
         (schoolClass.previous && nextClass.previous
            ? schoolClass.previous.id === nextClass.previous.id &&
              schoolClass.previous.status === nextClass.previous.status &&
              isSameClassDetails(schoolClass.previous, nextClass.previous)
            : schoolClass.previous === nextClass.previous)
      );
   });
}
