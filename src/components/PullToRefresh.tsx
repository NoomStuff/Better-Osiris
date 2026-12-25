import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { monthDayLabel, timeLabel, toDayKey } from "../lib/date";
import { haptic } from "../lib/haptics";
import { isOutdated } from "../lib/weekPolicy";
import "./PullToRefresh.css";

const LOCK_DISTANCE_PX = 10;
const TRIGGER_PX = 64;
const MAX_PULL_PX = 110;
const HOLD_PX = 56;
const MIN_REFRESH_MS = 600;
const SETTLE_MS = 420;
const SLOW_REFRESH_MS = 3000;

type Phase = "idle" | "pulling" | "refreshing" | "settling";

interface PullStart {
   identifier: number;
   x: number;
   y: number;
   locked: boolean;
   armed: boolean;
}

interface PullToRefreshProps {
   regionRef: RefObject<HTMLElement | null>;
   enabled: boolean;
   isRefreshing: boolean;
   /** When the timetable on screen was fetched, or 0 to leave its age out. */
   savedAt: number;
   onRefresh: () => void;
}

function formatSavedAt(savedAt: number) {
   const date = new Date(savedAt);
   const day = toDayKey(date) === toDayKey(new Date()) ? "" : `${monthDayLabel.format(date)}, `;
   return `Saved ${day}${timeLabel.format(date)}`;
}

/** Rubber-band resistance: follows the finger early, then flattens out towards MAX_PULL_PX. */
const dampen = (distance: number) => MAX_PULL_PX * (1 - Math.exp(-distance / (MAX_PULL_PX * 1.4)));

export function PullToRefresh({ regionRef, enabled, isRefreshing, savedAt, onRefresh }: PullToRefreshProps) {
   const [phase, setPhase] = useState<Phase>("idle");
   const [isPulled, setIsPulled] = useState(false);
   const [wasRefreshing, setWasRefreshing] = useState(false);
   if (isRefreshing !== wasRefreshing) {
      setWasRefreshing(isRefreshing);
      if (isRefreshing && phase === "idle") {
         setIsPulled(false);
         setPhase("refreshing");
      }
   }
   const phaseRef = useRef(phase);
   const refreshStartedAtRef = useRef(0);
   useLayoutEffect(() => {
      phaseRef.current = phase;
   }, [phase]);
   const indicatorRef = useRef<HTMLDivElement>(null);
   const startRef = useRef<PullStart | null>(null);
   const onRefreshRef = useRef(onRefresh);
   useLayoutEffect(() => {
      onRefreshRef.current = onRefresh;
   }, [onRefresh]);

   const offsetRef = useRef(0);
   const setOffset = useCallback(
      (offset: number) => {
         offsetRef.current = offset;
         const progress = Math.min(1, offset / TRIGGER_PX);
         for (const element of [regionRef.current, indicatorRef.current]) {
            element?.style.setProperty("--pull-offset", `${offset}px`);
            element?.style.setProperty("--pull-progress", `${progress}`);
         }
      },
      [regionRef]
   );

   useLayoutEffect(() => {
      const region = regionRef.current;
      if (!enabled || !region) {
         startRef.current = null;
         return;
      }

      const handleStart = (event: TouchEvent) => {
         const touch = event.touches.length === 1 ? event.touches[0] : undefined;
         const target = event.target;
         const isExcluded = target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], [role="slider"], .next-up');
         startRef.current =
            touch && !isExcluded && window.scrollY <= 0 && phaseRef.current !== "refreshing"
               ? { identifier: touch.identifier, x: touch.clientX, y: touch.clientY, locked: false, armed: false }
               : null;
      };

      const handleMove = (event: TouchEvent) => {
         const start = startRef.current;
         if (!start) return;
         const touch = event.touches.length === 1 ? event.touches[0] : undefined;
         if (touch?.identifier !== start.identifier) {
            startRef.current = null;
            if (start.locked) setPhase("settling");
            return;
         }

         const deltaY = touch.clientY - start.y;
         const absX = Math.abs(touch.clientX - start.x);
         if (!start.locked) {
            if (deltaY < 0 || (absX > LOCK_DISTANCE_PX && absX >= deltaY)) {
               startRef.current = null;
               return;
            }
            // Pulling down from the top would otherwise start the native rubber band before the gesture locks.
            if (event.cancelable) event.preventDefault();
            if (deltaY < LOCK_DISTANCE_PX || deltaY < absX * 1.2) return;
            start.locked = true;
            setIsPulled(true);
            setPhase("pulling");
         }

         if (event.cancelable) event.preventDefault();
         const offset = dampen(Math.max(0, deltaY - LOCK_DISTANCE_PX));
         const armed = offset >= TRIGGER_PX;
         if (armed !== start.armed) {
            start.armed = armed;
            if (armed) haptic();
            indicatorRef.current?.setAttribute("data-armed", String(armed));
         }
         setOffset(offset);
      };

      const handleEnd = () => {
         const start = startRef.current;
         startRef.current = null;
         if (!start?.locked) return;
         indicatorRef.current?.setAttribute("data-armed", "false");
         if (start.armed) {
            setPhase("refreshing");
            onRefreshRef.current();
         } else {
            setPhase("settling");
         }
      };

      region.addEventListener("touchstart", handleStart, { passive: true });
      region.addEventListener("touchmove", handleMove, { passive: false });
      region.addEventListener("touchend", handleEnd, { passive: true });
      region.addEventListener("touchcancel", handleEnd, { passive: true });
      return () => {
         region.removeEventListener("touchstart", handleStart);
         region.removeEventListener("touchmove", handleMove);
         region.removeEventListener("touchend", handleEnd);
         region.removeEventListener("touchcancel", handleEnd);
      };
   }, [enabled, regionRef, setOffset]);

   useEffect(() => {
      if (phase !== "refreshing") return;
      refreshStartedAtRef.current = Date.now();
      setOffset(HOLD_PX);
   }, [phase, setOffset]);

   useEffect(() => {
      if (phase !== "refreshing" || isRefreshing) return;
      const timer = window.setTimeout(() => setPhase("settling"), Math.max(0, refreshStartedAtRef.current + MIN_REFRESH_MS - Date.now()));
      return () => window.clearTimeout(timer);
   }, [isRefreshing, phase]);

   const [ageLabel, setAgeLabel] = useState<string | null>(null);
   useEffect(() => {
      if (phase !== "refreshing" || !savedAt) return;
      const timer = window.setTimeout(() => {
         if (isOutdated(savedAt, Date.now())) setAgeLabel(formatSavedAt(savedAt));
      }, SLOW_REFRESH_MS);
      return () => window.clearTimeout(timer);
   }, [phase, savedAt]);

   useEffect(() => {
      if (phase !== "settling") return;
      const wasPulled = offsetRef.current >= 1;
      setOffset(0);
      const timer = window.setTimeout(
         () => {
            setPhase("idle");
            setAgeLabel(null);
         },
         wasPulled ? SETTLE_MS : 0
      );
      return () => window.clearTimeout(timer);
   }, [phase, setOffset]);

   useLayoutEffect(() => {
      const region = regionRef.current;
      if (!region) return;
      if (phase === "idle" || !isPulled) delete region.dataset["pull"];
      else region.dataset["pull"] = phase;
   }, [isPulled, phase, regionRef]);

   return (
      <div ref={indicatorRef} className="pull-to-refresh" data-phase={phase} data-source={isPulled ? "pull" : "auto"}>
         <span className="spinner" aria-hidden="true" />
         {ageLabel ? <span className="pull-to-refresh__age">{ageLabel}</span> : null}
      </div>
   );
}
