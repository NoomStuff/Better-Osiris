import type { Class, ClassStatus } from "../types/weeks";

export const DETAILS_SEPARATOR = " · ";

export const CLASS_STATUS_ICONS: Record<Exclude<ClassStatus, "scheduled">, string> = {
   added: "fa-solid fa-thumbtack",
   changed: "fa-solid fa-pen",
   cancelled: "fa-solid fa-trash-can",
};

export function getClassLocationLabel(schoolClass: Class): string {
   const room = schoolClass.room.trim();
   const location = schoolClass.location.trim();

   if (room && location) {
      return room.toLowerCase() === location.toLowerCase() ? room : `${room}${DETAILS_SEPARATOR}${location}`;
   }

   return room || location;
}

/** The room, or the location when no room is set. */
export function getClassDestination(schoolClass: Class): string {
   return schoolClass.room.trim() || schoolClass.location.trim();
}

export function getClassLabel(schoolClass: Class): string {
   return schoolClass.title || schoolClass.subject;
}

/** "Teacher · Room · Location", the detail line under the class label in the agenda view. */
export function getClassDetailsLabel(schoolClass: Class): string {
   return [schoolClass.teacher, getClassLocationLabel(schoolClass)].filter(Boolean).join(DETAILS_SEPARATOR);
}

export function hasNewStart(schoolClass: Class) {
   return schoolClass.status === "changed" && schoolClass.previous.start !== schoolClass.start;
}

export function normalizeClassField(value: string) {
   return value.trim().toLowerCase();
}
