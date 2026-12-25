import type { UnreadableClass, Week } from "../types/weeks";
import { dayLabel, parseIsoDateToLocal } from "./date";

const MAX_NAMED_CLASSES = 3;

/** Splits what OSIRIS sent unreadably into classes the timetable lacks and classes it shows without being sure of them. */
export function getUnreadableClasses(week: Week) {
   const shownIds = new Set(week.classes.map((item) => item.id));
   const isShown = (row: UnreadableClass) => row.id !== null && shownIds.has(row.id);
   const getMoment = ({ day, time }: UnreadableClass) => `${day ?? "9999"}${time ?? ""}`;
   const rows = [...(week.unreadable ?? [])].sort((a, b) => getMoment(a).localeCompare(getMoment(b)));
   return { missing: rows.filter((row) => !isShown(row)), uncertain: rows.filter(isShown) };
}

/** "Maths on Tuesday at 09:00", with as much of it as is known. */
function getUnreadableClassLabel({ title, day, time }: UnreadableClass) {
   if (!title && !day) return "part of this week";
   return `${title || "something"}${day ? ` on ${dayLabel.format(parseIsoDateToLocal(day))}` : ""}${time ? ` at ${time}` : ""}`;
}

export function getUnreadableClassLabels(rows: readonly UnreadableClass[]) {
   const labels = [...new Set(rows.map(getUnreadableClassLabel))];
   return labels.length > MAX_NAMED_CLASSES ? [`${rows.length} classes`] : labels;
}
