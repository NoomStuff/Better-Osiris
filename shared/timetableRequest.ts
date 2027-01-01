/**
 * Part of the path of every timetable request. Other pages of OSIRIS send bearer tokens to the same host that don't open the
 * timetable. It is text, so the bookmark can take the same check to the OSIRIS page.
 */
export const TIMETABLE_PATH = "/rooster(?:/|$)";

/** The page of OSIRIS that loads the timetable. */
export const TIMETABLE_PAGE = "/rooster";

/** Whether an address names a page of its own that isn't the timetable. A host alone says nothing about it. */
export function isOtherPage(address: URL) {
   return address.pathname !== "/" && !new RegExp(TIMETABLE_PATH, "i").test(address.pathname);
}
