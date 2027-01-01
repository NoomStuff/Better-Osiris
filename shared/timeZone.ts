const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const partFormatters = new Map<string, Intl.DateTimeFormat>();

export function isValidTimeZone(value: string) {
   try {
      resolveCanonicalTimeZone(value);
      return true;
   } catch {
      return false;
   }
}

/** Resolves any accepted time zone spelling (case, alias, offset) to its canonical IANA name. Throws for unknown zones. */
export function resolveCanonicalTimeZone(value: string) {
   return getZoneDateFormatter(value).resolvedOptions().timeZone;
}

/** Cached en-CA date-only formatter per zone. */
export function getZoneDateFormatter(timeZone: string) {
   let formatter = dateFormatters.get(timeZone);
   if (!formatter) {
      formatter = new Intl.DateTimeFormat("en-CA", {
         timeZone,
         year: "numeric",
         month: "2-digit",
         day: "2-digit",
      });
      dateFormatters.set(timeZone, formatter);
   }
   return formatter;
}

/** Reads a zoneless roster time as wall time in the zone. A time with its own zone keeps it. */
export function resolveWallTime(isoDateTime: string, timeZone: string) {
   if (/T.*(Z|[+-]\d{2}:\d{2})$/.test(isoDateTime)) return Date.parse(isoDateTime);
   const wallTimeAsUtc = Date.parse(`${isoDateTime}Z`);
   const firstGuess = wallTimeAsUtc - getZoneOffset(wallTimeAsUtc, timeZone);
   // The second pass corrects times close to a daylight saving change.
   return wallTimeAsUtc - getZoneOffset(firstGuess, timeZone);
}

function getZoneOffset(instant: number, timeZone: string) {
   const { year, month, day, hour, minute, second } = getZoneParts(instant, timeZone);
   return Date.UTC(year, month - 1, day, hour, minute, second) - instant;
}

export function getZoneParts(instant: number, timeZone: string) {
   let formatter = partFormatters.get(timeZone);
   if (!formatter) {
      formatter = new Intl.DateTimeFormat("en-CA", {
         timeZone,
         year: "numeric",
         month: "2-digit",
         day: "2-digit",
         hour: "2-digit",
         minute: "2-digit",
         second: "2-digit",
         hourCycle: "h23",
      });
      partFormatters.set(timeZone, formatter);
   }
   const parts = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
   for (const { type, value } of formatter.formatToParts(instant)) {
      if (type in parts) parts[type as keyof typeof parts] = Number(value);
   }
   return parts;
}
