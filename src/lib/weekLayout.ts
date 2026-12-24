import { shiftCalendarDate } from "../../shared/calendar";
import { getIsoWeekday, parseIsoDateToLocal, parseLocalDateTime, toDayKey, type IsoWeekday } from "./date";
import type { Day, Class, PositionedClass, Week, WeekMeta } from "../types/weeks";

export const ISO_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];

export const DEFAULT_SHOWN_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5];

/** Loading underlays show every day; loaded weeks follow the visibility setting. */
export function getDisplayedWeekdays(week: Week | null, shownWeekdays: readonly IsoWeekday[]): readonly IsoWeekday[] {
   return !week ? ISO_WEEKDAYS : shownWeekdays;
}

/** The weekdays the views render. Visual only: every class stays grouped into its day in the data. */
export function getVisibleDays(days: Day[], shownWeekdays: readonly IsoWeekday[]): Day[] {
   return days.filter((day) => shownWeekdays.includes(getIsoWeekday(day.key)));
}

export function getHiddenDaysWithClasses(days: Day[], shownWeekdays: readonly IsoWeekday[]): Day[] {
   return days.filter((day) => day.classes.length > 0 && !shownWeekdays.includes(getIsoWeekday(day.key)));
}

export function getWeekdaysWithClasses(weeks: readonly Week[]): IsoWeekday[] {
   const weekdays = new Set<IsoWeekday>();

   weeks.forEach((week) => {
      week.classes.forEach((schoolClass) => {
         weekdays.add(getIsoWeekday(schoolClass.start.slice(0, 10)));
      });
   });

   return ISO_WEEKDAYS.filter((weekday) => weekdays.has(weekday));
}

/** Resolves class times and gives overlapping classes their own column. Sorted by start time. */
export function getPositionedClasses(classes: Class[]): PositionedClass[] {
   const positioned = classes
      .map<PositionedClass>((schoolClass) => {
         const startDate = parseLocalDateTime(schoolClass.start);
         return { ...schoolClass, startDate, endDate: parseLocalDateTime(schoolClass.end), dayKey: toDayKey(startDate), overlapIndex: 0, overlapCount: 1 };
      })
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

   // A class never crosses midnight, so a cluster of overlapping classes always stays inside one day.
   let cluster: PositionedClass[] = [];
   let columnEnds: Date[] = [];
   const closeCluster = () => {
      cluster.forEach((item) => {
         item.overlapCount = columnEnds.length;
      });
      cluster = [];
      columnEnds = [];
   };

   positioned.forEach((item) => {
      if (columnEnds.every((end) => end <= item.startDate)) closeCluster();
      const freeColumn = columnEnds.findIndex((end) => end <= item.startDate);
      item.overlapIndex = freeColumn === -1 ? columnEnds.length : freeColumn;
      columnEnds[item.overlapIndex] = item.endDate;
      cluster.push(item);
   });
   closeCluster();

   return positioned;
}

export function getDays(week: WeekMeta, classes: PositionedClass[]): Day[] {
   return ISO_WEEKDAYS.map((weekday) => {
      const key = shiftCalendarDate(week.start, weekday - 1);
      return { key, date: parseIsoDateToLocal(key), classes: classes.filter((schoolClass) => schoolClass.dayKey === key) };
   });
}
