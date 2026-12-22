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

export function getClassLabel(schoolClass: Class): string {
   return schoolClass.title || schoolClass.subject;
}

/** "Room · Location · Teacher", the same order the grid uses. */
export function getClassDetailsLabel(schoolClass: Class): string {
   return [getClassLocationLabel(schoolClass), schoolClass.teacher.trim()].filter(Boolean).join(DETAILS_SEPARATOR);
}

export function normalizeClassField(value: string) {
   return value.trim().toLowerCase();
}
