import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { haptic } from "../lib/haptics";

const MIN_DISTANCE_PX = 40;
const FLICK_DISTANCE_PX = 16;
const FLICK_SPEED_PX_PER_MS = 0.3;
const MAX_VERTICAL_DRIFT_PX = 72;
const LOCK_DISTANCE_PX = 10;

export type SwipeDirection = "previous" | "next";

export interface SwipeHandlers {
   /** Follows the finger once the gesture is clearly horizontal. */
   drag: (deltaX: number, region: HTMLElement) => void;
   /** Ends the gesture. A null direction means it should settle back. Returns true when something moved. */
   release: (direction: SwipeDirection | null, velocity: number, region: HTMLElement) => boolean;
}

interface SwipeStart {
   identifier: number;
   x: number;
   y: number;
   locked: boolean;
   lastX: number;
   lastTime: number;
   velocity: number;
}

export function useWeekSwipeNavigation(regionRef: RefObject<HTMLElement | null>, enabled: boolean, handlers: SwipeHandlers) {
   const startRef = useRef<SwipeStart | null>(null);
   const handlersRef = useRef(handlers);
   useLayoutEffect(() => {
      handlersRef.current = handlers;
   }, [handlers]);

   const settle = useCallback(
      (direction: SwipeDirection | null, velocity = 0) => {
         const region = regionRef.current;
         if (region && handlersRef.current.release(direction, velocity, region) && direction) haptic();
      },
      [regionRef]
   );

   const handleStart = useCallback((event: TouchEvent) => {
      const target = event.target;
      if (
         !(target instanceof Element) ||
         target.closest('input, textarea, select, [contenteditable="true"], [role="slider"], [role="switch"], [role="radiogroup"], .next-up')
      ) {
         startRef.current = null;
         return;
      }
      const touch = event.touches.length === 1 ? event.touches[0] : undefined;
      startRef.current = touch
         ? { identifier: touch.identifier, x: touch.clientX, y: touch.clientY, locked: false, lastX: touch.clientX, lastTime: event.timeStamp, velocity: 0 }
         : null;
   }, []);

   const handleMove = useCallback(
      (event: TouchEvent) => {
         const start = startRef.current;
         if (!start) return;
         const touch = event.touches.length === 1 ? event.touches[0] : undefined;
         if (touch?.identifier !== start.identifier) {
            startRef.current = null;
            if (start.locked) settle(null);
            return;
         }

         const deltaX = touch.clientX - start.x;
         const absX = Math.abs(deltaX);
         const absY = Math.abs(touch.clientY - start.y);
         if (!start.locked) {
            if (absY > 12 && absY > absX) {
               startRef.current = null;
               return;
            }
            if (absX < LOCK_DISTANCE_PX || absX < absY * 1.2) return;
            start.locked = true;
         }

         if (event.cancelable) event.preventDefault();
         const elapsed = event.timeStamp - start.lastTime;
         if (elapsed > 0) start.velocity = (touch.clientX - start.lastX) / elapsed;
         start.lastX = touch.clientX;
         start.lastTime = event.timeStamp;
         const region = regionRef.current;
         if (region) handlersRef.current.drag(deltaX, region);
      },
      [regionRef, settle]
   );

   const handleEnd = useCallback(
      (event: TouchEvent) => {
         const start = startRef.current;
         startRef.current = null;
         const touch = event.changedTouches.length === 1 ? event.changedTouches[0] : undefined;
         if (!start || start.identifier !== touch?.identifier) return;

         const deltaX = touch.clientX - start.x;
         const absX = Math.abs(deltaX);
         const absY = Math.abs(touch.clientY - start.y);
         const direction: SwipeDirection = deltaX < 0 ? "next" : "previous";
         // A finger that stopped before lifting has no speed left.
         if (event.timeStamp - start.lastTime > 60) start.velocity = 0;
         // Once the view follows the finger, a diagonal finish still counts.
         const isHorizontal = start.locked || (absY <= MAX_VERTICAL_DRIFT_PX && absX >= absY * 1.2);
         const isFlick = absX >= FLICK_DISTANCE_PX && Math.abs(start.velocity) >= FLICK_SPEED_PX_PER_MS && Math.sign(start.velocity) === Math.sign(deltaX);
         const commits = isHorizontal && (absX >= MIN_DISTANCE_PX || isFlick);
         if (commits || start.locked) settle(commits ? direction : null, start.locked ? start.velocity : 0);
      },
      [settle]
   );

   const handleCancel = useCallback(() => {
      const start = startRef.current;
      startRef.current = null;
      if (start?.locked) settle(null);
   }, [settle]);

   useLayoutEffect(() => {
      if (!enabled) {
         startRef.current = null;
         return;
      }

      const region = regionRef.current;
      if (!region) return;
      region.addEventListener("touchstart", handleStart, { passive: true });
      region.addEventListener("touchmove", handleMove, { passive: false });
      region.addEventListener("touchend", handleEnd, { passive: true });
      region.addEventListener("touchcancel", handleCancel, { passive: true });
      return () => {
         handleCancel();
         region.removeEventListener("touchstart", handleStart);
         region.removeEventListener("touchmove", handleMove);
         region.removeEventListener("touchend", handleEnd);
         region.removeEventListener("touchcancel", handleCancel);
      };
   }, [enabled, handleCancel, handleEnd, handleMove, handleStart, regionRef]);
}
