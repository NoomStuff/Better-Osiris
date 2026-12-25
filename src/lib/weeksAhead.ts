import { shiftCalendarDate } from "../../shared/calendar";
import type { ClassStatus, Week } from "../types/weeks";
import { getIsoWeekday, getMinutesFromMidnight, type IsoWeekday } from "./date";
import { isActiveClass } from "./dayTimeline";
import { getSmartGridHours } from "./gridHours";
import { getUnreadableClasses } from "./unreadableClasses";
import { getPositionedClasses, getWeekdaysWithClasses } from "./weekLayout";

export interface WeekShape {
   week: Week["week"];
   classCount: number;
   days: { key: string; weekday: IsoWeekday; blocks: { id: string; status: ClassStatus; top: number; height: number; left: number; width: number }[] }[];
}

/** Every week on one shared time axis, so a late start or a short day stands out between rows. */
export function getWeekShapes(weeks: readonly Week[], shownWeekdays: readonly IsoWeekday[]): WeekShape[] {
   const [startHour, endHour] = getSmartGridHours(weeks);
   const span = (endHour - startHour) * 60;
   const weekdays = [...new Set([...shownWeekdays, ...getWeekdaysWithClasses(weeks)])].sort((a, b) => a - b);
   return [...weeks]
      .sort((a, b) => a.week.offset - b.week.offset)
      .map((week) => {
         const classes = getPositionedClasses(week.classes);
         return {
            week: week.week,
            classCount: classes.filter(isActiveClass).length + getUnreadableClasses(week).missing.length,
            days: weekdays.map((weekday) => {
               const key = shiftCalendarDate(week.week.start, weekday - getIsoWeekday(week.week.start));
               return {
                  key,
                  weekday,
                  blocks: classes
                     .filter((item) => item.dayKey === key)
                     .map((item) => {
                        const start = getMinutesFromMidnight(item.startDate);
                        return {
                           id: item.id,
                           status: item.status,
                           top: ((start - startHour * 60) / span) * 100,
                           height: ((getMinutesFromMidnight(item.endDate) - start) / span) * 100,
                           left: (item.overlapIndex / item.overlapCount) * 100,
                           width: 100 / item.overlapCount,
                        };
                     }),
               };
            }),
         };
      });
}
