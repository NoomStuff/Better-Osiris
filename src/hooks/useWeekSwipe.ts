import { useMemo, useRef, type RefObject } from "react";
import type { DayPager } from "./useDayPager";
import { useHorizontalSwipe, type SwipeHandlers } from "./useHorizontalSwipe";

/** How far the view follows a swipe that will change week, relative to the finger. */
const FRAME_DRAG_RESISTANCE = 0.45;

/** Swiping the timetable pages through the days of a wide grid first, then changes week. */
export function useWeekSwipe(regionRef: RefObject<HTMLElement | null>, enabled: boolean, goPreviousWeek: () => boolean, goNextWeek: () => boolean) {
   const pagerRef = useRef<DayPager | null>(null);
   const handlers = useMemo<SwipeHandlers>(() => {
      const moveFrame = (offset: number, animate: boolean) => {
         const frame = regionRef.current?.querySelector<HTMLElement>(".app-content-frame");
         if (!frame) return;
         const from = frame.style.translate;
         frame.style.translate = offset ? `${offset}px 0` : "";
         if (animate && from) frame.animate([{ translate: from }, { translate: "0 0" }], { duration: 320, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" });
      };
      return {
         drag: (deltaX) => moveFrame((pagerRef.current?.drag(deltaX) ?? deltaX) * FRAME_DRAG_RESISTANCE, false),
         release: (direction, velocity) => {
            if (pagerRef.current?.release(direction, velocity)) {
               moveFrame(0, true);
               return true;
            }
            const moved = direction === "next" ? goNextWeek() : direction === "previous" ? goPreviousWeek() : false;
            if (!moved) moveFrame(0, true);
            return moved;
         },
      };
   }, [goNextWeek, goPreviousWeek, regionRef]);
   useHorizontalSwipe(regionRef, enabled, handlers);
   return pagerRef;
}
