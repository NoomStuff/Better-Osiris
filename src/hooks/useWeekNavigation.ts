import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { shiftCalendarDate, weekDistance } from "../../shared/calendar";
import { onSessionInvalidated } from "../lib/sessionStore";
import { getLocalWeekStartIso } from "../lib/date";
import type { PageState } from "../lib/pageState";
import { isRosterTimeZoneKnown } from "../lib/rosterTimeZone";
import type { WeekRepositoryOptions } from "../lib/weekRepository";
import { formatWeekLabel, getOffsetAfterRollover } from "../lib/weekPolicy";
import { useWeeks } from "./useWeeks";

export type WeekTransitionDirection = "default" | "previous" | "next" | "settled";

/** The saved week as an offset from today. A phone can finish a background reload days after it started. */
function getRestoredOffset(week: PageState["week"]) {
   if (!week || !isRosterTimeZoneKnown()) return null;
   const weeksPassed = weekDistance(week.anchor, getLocalWeekStartIso(new Date()));
   return weeksPassed === 0 ? week.offset : getOffsetAfterRollover(week.offset, weeksPassed);
}

/**
 * Owns which week is shown and every way of moving between weeks: buttons, shortcuts, the
 * chooser, startup Home seeking and session resets. `onNavigate` runs on each user-visible move.
 */
export function useWeekNavigation(options: WeekRepositoryOptions, onNavigate: () => void, restoredWeek: PageState["week"] = null) {
   const [restoredOffset] = useState(() => getRestoredOffset(restoredWeek));
   const [weekOffset, setWeekOffset] = useState(restoredOffset ?? 0);
   const weekOffsetRef = useRef(weekOffset);
   const [transition, setTransition] = useState<WeekTransitionDirection>(restoredOffset === null ? "default" : "settled");
   const [seekingHome, setSeekingHome] = useState(restoredOffset === null);
   // Bumped whenever Home is applied, so the agenda re-applies its automatic folding.
   const [homeRevision, setHomeRevision] = useState(restoredOffset === null ? 0 : 1);
   const weeks = useWeeks(weekOffset, options);
   const { anchor, homeWeekOffset, homePendingOffset, previousWeekOffset, nextWeekOffset, isWeekNavigable, loading, title } = weeks;

   // Offsets count from the calendar week, so a new week changes which week each one means.
   const [seenAnchor, setSeenAnchor] = useState(anchor);
   if (seenAnchor !== anchor) {
      setSeenAnchor(anchor);
      if (seenAnchor && anchor) {
         const offset = getOffsetAfterRollover(weekOffset, weekDistance(seenAnchor, anchor));
         setWeekOffset(offset ?? 0);
         if (offset === null) setSeekingHome(true);
      }
   }
   useLayoutEffect(() => {
      weekOffsetRef.current = weekOffset;
   }, [weekOffset]);

   const selectWeek = useCallback(
      (next: number, direction: WeekTransitionDirection = "default") => {
         setSeekingHome(false);
         if (next === weekOffsetRef.current) return false;
         weekOffsetRef.current = next;
         /* Week changes play the .view-enter animation on the frame itself, under the toolbar. The
            View Transition snapshot system is parked: its top layer covered the mobile toolbar on
            every real browser and no layering or containment trick fixed it. Restoring the
            startViewTransition branch from git history brings the overlap back with it. */
         setTransition(direction);
         setWeekOffset(next);
         onNavigate();
         return true;
      },
      [onNavigate]
   );

   const showHome = useCallback(
      (offset: number) => {
         selectWeek(offset);
         setHomeRevision((revision) => revision + 1);
      },
      [selectWeek]
   );

   useEffect(() => {
      if (!seekingHome) return;
      const target = homeWeekOffset ?? homePendingOffset;
      if (target === null) return;
      const timer = window.setTimeout(() => {
         if (homeWeekOffset !== null) {
            showHome(target);
         } else {
            // Follow the week being checked, without treating it as a user selection.
            weekOffsetRef.current = target;
            setWeekOffset(target);
         }
      }, 0);
      return () => window.clearTimeout(timer);
   }, [seekingHome, homeWeekOffset, homePendingOffset, showHome]);

   useEffect(
      () =>
         onSessionInvalidated(() => {
            onNavigate();
            selectWeek(0);
            setSeekingHome(true);
         }),
      [onNavigate, selectWeek]
   );

   const goPreviousWeek = useCallback(
      () => (previousWeekOffset === null ? false : selectWeek(previousWeekOffset, "previous")),
      [previousWeekOffset, selectWeek]
   );
   const goNextWeek = useCallback(() => (nextWeekOffset === null ? false : selectWeek(nextWeekOffset, "next")), [nextWeekOffset, selectWeek]);
   const goHome = useCallback(() => {
      onNavigate();
      if (homeWeekOffset === null) setSeekingHome(true);
      else showHome(homeWeekOffset);
   }, [homeWeekOffset, onNavigate, showHome]);
   const goToWeek = useCallback(
      (target: number, direction: WeekTransitionDirection = "default") => {
         if (isWeekNavigable(target)) selectWeek(target, direction);
      },
      [isWeekNavigable, selectWeek]
   );

   const [announcement, setAnnouncement] = useState("");
   const lastAnnouncedWeek = useRef<string | null>(null);
   useEffect(() => {
      if (loading) return;
      const key = `${weekOffset}:${title}`;
      const isFirstOrRepeat = lastAnnouncedWeek.current === null || lastAnnouncedWeek.current === key;
      lastAnnouncedWeek.current = key;
      if (!isFirstOrRepeat) setAnnouncement(`${formatWeekLabel(weekOffset)}, ${title}`);
   }, [loading, title, weekOffset]);

   const weekStart = anchor ? shiftCalendarDate(anchor, weekOffset * 7) : null;
   return { ...weeks, weekOffset, weekStart, transition, setTransition, homeRevision, announcement, selectWeek, goPreviousWeek, goNextWeek, goHome, goToWeek };
}
