import { getGridCurrentTime } from "../lib/dayTimeline";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { dayShortLabel, formatClock, fullDayLabel, timeLabel, getMinutesFromMidnight } from "../lib/date";
import { useGridHoverGuide } from "../hooks/useGridHoverGuide";
import { getClassLabel, getClassLocationLabel } from "../lib/classFormat";
import type { GridHourRange } from "../lib/gridHours";
import type { Day, GridZoom, Class } from "../types/weeks";
import "./GridView.css";
import { ClassStatusMarker } from "./ClassStatusMarker";
import type { WeekTransitionDirection } from "../hooks/useWeekNavigation";

interface GridViewProps {
   inert?: boolean;
   /** The direction the week was entered from, so a swipe continues from the matching edge. */
   entered?: WeekTransitionDirection;
   pagerRef?: RefObject<DayPager | null>;
   days: Day[];
   zoom: GridZoom;
   hours: GridHourRange;
   now: Date;
   onSelectClass: (schoolClass: Class) => void;
}

const zoomOptions = [
   { id: "hour", interval: 60 },
   { id: "half", interval: 30 },
   { id: "quarter", interval: 15 },
] as const;

const BASE_INTERVAL = zoomOptions[2].interval;
/** How much of each side-by-side neighbour stays visible beside a widened class. */
const OVERLAP_PEEK = "22px";
/** Day columns a phone shows at once. The extra 0.15 leaves a sliver of a neighbouring day as a hint that there is more. */
const PHONE_WINDOW_DAYS = 3.15;
const PHONE_PAGE_DAYS = 3;

/** Steps a phone grid through its days. Each call returns false when there is no page left that way. */
export interface DayPager {
   previous: () => boolean;
   next: () => boolean;
}

/** Full pages of `perPage` days. The last page ends on the last day, so it can share days with the one before. */
function getDayPageStarts(count: number, perPage: number) {
   const starts: number[] = [];
   for (let start = 0; start < count - perPage; start += perPage) starts.push(start);
   starts.push(Math.max(0, count - perPage));
   return starts;
}
type GridStyle = CSSProperties & { "--grid-day-count": number; "--grid-window-days"?: number };

