import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { SwipeDirection } from "./useWeekSwipeNavigation";

const SETTLE_MS = 280;

/** Lets a swipe move a sideways-clipped grid through its pages before it changes week. */
export interface DayPager {
   /** Follows the finger. Returns the part of `deltaX` the pager could not take because it reached an edge. */
   drag: (deltaX: number) => number;
   /** Settles on a page. Returns true when it turned to another page. */
   release: (direction: SwipeDirection | null) => boolean;
}

/** Full pages of `perPage` days. The last page ends on the last day, so it can share days with the one before. */
export function getDayPageStarts(count: number, perPage: number) {
   const starts: number[] = [];
   for (let start = 0; start < count - perPage; start += perPage) starts.push(start);
   starts.push(Math.max(0, count - perPage));
   return starts;
}

const getMaxScroll = (shell: HTMLElement) => shell.scrollWidth - shell.clientWidth;

function getPageLeft(shell: HTMLElement, start: number) {
   const dayWidth = shell.querySelector(".grid-header__day")?.getBoundingClientRect().width ?? 0;
   return Math.min(start * dayWidth, getMaxScroll(shell));
}

export function useDayPager(shellRef: RefObject<HTMLElement | null>, pageStarts: number[], initialPage: number, pagerRef?: RefObject<DayPager | null>) {
   const pageRef = useRef(initialPage);
   const dragBaseRef = useRef<number | null>(null);
   const frameRef = useRef(0);

   useLayoutEffect(() => {
      const shell = shellRef.current;
      if (!shell) return;
      pageRef.current = Math.min(pageRef.current, pageStarts.length - 1);
      const align = () => {
         cancelAnimationFrame(frameRef.current);
         shell.scrollLeft = getPageLeft(shell, pageStarts[pageRef.current] ?? 0);
      };
      align();
      window.addEventListener("resize", align);
      return () => {
         window.removeEventListener("resize", align);
         cancelAnimationFrame(frameRef.current);
      };
   }, [pageStarts, shellRef]);

   useEffect(() => {
      if (!pagerRef) return;
      const getPagedShell = () => {
         const shell = shellRef.current;
         return shell && getMaxScroll(shell) > 1 ? shell : null;
      };
      const settleTo = (shell: HTMLElement, left: number) => {
         cancelAnimationFrame(frameRef.current);
         const from = shell.scrollLeft;
         if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(left - from) < 1) {
            shell.scrollLeft = left;
            return;
         }
         const startTime = performance.now();
         const step = (time: number) => {
            const progress = Math.min(1, (time - startTime) / SETTLE_MS);
            shell.scrollLeft = from + (left - from) * (1 - (1 - progress) ** 3);
            if (progress < 1) frameRef.current = requestAnimationFrame(step);
         };
         frameRef.current = requestAnimationFrame(step);
      };

      pagerRef.current = {
         drag(deltaX) {
            const shell = getPagedShell();
            if (!shell) return deltaX;
            cancelAnimationFrame(frameRef.current);
            dragBaseRef.current ??= shell.scrollLeft;
            const left = Math.min(Math.max(dragBaseRef.current - deltaX, 0), getMaxScroll(shell));
            shell.scrollLeft = left;
            return deltaX - (dragBaseRef.current - left);
         },
         release(direction) {
            dragBaseRef.current = null;
            const shell = getPagedShell();
            if (!shell) return false;
            const target = pageRef.current + (direction === "next" ? 1 : direction === "previous" ? -1 : 0);
            const turned = target !== pageRef.current && target >= 0 && target < pageStarts.length;
            if (turned) pageRef.current = target;
            settleTo(shell, getPageLeft(shell, pageStarts[pageRef.current] ?? 0));
            return turned;
         },
      };
      return () => {
         pagerRef.current = null;
      };
   }, [pageStarts, pagerRef, shellRef]);
}
