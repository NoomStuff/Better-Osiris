import { ApiError } from "./errors.js";

/** Null marks a required value that is missing or unreadable. Optional text is empty instead. */
export interface OsirisRosterEntry {
   id_rooster: string | null;
   datum: string | null;
   onderwerp: string;
   subonderwerp: string;
   tijd_vanaf: string | null;
   tijd_tm: string | null;
   locatie: string;
   locatie_adres: string;
   docenten: string[];
   status: string[];
   hasUnreadableStatus: boolean;
}

export interface OsirisDay {
   rooster: OsirisRosterEntry[];
}

export interface OsirisWeek {
   startdatum: string;
   dagen: OsirisDay[];
}

export interface OsirisRosterResponse {
   items: OsirisWeek[];
   offset: number;
}

const STATUS_FIELDS = ["status", "roosterstatus", "status_omschrijving", "statusomschrijving"] as const;

/** One unreadable row never fails the response. Its missing values are left for the normalizer to report. */
export function parseOsirisRosterResponse(value: unknown): OsirisRosterResponse {
   const record = readRecord(value, "response");
   return {
      items: readArray(record["items"], "items").map((item, index) => parseWeek(item, `items[${index}]`)),
      offset: readInteger(record["offset"], "offset"),
   };
}

function parseWeek(value: unknown, path: string): OsirisWeek {
   const record = readRecord(value, path);
   const startdatum = readDate(record["startdatum"]);
   if (!startdatum) throw invalidResponse(`${path}.startdatum must be a valid date.`);
   return { startdatum, dagen: readArray(record["dagen"], `${path}.dagen`).map(parseDay) };
}

function parseDay(value: unknown): OsirisDay {
   const day = isRecord(value) ? value : {};
   const datum = readDate(day["datum"]);
   // A day without a list may still have classes, so it counts as one row nobody can read.
   const rows: unknown[] = Array.isArray(day["rooster"]) ? day["rooster"] : [null];
   return { rooster: rows.map((row) => parseEntry(isRecord(row) ? row : {}, datum)) };
}

function parseEntry(record: Record<string, unknown>, day: string | null): OsirisRosterEntry {
   const hints = STATUS_FIELDS.map((key) => record[key] ?? "");
   const teachers: unknown[] = Array.isArray(record["docenten"]) ? record["docenten"] : [];
   return {
      id_rooster: readText(record["id_rooster"]) || null,
      datum: readDate(record["datum"]) ?? day,
      onderwerp: readText(record["onderwerp"]),
      subonderwerp: readText(record["subonderwerp"]),
      tijd_vanaf: readTime(record["tijd_vanaf"]),
      tijd_tm: readTime(record["tijd_tm"]),
      locatie: readText(record["locatie"]),
      locatie_adres: readText(record["locatie_adres"]),
      docenten: teachers.map((teacher) => (isRecord(teacher) ? readText(teacher["naam"]) : "")),
      status: hints.filter((hint) => typeof hint === "string"),
      hasUnreadableStatus: hints.some((hint) => typeof hint !== "string"),
   };
}

function isRecord(value: unknown): value is Record<string, unknown> {
   return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readRecord(value: unknown, path: string): Record<string, unknown> {
   if (!isRecord(value)) {
      throw invalidResponse(`${path} must be an object.`);
   }
   return value;
}

function readArray(value: unknown, path: string): unknown[] {
   if (!Array.isArray(value)) {
      throw invalidResponse(`${path} must be an array.`);
   }
   return value;
}

function readText(value: unknown) {
   return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function readTime(value: unknown) {
   const time = readText(value);
   const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time);
   return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 && Number(match[3] ?? 0) <= 59 ? time : null;
}

function readInteger(value: unknown, path: string) {
   if (typeof value !== "number" || !Number.isSafeInteger(value)) {
      throw invalidResponse(`${path} must be an integer.`);
   }
   return value;
}

function readDate(value: unknown) {
   // Other formats could parse with the day and month swapped.
   if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
   if (value.length > 10) return Number.isNaN(Date.parse(value)) ? null : value;
   const parsed = new Date(`${value}T00:00:00Z`);
   return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

function invalidResponse(message: string) {
   return new ApiError(`OSIRIS returned an invalid roster response: ${message}`, {
      code: "UPSTREAM_INVALID_RESPONSE",
      status: 502,
   });
}
