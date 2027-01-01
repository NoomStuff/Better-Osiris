export const MIN_WEEK_OFFSET = -1;
export const MIN_OSIRIS_WEEK_OFFSET = 0;
export const MAX_WEEK_OFFSET = 50;
export const MAX_WEEK_LIMIT = 5;

/** A token only ever goes to the school it was saved with, so the two travel together. */
export interface OsirisAccess {
   token: string;
   /** The host of the school's OSIRIS Student. */
   school: string;
}

export interface OsirisTokenSettings {
   hasCustomToken: boolean;
   hasBearerToken: boolean;
   contextId: string | null;
   /** The school of the saved token, or the default one. */
   school: string;
   defaultSchool: string;
   /** Schools outside the shared OSIRIS domain that this server accepts. */
   ownHosts: string[];
}

export interface RosterConfig {
   timeZone: string;
}

export interface OsirisTokenSaveResult extends OsirisTokenSettings {
   verifiedBatch: WeekBatch;
}

/** Opens the timetable of this device on another one, for a few minutes. */
export interface Handover {
   link: string;
   /** The link as a QR code, in SVG. */
   image: string;
   expiresInMs: number;
}

export type SourceClassStatus = "scheduled" | "cancelled";
export type ClassStatus = SourceClassStatus | "added" | "changed";

export interface ClassDetails {
   id: string;
   title: string;
   subject: string;
   start: string;
   end: string;
   teacher: string;
   room: string;
   location: string;
   description: string;
}

export type ClassSnapshot = ClassDetails & { status: SourceClassStatus };
export type SourceClass = ClassSnapshot;
export type Class = ClassDetails &
   ({ status: "scheduled" | "added"; previous?: never } | { status: "cancelled"; previous?: ClassSnapshot } | { status: "changed"; previous: ClassSnapshot });

export interface WeekMeta {
   offset: number;
   number: number;
   start: string;
   end: string;
}

/** What is known about a class OSIRIS listed with values the app can't read. `day` is an ISO date, `time` its start as HH:MM. */
export interface UnreadableClass {
   id: string | null;
   title: string;
   day: string | null;
   time: string | null;
}

export interface Week {
   week: WeekMeta;
   classes: Class[];
   /** An ID that is also in `classes` marks a class that is shown but may be out of date. Any other row is missing there. */
   unreadable?: UnreadableClass[];
}

export interface WeekBatch {
   weeks: Week[];
   offset: number;
   limit: number;
   /**
    * The IANA time zone the wall-clock times in this batch are expressed in. The server owns it;
    * the client must interpret every timezone-less class time against this zone.
    */
   timeZone: string;
   contextId: string;
   fetchedAt: number;
}
