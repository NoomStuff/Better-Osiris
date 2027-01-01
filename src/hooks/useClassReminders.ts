import { useEffect, useMemo } from "react";
import { CLASS_PUSH_EVENT, syncClassPush } from "../lib/classPush";
import { getNextReminderCheckDelay, getPageReminderMinutes, notifyUpcomingClasses } from "../lib/classReminders";
import { ROSTER_BATCH_SIZE } from "../lib/weekPolicy";
import type { Week } from "../types/weeks";

export function useClassReminders(weeks: readonly Week[], contextId: string | null, enabled: boolean) {
   // The server planned around these times, so it has to hear about a class that moves.
   const plannedTimes = useMemo(
      () =>
         weeks
            .filter(({ week }) => week.offset >= 0 && week.offset < ROSTER_BATCH_SIZE)
            .flatMap(({ classes }) => classes.filter(({ status }) => status !== "cancelled").map(({ start }) => start))
            .join(),
      [weeks]
   );
   useEffect(() => {
      if (contextId && !enabled) return;
      const sync = () => void syncClassPush();
      sync();
      window.addEventListener("notificationpreferenceschange", sync);
      return () => window.removeEventListener("notificationpreferenceschange", sync);
   }, [enabled, contextId, plannedTimes]);

   useEffect(() => {
      if (!enabled || !contextId) return;
      let active = true;
      const classes = weeks.flatMap((week) => week.classes);
      let timer: ReturnType<typeof setTimeout>;
      const check = () => {
         clearTimeout(timer);
         void notifyUpcomingClasses(classes, contextId, () => active);
         const delay = getNextReminderCheckDelay(classes, getPageReminderMinutes() * 60_000, Date.now());
         if (delay === null) return;
         // Sleep until the next due moment. One second keeps timing stable, one day
         // bounds the wait so clock changes and far-future classes cannot stall the chain.
         timer = setTimeout(check, Math.min(Math.max(delay, 1_000), 24 * 60 * 60_000));
      };
      check();
      window.addEventListener("storage", check);
      window.addEventListener("notificationpreferenceschange", check);
      window.addEventListener(CLASS_PUSH_EVENT, check);
      window.addEventListener("pageshow", check);
      document.addEventListener("visibilitychange", check);
      return () => {
         active = false;
         clearTimeout(timer);
         window.removeEventListener("storage", check);
         window.removeEventListener("notificationpreferenceschange", check);
         window.removeEventListener(CLASS_PUSH_EVENT, check);
         window.removeEventListener("pageshow", check);
         document.removeEventListener("visibilitychange", check);
      };
   }, [weeks, enabled, contextId]);
}
