import { useEffect, useRef, type RefObject } from "react";

const LOCK_DISTANCE_PX = 8;
const DISMISS_FRACTION = 0.25;
const FLICK_DISTANCE_PX = 24;
const FLICK_SPEED_PX_PER_MS = 0.5;
const SETTLE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

interface SheetGesture {
   identifier: number;
   x: number;
   y: number;
   locked: boolean;
   offset: number;
   lastY: number;
   lastTime: number;
   velocity: number;
}

/**
 * Lets a sheet be dragged down with the finger and dismissed past a quarter of its height or with a
 * flick. A drag that starts in `scrollerSelector` only moves the sheet while that scroller is at its top.
 */
export function useSheetSwipe(
   rootRef: RefObject<HTMLElement | null>,
   sheetRef: RefObject<HTMLElement | null>,
   enabled: boolean,
   scrollerSelector: string | undefined,
   onDismiss: () => void
) {
   const onDismissRef = useRef(onDismiss);

   useEffect(() => {
      onDismissRef.current = onDismiss;
   }, [onDismiss]);

   useEffect(() => {
      const root = rootRef.current;
      const sheet = sheetRef.current;
      if (!enabled || !root || !sheet) return;
      const backdrop = root.querySelector<HTMLElement>(":scope > .overlay-panel__backdrop");
      const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let gesture: SheetGesture | null = null;

      const setOffset = (offset: number) => {
         sheet.style.translate = offset > 0 ? `0 ${offset}px` : "";
         if (backdrop) backdrop.style.opacity = offset > 0 ? String(1 - Math.min(1, offset / sheet.offsetHeight) * 0.8) : "";
      };

      const handleStart = (event: TouchEvent) => {
         const target = event.target;
         const touch = event.touches.length === 1 ? event.touches[0] : undefined;
         const scroller = target instanceof Element && scrollerSelector ? target.closest(scrollerSelector) : null;
         const canDrag =
            touch &&
            target instanceof Element &&
            sheet.contains(target) &&
            !target.closest('input, textarea, select, [role="slider"]') &&
            (!scroller || scroller.scrollTop <= 0);
         gesture = canDrag
            ? {
                 identifier: touch.identifier,
                 x: touch.clientX,
                 y: touch.clientY,
                 locked: false,
                 offset: 0,
                 lastY: touch.clientY,
                 lastTime: event.timeStamp,
                 velocity: 0,
              }
            : null;
      };

      const handleMove = (event: TouchEvent) => {
         if (!gesture) return;
         const touch = [...event.touches].find((candidate) => candidate.identifier === gesture?.identifier);
         if (!touch) return;
         const deltaX = touch.clientX - gesture.x;
         const deltaY = touch.clientY - gesture.y;
         if (!gesture.locked) {
            if (deltaY < -LOCK_DISTANCE_PX || (Math.abs(deltaX) > LOCK_DISTANCE_PX && Math.abs(deltaX) > deltaY)) {
               gesture = null;
               return;
            }
            if (deltaY < LOCK_DISTANCE_PX) return;
            gesture.locked = true;
            sheet.getAnimations().forEach((animation) => animation.id === "sheet-settle" && animation.cancel());
         }

         if (event.cancelable) event.preventDefault();
         const elapsed = event.timeStamp - gesture.lastTime;
         if (elapsed > 0) gesture.velocity = (touch.clientY - gesture.lastY) / elapsed;
         gesture.lastY = touch.clientY;
         gesture.lastTime = event.timeStamp;
         gesture.offset = Math.max(0, deltaY);
         setOffset(gesture.offset);
      };

      const finish = (allowDismiss: boolean) => {
         const ended = gesture;
         gesture = null;
         if (!ended?.locked) return;
         const { offset } = ended;
         const height = sheet.offsetHeight;
         const dismiss = allowDismiss && (offset > height * DISMISS_FRACTION || (offset > FLICK_DISTANCE_PX && ended.velocity > FLICK_SPEED_PX_PER_MS));
         if (dismiss) {
            sheet.style.translate = `0 ${height + 24}px`;
            if (!reducedMotion()) {
               sheet.animate([{ translate: `0 ${offset}px` }, { translate: `0 ${height + 24}px` }], { duration: 240, easing: SETTLE_EASING });
               backdrop?.animate([{ opacity: backdrop.style.opacity || 1 }, { opacity: 0 }], { duration: 240, fill: "forwards" });
            }
            onDismissRef.current();
            return;
         }
         setOffset(0);
         if (reducedMotion()) return;
         sheet.animate([{ translate: `0 ${offset}px` }, { translate: "0 0" }], { id: "sheet-settle", duration: 300, easing: SETTLE_EASING });
         backdrop?.animate([{ opacity: 1 - Math.min(1, offset / height) * 0.8 }, { opacity: 1 }], { duration: 300, easing: SETTLE_EASING });
      };

      const handleEnd = () => finish(true);
      const handleCancel = () => finish(false);

      root.addEventListener("touchstart", handleStart, { passive: true });
      root.addEventListener("touchmove", handleMove, { passive: false });
      root.addEventListener("touchend", handleEnd, { passive: true });
      root.addEventListener("touchcancel", handleCancel, { passive: true });
      return () => {
         root.removeEventListener("touchstart", handleStart);
         root.removeEventListener("touchmove", handleMove);
         root.removeEventListener("touchend", handleEnd);
         root.removeEventListener("touchcancel", handleCancel);
      };
   }, [enabled, rootRef, scrollerSelector, sheetRef]);
}
