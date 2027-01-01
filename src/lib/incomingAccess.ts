import { readHandoverHash } from "../../shared/handoverLink";
import type { OsirisAccess } from "../../shared/weeks";

/** A timetable that arrived from somewhere else, either with its token or as a code that only the server can open. */
export type IncomingAccess = { kind: "token"; access: OsirisAccess } | { kind: "handover"; code: string };

let offer: IncomingAccess | null = null;
const listeners = new Set<() => void>();

export const getOfferedAccess = () => offer;
export function subscribeOfferedAccess(listener: () => void) {
   listeners.add(listener);
   return () => {
      listeners.delete(listener);
   };
}

/** Asks the user before anything is saved. Null withdraws the question. */
export function offerAccess(incoming: IncomingAccess | null) {
   offer = incoming;
   listeners.forEach((listener) => listener());
}

/** Takes the code of a link out of the address bar before the first paint, and when a link lands in a page that is already open. */
export function watchHandoverLinks() {
   const take = () => {
      const code = readHandoverHash(window.location.hash);
      if (code === null) return;
      clearAddressHash();
      offerAccess({ kind: "handover", code });
   };
   take();
   window.addEventListener("hashchange", take);
}

export function clearAddressHash() {
   history.replaceState(history.state, "", window.location.pathname + window.location.search);
}