export function GridView({ inert, entered = "default", pagerRef, days, zoom: zoomId, hours, now, onSelectClass }: GridViewProps) {
   const [animateZoom, setAnimateZoom] = useState(false);
   const previousZoomRef = useRef<GridZoom | null>(null);
   const shellRef = useRef<HTMLDivElement | null>(null);
   const { guideElementRef, guideLabelRef, updateHoverGuide, clearHoverGuide } = useGridHoverGuide(hours);
   const zoom = zoomOptions.find((option) => option.id === zoomId) ?? zoomOptions[0];
   const startMinutes = hours[0] * 60;
   const endMinutes = hours[1] * 60;
   const shownMinutes = endMinutes - startMinutes;
   const timeMarks = useMemo(
      () => Array.from({ length: Math.floor(shownMinutes / BASE_INTERVAL) + 1 }, (_, index) => startMinutes + index * BASE_INTERVAL),
      [shownMinutes, startMinutes]
   );
   const timeLabels = timeMarks.filter((minutes) => minutes !== startMinutes && minutes !== endMinutes);
   const getOffsetPercent = (minutes: number) => ((minutes - startMinutes) / shownMinutes) * 100;
   const { todayKey, visible: showNowLine, top: nowLineTop } = getGridCurrentTime(days, hours, now);

   const pageStarts = useMemo(() => getDayPageStarts(days.length, PHONE_PAGE_DAYS), [days.length]);
   const [pageIndex, setPageIndex] = useState(() => {
      if (entered === "previous") return pageStarts.length - 1;
      if (entered === "next") return 0;
      const todayIndex = days.findIndex((day) => day.key === todayKey);
      return pageStarts.findLastIndex((start) => start <= Math.max(0, todayIndex));
   });
   const page = Math.min(pageIndex, pageStarts.length - 1);
   const pageStart = pageStarts[page] ?? 0;
   const hasPaged = useRef(false);

   useLayoutEffect(() => {
      const shell = shellRef.current;
      if (!shell) return;
      const smooth = hasPaged.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const align = (behavior: ScrollBehavior) => {
         const timeColumnWidth = shell.querySelector<HTMLElement>(".grid-header__time")?.offsetWidth ?? 0;
         const dayWidth = (shell.clientWidth - timeColumnWidth) / PHONE_WINDOW_DAYS;
         shell.scrollTo({ left: pageStart * dayWidth, behavior });
      };
      align(smooth ? "smooth" : "instant");
      const realign = () => align("instant");
      window.addEventListener("resize", realign);
      return () => window.removeEventListener("resize", realign);
   }, [pageStart]);

   useEffect(() => {
      if (!pagerRef) return;
      const turn = (step: -1 | 1) => {
         const shell = shellRef.current;
         const target = page + step;
         if (!shell || shell.scrollWidth <= shell.clientWidth + 1 || target < 0 || target >= pageStarts.length) return false;
         hasPaged.current = true;
         setPageIndex(target);
         return true;
      };
      pagerRef.current = { previous: () => turn(-1), next: () => turn(1) };
      return () => {
         pagerRef.current = null;
      };
   }, [page, pageStarts.length, pagerRef]);

   useEffect(() => {
      if (previousZoomRef.current && previousZoomRef.current !== zoomId) {
         setAnimateZoom(true);
      }
      previousZoomRef.current = zoomId;
   }, [zoomId]);

   return (
      <div
         className="grid-shell"
         ref={shellRef}
         inert={inert}
         role="region"
         aria-label="Weekly timetable grid"
         style={{ "--grid-day-count": days.length, "--grid-window-days": PHONE_WINDOW_DAYS } as GridStyle}
      >
         <div className="grid-header" style={{ "--grid-day-count": days.length } as GridStyle}>
            <div className="grid-header__time" />
            {days.map((group) => (
               <div
                  className="grid-header__day"
                  data-today={group.key === todayKey}
                  data-empty={group.classes.length === 0}
                  id={`grid-day-${group.key}`}
                  key={group.key}
               >
                  <span className="grid-header__day-pill">
                     <span>{dayShortLabel.format(group.date)}</span>
                     <strong>{group.key.slice(-2)}</strong>
                  </span>
               </div>
            ))}
         </div>

         <div
            className="grid-body"
            data-animate={animateZoom}
            onAnimationEnd={() => setAnimateZoom(false)}
            onMouseMove={updateHoverGuide}
            onMouseLeave={clearHoverGuide}
         >
            <div className="grid-scroll-content">
               <div className="grid-hover-guide" ref={guideElementRef} aria-hidden="true">
                  <span ref={guideLabelRef} />
               </div>

               <div className="grid-time-column" aria-hidden="true">
                  {timeLabels.map((minutes) => (
                     <div
                        className="grid-time-slot"
                        key={minutes}
                        data-major={minutes % 60 === 0}
                        data-visible={minutes % zoom.interval === 0}
                        style={{ top: `${getOffsetPercent(minutes)}%` }}
                     >
                        {formatClock(minutes)}
                     </div>
                  ))}
               </div>

               <div className="grid-days" style={{ "--grid-day-count": days.length } as GridStyle}>
                  {showNowLine ? (
                     <div
                        aria-hidden="true"
                        className="grid-now-line"
                        style={{
                           top: `${nowLineTop}%`,
                        }}
                     />
                  ) : null}

                  {days.map((group) => (
                     <div
                        className="grid-day-column"
                        key={group.key}
                        data-today={group.key === todayKey}
                        role="group"
                        aria-labelledby={`grid-day-${group.key}`}
                     >
                        {timeMarks.map((minutes) => (
                           <div
                              className="grid-line"
                              key={minutes}
                              data-major={minutes % 60 === 0}
                              data-visible={minutes % zoom.interval === 0}
                              style={{ top: `${getOffsetPercent(minutes)}%` }}
                              aria-hidden="true"
                           />
                        ))}

                        {group.classes.map((schoolClass) => {
                           const start = getMinutesFromMidnight(schoolClass.startDate);
                           const end = getMinutesFromMidnight(schoolClass.endDate);
                           const duration = end - start;
                           const top = getOffsetPercent(start);
                           const height = (duration / shownMinutes) * 100;
                           const width = `calc(${100 / schoolClass.overlapCount}% - 5px)`;
                           const left = `calc(${(100 / schoolClass.overlapCount) * schoolClass.overlapIndex}% + 2.5px)`;
                           const timeRange = `${timeLabel.format(schoolClass.startDate)}-${timeLabel.format(schoolClass.endDate)}`;
                           const classLabel = getClassLabel(schoolClass);
                           const extraLabel = schoolClass.subject !== classLabel ? schoolClass.subject : "";
                           const teacher = schoolClass.teacher.trim();
                           const whereLabel = getClassLocationLabel(schoolClass);

                           const accessibleLabel = [
                              classLabel,
                              extraLabel,
                              fullDayLabel.format(schoolClass.startDate),
                              timeRange,
                              schoolClass.teacher,
                              getClassLocationLabel(schoolClass),
                              schoolClass.status === "scheduled" ? "" : schoolClass.status,
                           ]
                              .filter(Boolean)
                              .join(", ");

                           return (
                              <button
                                 className={`grid-class status-${schoolClass.status}`}
                                 type="button"
                                 key={schoolClass.id}
                                 data-past={schoolClass.endDate.getTime() <= now.getTime()}
                                 onClick={() => onSelectClass(schoolClass)}
                                 data-overlap={schoolClass.overlapCount > 1}
                                 style={
                                    {
                                       top: `calc(${top}% + 2.5px)`,
                                       height: `calc(${height}% - 5px)`,
                                       "--card-width": width,
                                       "--card-left": left,
                                       "--peek-start": schoolClass.overlapIndex > 0 ? OVERLAP_PEEK : "0px",
                                       "--peek-end": schoolClass.overlapIndex < schoolClass.overlapCount - 1 ? OVERLAP_PEEK : "0px",
                                    } as CSSProperties
                                 }
                                 title={schoolClass.title}
                                 aria-label={accessibleLabel}
                              >
                                 <span className="grid-class__body">
                                    <strong>{classLabel}</strong>
                                    <span className="grid-class__meta">
                                       <span className="grid-class__time">
                                          {timeLabel.format(schoolClass.startDate)}
                                          <span className="grid-class__end">-{timeLabel.format(schoolClass.endDate)}</span>
                                       </span>
                                       {whereLabel ? <span className="grid-class__where">{whereLabel}</span> : null}
                                    </span>
                                    {teacher ? <span className="grid-class__teacher">{teacher}</span> : null}
                                    {extraLabel ? <small className="grid-class__extra">{extraLabel}</small> : null}
                                 </span>
                                 <ClassStatusMarker status={schoolClass.status} />
                              </button>
                           );
                        })}
                     </div>
                  ))}
               </div>
            </div>
         </div>
      </div>
   );
}
