import type { SourceClass, SourceClassStatus, Week } from "../../shared/weeks.js";
import { isoWeekNumber, shiftCalendarDate } from "../../shared/calendar.js";
import { getZoneDateFormatter } from "../../shared/timeZone.js";
import { ApiError } from "./errors.js";
import { getRosterTimeZone } from "./osirisConfig.js";
import type { OsirisRosterEntry, OsirisRosterResponse, OsirisWeek } from "./osirisSchema.js";

function splitSubject(rawSubject: string) {
   const parts = rawSubject
      .split(" - ")
      .map((part) => part.trim())
      .filter(Boolean);

   const title = parts[0] ?? rawSubject;
   const subject = parts[1] ?? title;
   const description = parts.slice(2).join(" - ") || subject;

   return {
      title,
      subject,
      description,
   };
}

function toDateOnly(date: string) {
   if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
   // Upstream sent a full timestamp: read its date part in the roster time zone, never in the server's local zone.
   return getZoneDateFormatter(getRosterTimeZone()).format(new Date(date));
}

function toLocalDateTime(date: string, time: string) {
   const [hours = "", minutes = "", seconds = "00"] = time.split(":");
   return `${toDateOnly(date)}T${hours.padStart(2, "0")}:${minutes}:${seconds}`;
}

function normalizeClass(item: OsirisRosterEntry): SourceClass {
   const parsed = splitSubject(item.onderwerp);
   const status = resolveClassStatus(item);

   const start = toLocalDateTime(item.datum, item.tijd_vanaf);
   const end = toLocalDateTime(item.datum, item.tijd_tm);
   if (end <= start) {
      throw new ApiError(`OSIRIS class ${item.id_rooster} has an invalid time range.`, {
         code: "UPSTREAM_INVALID_RESPONSE",
         status: 502,
      });
   }

   return {
      id: item.id_rooster,
      title: parsed.title,
      subject: parsed.subject,
      start,
      end,
      teacher: item.docenten
         .map((teacher) => teacher.naam.trim())
         .filter(Boolean)
         .join(", "),
      room: item.locatie.trim(),
      location: item.locatie_adres.trim() || item.locatie.trim(),
      description: item.subonderwerp.trim() || parsed.description,
      status,
   };
}

function resolveClassStatus(item: OsirisRosterEntry): SourceClassStatus {
   const hints = [item.status, item.roosterstatus, item.status_omschrijving, item.statusomschrijving];
   if (hints.some((hint) => hint !== undefined && /cancel|vervallen|geannuleerd/i.test(hint))) {
      return "cancelled";
   }

   // "changed" is a client-side diff state. Upstream wording is not stable enough to
   // manufacture that state without the previous class snapshot the UI requires.
   return "scheduled";
}

function normalizeRosterWeekItem(week: OsirisWeek, requestedOffset: number): Week {
   const start = toDateOnly(week.startdatum);
   return {
      week: {
         offset: requestedOffset,
         number: isoWeekNumber(start),
         start,
         end: shiftCalendarDate(start, 6),
      },
      classes: week.dagen.flatMap((day) => day.rooster.map(normalizeClass)),
   };
}

export function normalizeWeeksResponse(rawData: OsirisRosterResponse, requestedOffset: number, requestedLimit: number): Week[] {
   // Fewer items than requested is a valid truncated batch when the roster horizon ends inside
   // the window; more, or none at all, means the response does not match the request.
   if (rawData.offset !== requestedOffset || rawData.items.length < 1 || rawData.items.length > requestedLimit) {
      throw new ApiError("OSIRIS returned an incomplete or mismatched week batch.", {
         code: "UPSTREAM_INVALID_RESPONSE",
         status: 502,
      });
   }

   return rawData.items.map((week, index) => normalizeRosterWeekItem(week, requestedOffset + index));
}
