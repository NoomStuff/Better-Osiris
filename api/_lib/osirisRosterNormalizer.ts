import type { SourceClass, SourceClassStatus, UnreadableClass, Week } from "../../shared/weeks.js";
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

function padTime(time: string) {
   const [hours = "", minutes = "", seconds = "00"] = time.split(":");
   return `${hours.padStart(2, "0")}:${minutes}:${seconds}`;
}

/** The row as a class when its ID, day and times are all known, and what is known about it when they are not. */
function normalizeEntry(item: OsirisRosterEntry, week: Week["week"]): { schoolClass: SourceClass | null; known: UnreadableClass } {
   const parsed = splitSubject(item.onderwerp.trim() ? item.onderwerp : item.subonderwerp);
   const date = item.datum && toDateOnly(item.datum);
   const day = date && date >= week.start && date <= week.end ? date : null;
   const from = item.tijd_vanaf && padTime(item.tijd_vanaf);
   const until = item.tijd_tm && padTime(item.tijd_tm);
   // An end before the start leaves no way to tell which of the two is wrong.
   const time = from && (!until || until >= from) ? from.slice(0, 5) : null;
   const known = { id: item.id_rooster, title: parsed.title, day, time };
   if (!item.id_rooster || !day || !from || !until || until <= from) return { schoolClass: null, known };

   return {
      schoolClass: {
         id: item.id_rooster,
         title: parsed.title || "Untitled class",
         subject: parsed.subject,
         start: `${day}T${from}`,
         end: `${day}T${until}`,
         teacher: item.docenten
            .map((teacher) => teacher.trim())
            .filter(Boolean)
            .join(", "),
         room: item.locatie.trim(),
         location: item.locatie_adres.trim() || item.locatie.trim(),
         description: item.subonderwerp.trim() || parsed.description,
         status: resolveClassStatus(item),
      },
      known,
   };
}

function resolveClassStatus(item: OsirisRosterEntry): SourceClassStatus {
   if (item.status.some((hint) => /cancel|vervallen|geannuleerd/i.test(hint))) {
      return "cancelled";
   }

   // "changed" is a client-side diff state. Upstream wording is not stable enough to
   // manufacture that state without the previous class snapshot the UI requires.
   return "scheduled";
}

function normalizeRosterWeekItem(item: OsirisWeek, requestedOffset: number, seen: Map<string, SourceClass>): Week {
   const start = toDateOnly(item.startdatum);
   const week = { offset: requestedOffset, number: isoWeekNumber(start), start, end: shiftCalendarDate(start, 6) };
   const classes: SourceClass[] = [];
   const unreadable: UnreadableClass[] = [];
   for (const row of item.dagen.flatMap((day) => day.rooster)) {
      const { schoolClass, known } = normalizeEntry(row, week);
      const twin = schoolClass && seen.get(schoolClass.id);
      if (!schoolClass || (row.hasUnreadableStatus && schoolClass.status !== "cancelled")) unreadable.push(known);
      if (schoolClass && !twin) {
         seen.set(schoolClass.id, schoolClass);
         classes.push(schoolClass);
      } else if (twin && JSON.stringify(twin) !== JSON.stringify(schoolClass)) {
         // Two versions of one class at the same time contradict each other. At another time it is a class of its own.
         unreadable.push(twin.start === schoolClass.start ? known : { ...known, id: null });
      }
   }
   return { week, classes, ...(unreadable.length ? { unreadable } : {}) };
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

   const seen = new Map<string, SourceClass>();
   const weeks = rawData.items.map((week, index) => normalizeRosterWeekItem(week, requestedOffset + index, seen));
   // One bad row is a bad row. Several without a single good one means the format changed.
   if (seen.size === 0 && weeks.flatMap((week) => week.unreadable ?? []).length > 1) {
      throw new ApiError("OSIRIS returned no readable classes.", { code: "UPSTREAM_INVALID_RESPONSE", status: 502 });
   }
   return weeks;
}
