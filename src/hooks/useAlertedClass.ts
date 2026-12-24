import { useCallback, useEffect, useState } from "react";
import { OPEN_CLASS_EVENT, openAlertedClass } from "../lib/notificationDelivery";

const CLASS_PARAM = "class";

/** The class a clicked notification points at. It waits here until its week has loaded. */
export function useAlertedClass() {
   const [classId, setClassId] = useState(() => new URLSearchParams(window.location.search).get(CLASS_PARAM));

   useEffect(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.has(CLASS_PARAM)) {
         url.searchParams.delete(CLASS_PARAM);
         history.replaceState(history.state, "", url);
      }
      const open = (event: Event) => {
         if (event instanceof CustomEvent && typeof event.detail === "string") setClassId(event.detail);
      };
      const receive = (event: MessageEvent<unknown>) => {
         const { data } = event;
         if (typeof data === "object" && data !== null && "classId" in data && typeof data.classId === "string") openAlertedClass(data.classId);
      };
      // Some shims expose only part of the container.
      const worker = "serviceWorker" in navigator && "addEventListener" in navigator.serviceWorker ? navigator.serviceWorker : null;
      window.addEventListener(OPEN_CLASS_EVENT, open);
      worker?.addEventListener("message", receive);
      return () => {
         window.removeEventListener(OPEN_CLASS_EVENT, open);
         worker?.removeEventListener("message", receive);
      };
   }, []);

   return { alertedClassId: classId, clearAlertedClass: useCallback(() => setClassId(null), []) };
}
