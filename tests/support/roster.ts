import { isoWeekNumber, shiftCalendarDate } from "../../shared/calendar";
import type { Class, ClassSnapshot, Week } from "../../shared/weeks";

/** A Tuesday morning in week 25. */
export const UNIT_TEST_NOW = new Date("2026-06-16T09:45:00+02:00");
export const TODAY = "2026-06-16";

export type ClassOverrides = Partial<Omit<ClassSnapshot, "status">> & { status?: Class["status"]; previous?: ClassSnapshot };

export function createClass({ status = "scheduled", previous, ...overrides }: ClassOverrides = {}): Class {
   const details = {
      id: "class",
      title: "Web Development",
      subject: "TypeScript",
      start: `${TODAY}T10:30:00`,
      end: `${TODAY}T12:00:00`,
      teacher: "J. de Vries",
      room: "B12",
      location: "Main building",
      description: "",
      ...overrides,
   };
   if (status === "changed") return { ...details, status, previous: previous ?? { ...details, status: "scheduled" } };
   if (status === "cancelled") return { ...details, status, ...(previous ? { previous } : {}) };
   return { ...details, status };
}

/** `classAt("maths", TODAY, "09:00-10:30")` */
export function classAt(id: string, day: string, times: `${string}-${string}`, overrides: ClassOverrides = {}): Class {
   const [start = "", end = ""] = times.split("-");
   return createClass({ id, start: `${day}T${start}:00`, end: `${day}T${end}:00`, ...overrides });
}

export function createWeek(classes: Class[] = [], start = "2026-06-15"): Week {
   const offset = Math.round((Date.parse(start) - Date.parse("2026-06-15")) / (7 * 86_400_000));
   return { week: { offset, number: isoWeekNumber(start), start, end: shiftCalendarDate(start, 6) }, classes };
}
