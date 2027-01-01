import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { OsirisTokenSettings } from "../../shared/weeks";
import { canDragToBookmarks, isBrowserBesideHomeScreen } from "../lib/device";
import { clearAddressHash, getOfferedAccess, offerAccess, subscribeOfferedAccess, type IncomingAccess } from "../lib/incomingAccess";
import { BOOKMARK_HASH, BOOKMARK_READY, readBookmarkMessage } from "../lib/tokenBookmark";

/** Where a timetable is useful next, right after the first one arrived on this device. */
export type NextDevice = "home-screen" | "phone";

/** Takes in a timetable from the bookmark or from another device. A saved token is never replaced without asking. */
export function useAccessArrival(settings: OsirisTokenSettings | null, save: (incoming: IncomingAccess) => Promise<"saved" | "retry" | "failed">) {
   const offer = useSyncExternalStore(subscribeOfferedAccess, getOfferedAccess);
   const [nextDevice, setNextDevice] = useState<NextDevice | null>(null);
   const hasCustomToken = settings?.hasCustomToken === true;
   const ownHosts = settings?.ownHosts;

   const accept = useCallback(
      async (incoming: IncomingAccess) => {
         const result = await save(incoming);
         if (result !== "retry") offerAccess(null);
         if (result !== "saved" || hasCustomToken) return;
         if (incoming.kind === "token" && canDragToBookmarks()) setNextDevice("phone");
         if (incoming.kind === "handover" && isBrowserBesideHomeScreen()) setNextDevice("home-screen");
      },
      [hasCustomToken, save]
   );

   useEffect(() => {
      if (window.location.hash !== BOOKMARK_HASH || !ownHosts) return;
      const opener = window.opener as Window | null;
      if (!opener) {
         clearAddressHash();
         return;
      }
      const onMessage = (event: MessageEvent<unknown>) => {
         const access = event.source === opener ? readBookmarkMessage(event, ownHosts) : null;
         if (!access) return;
         window.removeEventListener("message", onMessage);
         window.opener = null;
         clearAddressHash();
         const incoming: IncomingAccess = { kind: "token", access };
         if (hasCustomToken) offerAccess(incoming);
         else void accept(incoming);
      };
      window.addEventListener("message", onMessage);
      // It only says that this page listens, so it may go to any site.
      opener.postMessage(BOOKMARK_READY, "*");
      return () => window.removeEventListener("message", onMessage);
   }, [accept, hasCustomToken, ownHosts]);

   return {
      offer: settings && offer,
      savedSchool: settings?.hasCustomToken ? settings.school : null,
      nextDevice,
      /** A reload would lose what arrived, also while it still waits for the settings. */
      isBusy: offer !== null || nextDevice !== null,
      isOpen: (settings !== null && offer !== null) || nextDevice !== null,
      accept,
      dismissOffer: useCallback(() => offerAccess(null), []),
      dismissNextDevice: useCallback(() => setNextDevice(null), []),
   };
}
export type AccessArrival = ReturnType<typeof useAccessArrival>;
