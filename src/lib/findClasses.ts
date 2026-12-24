import type { Class, Week } from "../types/weeks";
import { getClassLabel, normalizeClassField } from "./classFormat";
import { parseLocalDateTime } from "./date";

export interface FoundClass {
   schoolClass: Class;
   weekOffset: number;
}

const MAX_RESULTS = 40;

/** Every class name once, the most frequent first. */
export function getClassNames(weeks: readonly Week[]): string[] {
   const counts = new Map<string, number>();
   weeks.forEach((week) => {
      week.classes.forEach((schoolClass) => {
         const name = getClassLabel(schoolClass).trim();
         if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
      });
   });
   return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

/** Matches every word against title, subject, teacher, room and building. Upcoming classes come first, then the latest past ones. */
export function findClasses(weeks: readonly Week[], query: string, now: Date): FoundClass[] {
   const words = normalizeClassField(query).split(/\s+/).filter(Boolean);
   const matches = weeks
      .flatMap((week) => week.classes.map((schoolClass) => ({ schoolClass, weekOffset: week.week.offset })))
      .filter(({ schoolClass }) => {
         const text = [schoolClass.title, schoolClass.subject, schoolClass.teacher, schoolClass.room, schoolClass.location].join(" ").toLowerCase();
         return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.schoolClass.start.localeCompare(b.schoolClass.start));
   const isUpcoming = ({ schoolClass }: FoundClass) => parseLocalDateTime(schoolClass.end) > now;
   const past = words.length > 0 ? matches.filter((match) => !isUpcoming(match)).reverse() : [];
   return [...matches.filter(isUpcoming), ...past].slice(0, MAX_RESULTS);
}
