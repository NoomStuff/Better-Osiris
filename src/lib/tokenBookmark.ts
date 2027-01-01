import { getSchoolHostPattern, parseSchool } from "../../shared/school";
import { TIMETABLE_PAGE, TIMETABLE_PATH } from "../../shared/timetableRequest";
import type { OsirisAccess } from "../../shared/weeks";
import { grabToken } from "./tokenBookmarkScript";

export const BOOKMARK_HASH = "#bookmark";
export const BOOKMARK_READY = "better-osiris:ready";
const TOKEN_MESSAGE = "better-osiris:token";

/** The whole script travels inside the bookmark, so nothing loads on the OSIRIS page. */
export function buildTokenBookmark(appOrigin: string, ownHosts: readonly string[]) {
   const options = {
      app: appOrigin,
      hosts: getSchoolHostPattern(ownHosts),
      timetable: TIMETABLE_PATH,
      page: TIMETABLE_PAGE,
      hash: BOOKMARK_HASH,
      ready: BOOKMARK_READY,
      message: TOKEN_MESSAGE,
   };
   return `javascript:${encodeURIComponent(`(${grabToken.toString()})(${JSON.stringify(options)})`)}`;
}

/** The browser vouches for the origin, which makes it the school of the token. Anything but a known school gets no answer. */
export function readBookmarkMessage({ data, origin }: Pick<MessageEvent<unknown>, "data" | "origin">, ownHosts: readonly string[]): OsirisAccess | null {
   const message = data as { type?: unknown; token?: unknown } | null;
   const school = parseSchool(origin, ownHosts);
   if (!school || origin !== `https://${school}` || message?.type !== TOKEN_MESSAGE || typeof message.token !== "string") return null;
   return { token: message.token, school };
}
