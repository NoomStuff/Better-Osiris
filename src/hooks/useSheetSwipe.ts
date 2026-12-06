import { useEffect, useRef, type RefObject } from "react";

const LOCK_DISTANCE_PX = 8;
/** How far ahead a release is projected, so a flick counts for where it was heading. */
const PROJECTION_MS = 180;
const DISMISS_FRACTION = 0.45;
/** Upward speed that always keeps the sheet open, however far down it is. */
const KEEP_SPEED_PX_PER_MS = -0.1;
const DISMISS_SPEED_PX_PER_MS = 0.7;
const OVERSWIPE_PX = 80;
const FRAME_MS = 1000 / 60;

interface SheetGesture {
   identifier: number;
   x: number;
   y: number;
   locked: boolean;
   canScrollContent: boolean;
   offset: number;
   lastY: number;
   lastTime: number;
   velocity: number;
}

/** Resists past the resting point the way iOS scroll views do: easy at first, never past OVERSWIPE_PX. */
const rubberBand = (distance: number) => (1 - 1 / ((distance * 0.55) / OVERSWIPE_PX + 1)) * OVERSWIPE_PX;

/** Samples a damped spring from `from` to `to`, starting at `velocity` px/ms, as linear keyframes. */
function springFrames(from: number, to: number, velocity: number, dampingRatio = 0.78, frequency = 17) {
   const frames = [from];
   let position = from - to;
   let speed = velocity * 1000;
   for (let time = 0; time < 1200; time += FRAME_MS) {
      for (let step = 0; step < 4; step += 1) {
         const dt = FRAME_MS / 4000;
         speed += (-frequency * frequency * position - 2 * dampingRatio * frequency * speed) * dt;
         position += speed * dt;
      }
      frames.push(to + position);
      if (Math.abs(position) < 0.4 && Math.abs(speed) < 20) break;
   }
   frames[frames.length - 1] = to;
   return { keyframes: frames.map((value) => ({ translate: `0 ${value.toFixed(2)}px` })), duration: (frames.length - 1) * FRAME_MS };
}

/**
 * Lets a sheet follow the finger down and dismisses it when the release, projected by its speed,
 * lands past the middle. An upward drag stretches a little and springs back. A drag that starts in
 * `scrollerSelector` only moves the sheet while that scroller is at its top.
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
      // The part below the screen edge (a negative bottom margin) never counts toward the sheet's height.
      const visibleHeight = () => sheet.offsetHeight + Math.min(0, Number.parseFloat(getComputedStyle(sheet).marginBottom) || 0);
      const backdropOpacity = (offset: number) => 1 - Math.min(1, Math.max(0, offset) / visibleHeight()) * 0.8;
      let gesture: SheetGesture | null = null;

      const setOffset = (offset: number) => {
         sheet.style.translate = offset !== 0 ? `0 ${offset}px` : "";
         if (backdrop) backdrop.style.opacity = offset > 0 ? String(backdropOpacity(offset)) : "";
      };

      const handleStart = (event: TouchEvent) => {
         const target = event.target;
         const touch = event.touches.length === 1 ? event.touches[0] : undefined;
         if (!touch || !(target instanceof Element) || !sheet.contains(target) || target.closest('input, textarea, select, [role="slider"]')) {
            gesture = null;
            return;
         }
         const scroller = scrollerSelector ? target.closest(scrollerSelector) : null;
         if (scroller && scroller.scrollTop > 0) {
            gesture = null;
            return;
         }
         gesture = {
            identifier: touch.identifier,
            x: touch.clientX,
            y: touch.clientY,
            locked: false,
            canScrollContent: Boolean(scroller && scroller.scrollHeight > scroller.clientHeight + 1),
            offset: 0,
            lastY: touch.clientY,
            lastTime: event.timeStamp,
            velocity: 0,
         };
      };

      const handleMove = (event: TouchEvent) => {
         if (!gesture) return;
         const touch = [...event.touches].find((candidate) => candidate.identifier === gesture?.identifier);
         if (!touch) return;
         const deltaX = touch.clientX - gesture.x;
         const deltaY = touch.clientY - gesture.y;
         if (!gesture.locked) {
            const absY = Math.abs(deltaY);
            if (Math.abs(deltaX) > LOCK_DISTANCE_PX && Math.abs(deltaX) > absY) {
               gesture = null;
               return;
            }
            if (absY < LOCK_DISTANCE_PX) return;
            // Pushing up inside content that scrolls is a scroll, not a stretch.
            if (deltaY < 0 && gesture.canScrollContent) {
               gesture = null;
               return;
            }
            gesture.locked = true;
            const current = sheet.getAnimations().find((animation) => animation.id === "sheet-settle");
            if (current) {
               gesture.y -= Number.parseFloat(getComputedStyle(sheet).translate.split(" ")[1] ?? "0") || 0;
               current.cancel();
            }
         }

         if (event.cancelable) event.preventDefault();
         const elapsed = event.timeStamp - gesture.lastTime;
         if (elapsed > 0) gesture.velocity = gesture.velocity * 0.3 + ((touch.clientY - gesture.lastY) / elapsed) * 0.7;
         gesture.lastY = touch.clientY;
         gesture.lastTime = event.timeStamp;
         const travel = touch.clientY - gesture.y;
         gesture.offset = travel >= 0 ? travel : -rubberBand(-travel);
         setOffset(gesture.offset);
      };

      const settle = (from: number, velocity: number) => {
         setOffset(0);
         if (reducedMotion()) return;
         const { keyframes, duration } = springFrames(from, 0, velocity);
         sheet.animate(keyframes, { id: "sheet-settle", duration, easing: "linear" });
         if (from > 0) backdrop?.animate([{ opacity: backdropOpacity(from) }, { opacity: 1 }], { duration: Math.min(duration, 320), easing: "ease-out" });
      };

      const dismiss = (from: number, velocity: number) => {
         const to = visibleHeight() + 40;
         root.setAttribute("data-swiped", "true");
         sheet.style.translate = `0 ${to}px`;
         if (!reducedMotion()) {
            // Leaves at least as fast as the finger was moving, and always within the close window.
            const duration = Math.min(220, Math.max(120, (to - from) / Math.max(velocity, 1.4)));
            sheet.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], { duration, easing: "cubic-bezier(0.25, 0.6, 0.4, 1)" });
            backdrop?.animate([{ opacity: backdropOpacity(from) }, { opacity: 0 }], { duration, fill: "forwards" });
         }
         onDismissRef.current();
      };

      const finish = (allowDismiss: boolean) => {
         const ended = gesture;
         gesture = null;
         if (!ended?.locked) return;
         const { offset, velocity } = ended;
         const projected = offset + velocity * PROJECTION_MS;
         const shouldDismiss =
            allowDismiss &&
            offset > 0 &&
            velocity > KEEP_SPEED_PX_PER_MS &&
            (velocity > DISMISS_SPEED_PX_PER_MS || projected > visibleHeight() * DISMISS_FRACTION);
         if (shouldDismiss) dismiss(offset, velocity);
         else settle(offset, velocity);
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
