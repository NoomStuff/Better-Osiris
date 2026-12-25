import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "../lib/motion";
import type { SwipeDirection } from "./useHorizontalSwipe";

/** How far ahead a release is projected, so a hard swipe travels further than a gentle one. */
const PROJECTION_MS = 240;
/** The hour column stays on screen once the card's left edge has slid past the screen edge. */
const SCREEN_EDGE_OFFSET_PX = 11;

/** Lets a swipe slide a grid card wider than the screen through its days before it changes week. */
export interface DayPager {
   /** Follows the finger. Returns the part of `deltaX` the card could not take because it reached an edge. */
   drag: (deltaX: number) => number;
   /** Settles on a day. Returns true when it moved to another day, false when it was already at that edge. */
   release: (direction: SwipeDirection | null, velocity: number) => boolean;
}

/** The day the grid rests on, and the date it was put there. */
export interface GridDay {
   index: number;
   today: string;
}

interface DayPagerOptions {
   dayCount: number;
   enabled: boolean;
   /** The day the grid rests on, kept across weeks. */
   dayRef: RefObject<GridDay | null>;
   keepsDay: boolean;
   pagerRef: RefObject<DayPager | null>;
   todayKey: string;
   /** Where today sits in the shown week, or -1. The grid opens there and moves there once a new day starts. */
   todayIndex: number;
}

interface Layout {
   max: number;
   stops: number[];
}

function moveTo(shell: HTMLElement, position: number) {
   shell.style.translate = position ? `${-position}px 0` : "";
   shell.style.setProperty("--pager-shift", `${Math.max(0, position - SCREEN_EDGE_OFFSET_PX)}px`);
}

/** One stop per day, clamped to the last position the card can reach. */
function measure(shell: HTMLElement, dayCount: number): Layout {
   const frame = shell.parentElement;
   const max = frame ? Math.max(0, shell.offsetWidth - frame.offsetWidth) : 0;
   const dayWidth = shell.querySelector(".grid-header__day")?.getBoundingClientRect().width ?? 0;
   const stops: number[] = [];
   for (let day = 0; day < dayCount; day += 1) {
      const stop = Math.min(day * dayWidth, max);
      if (stops.length === 0 || stop - (stops.at(-1) ?? 0) > 1) stops.push(stop);
   }
   return { max, stops };
}

const nearestStop = (stops: number[], position: number) =>
   stops.reduce((best, stop, index) => (Math.abs(stop - position) < Math.abs((stops[best] ?? 0) - position) ? index : best), 0);

/**
 * Slides the grid card sideways by translating it, pinning the hour column to the screen edge.
 * `dayRef` holds the day the card rests on, so the next week can open on the same days.
 */
export function useDayPager(shellRef: RefObject<HTMLElement | null>, { dayCount, enabled, dayRef, keepsDay, pagerRef, todayKey, todayIndex }: DayPagerOptions) {
   const positionRef = useRef(0);
   const stopRef = useRef<number | null>(null);
   const followedTodayRef = useRef<string | null>(null);
   const dragBaseRef = useRef<number | null>(null);
   const frameRef = useRef(0);

   useLayoutEffect(() => {
      const shell = shellRef.current;
      if (!shell) return;
      if (todayIndex >= 0 && followedTodayRef.current !== todayKey) {
         followedTodayRef.current = todayKey;
         stopRef.current = keepsDay && dayRef.current?.today === todayKey ? dayRef.current.index : todayIndex;
      }
      const apply = (position: number) => {
         positionRef.current = position;
         moveTo(shell, position);
      };
      const align = () => {
         cancelAnimationFrame(frameRef.current);
         if (!enabled) {
            apply(0);
            return;
         }
         const { stops } = measure(shell, dayCount);
         const day = stopRef.current ?? (keepsDay ? dayRef.current?.index : null) ?? 0;
         const stop = Math.min(day, stops.length - 1);
         stopRef.current = stop;
         // Another week cannot follow today, so its day stays marked as old for when that week becomes this one.
         dayRef.current = { index: stop, today: todayIndex < 0 && dayRef.current ? dayRef.current.today : todayKey };
         apply(stops[stop] ?? 0);
      };
      align();
      window.addEventListener("resize", align);
      return () => {
         window.removeEventListener("resize", align);
         cancelAnimationFrame(frameRef.current);
      };
   }, [dayCount, dayRef, enabled, keepsDay, shellRef, todayIndex, todayKey]);

   useEffect(() => {
      const getShell = () => {
         const shell = shellRef.current;
         return enabled && shell && measure(shell, dayCount).max > 1 ? shell : null;
      };
      const apply = (shell: HTMLElement, position: number) => {
         positionRef.current = position;
         moveTo(shell, position);
      };
      // A lightly damped spring that starts at the finger's speed, so a release never stalls or jumps.
      const settleTo = (shell: HTMLElement, target: number, velocity: number) => {
         cancelAnimationFrame(frameRef.current);
         if (prefersReducedMotion()) {
            apply(shell, target);
            return;
         }
         let offset = positionRef.current - target;
         let speed = velocity * 1000;
         let last = performance.now();
         const frequency = 15;
         const damping = 0.86;
         const step = (time: number) => {
            const elapsed = Math.min(0.032, (time - last) / 1000);
            last = time;
            for (let substep = 0; substep < 4; substep += 1) {
               const dt = elapsed / 4;
               speed += (-frequency * frequency * offset - 2 * damping * frequency * speed) * dt;
               offset += speed * dt;
            }
            const done = Math.abs(offset) < 0.4 && Math.abs(speed) < 20;
            apply(shell, done ? target : target + offset);
            if (!done) frameRef.current = requestAnimationFrame(step);
         };
         frameRef.current = requestAnimationFrame(step);
      };

      pagerRef.current = {
         drag(deltaX) {
            const shell = getShell();
            if (!shell) return deltaX;
            cancelAnimationFrame(frameRef.current);
            dragBaseRef.current ??= positionRef.current;
            const { max } = measure(shell, dayCount);
            const position = Math.min(Math.max(dragBaseRef.current - deltaX, 0), max);
            apply(shell, position);
            return deltaX - (dragBaseRef.current - position);
         },
         release(direction, velocity) {
            const base = dragBaseRef.current ?? positionRef.current;
            dragBaseRef.current = null;
            const shell = getShell();
            if (!shell) return false;
            const { stops } = measure(shell, dayCount);
            const from = nearestStop(stops, base);
            let target = from;
            if (direction === "next") target = Math.max(nearestStop(stops, positionRef.current - velocity * PROJECTION_MS), from + 1);
            if (direction === "previous") target = Math.min(nearestStop(stops, positionRef.current - velocity * PROJECTION_MS), from - 1);
            const moved = target >= 0 && target < stops.length && target !== from;
            if (!moved) target = from;
            stopRef.current = target;
            dayRef.current = { index: target, today: todayKey };
            settleTo(shell, stops[target] ?? 0, -velocity);
            return moved;
         },
      };
      return () => {
         pagerRef.current = null;
      };
   }, [dayCount, dayRef, enabled, pagerRef, shellRef, todayKey]);
}
