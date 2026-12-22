import { getBreaktimeLabel, getDayTimeline, getGridCurrentTime, getSchoolHours, isActiveClass } from "../lib/dayTimeline";
import { getBreakIcon } from "../lib/flavor";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { dayShortLabel, formatClock, fullDayLabel, timeLabel, getMinutesFromMidnight } from "../lib/date";
import { useGridHoverGuide } from "../hooks/useGridHoverGuide";
import { DETAILS_SEPARATOR, getClassLabel, getClassLocationLabel } from "../lib/classFormat";
import type { GridHourRange } from "../lib/gridHours";
import type { Day, GridZoom, Class } from "../types/weeks";
import "./GridView.css";
import { ClassStatusMarker } from "./ClassStatusMarker";
import type { WeekTransitionDirection } from "../hooks/useWeekNavigation";
import { useDayPager, type DayPager } from "../hooks/useDayPager";

interface GridViewProps {
   inert?: boolean;
   /** The direction the week was entered from, so a swipe continues from the matching edge. */
   entered?: WeekTransitionDirection;
   pagerRef?: RefObject<DayPager | null>;
   /** Fits every day on a phone instead of paging through them. */
   squishDays?: boolean;
   /** The day a paged phone grid rests on, kept across weeks. */
   dayRef?: RefObject<number | null>;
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

/** Shorter breaks have no room for a label. */
const LABELED_BREAK_MINUTES = 30;

type GridStyle = CSSProperties & { "--grid-day-count": number; "--grid-window-days"?: number };

export function GridView({ inert, entered = "default", pagerRef, squishDays = false, dayRef, days, zoom: zoomId, hours, now, onSelectClass }: GridViewProps) {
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

   // An empty week fits every day on screen, so a swipe goes straight to the next week.
   const fitsAllDays = squishDays || days.every((day) => day.classes.length === 0);
   const isPaged = !fitsAllDays && days.length > PHONE_WINDOW_DAYS;
   const windowDays = fitsAllDays ? days.length : PHONE_WINDOW_DAYS;
   // Another week opens on the same days as the one before it. Opening the app or going home shows today.
   const [initialDay] = useState(() => {
      if (entered !== "default" && dayRef?.current != null) return dayRef.current;
      return Math.max(
         0,
         days.findIndex((day) => day.key === todayKey)
      );
   });
   const fallbackDayRef = useRef<number | null>(null);
   useDayPager(shellRef, days.length, isPaged, dayRef ?? fallbackDayRef, initialDay, pagerRef);

   useEffect(() => {
      if (previousZoomRef.current && previousZoomRef.current !== zoomId) {
         setAnimateZoom(true);
      }
      previousZoomRef.current = zoomId;
   }, [zoomId]);

   const getSpanStyle = (start: Date, end: Date): CSSProperties => {
      const top = getOffsetPercent(getMinutesFromMidnight(start));
      return { top: `${top}%`, height: `${getOffsetPercent(getMinutesFromMidnight(end)) - top}%` };
   };

   const renderSchoolHours = (classes: Day["classes"]) => {
      const schoolHours = getSchoolHours(classes);
      if (!schoolHours) return null;
      const cancelled = classes.filter((item) => !isActiveClass(item));
      const breaks = [...getDayTimeline(classes).breaksBefore].filter(
         ([, { startDate, endDate }]) =>
            endDate.getTime() - startDate.getTime() >= LABELED_BREAK_MINUTES * 60_000 &&
            !cancelled.some((item) => item.startDate < endDate && item.endDate > startDate)
      );
      return (
         <div aria-hidden="true">
            <div className="grid-school-hours" data-past={schoolHours.endDate <= now} style={getSpanStyle(schoolHours.startDate, schoolHours.endDate)} />
            {breaks.map(([nextClassId, segment]) => (
               <div className="grid-break" key={segment.key} data-past={segment.endDate <= now} style={getSpanStyle(segment.startDate, segment.endDate)}>
                  <i
                     className={getBreakIcon(
                        segment.startDate,
                        segment.endDate,
                        classes.findIndex((item) => item.id === nextClassId)
                     )}
                  />
                  <span>{getBreaktimeLabel(segment)}</span>
               </div>
            ))}
         </div>
      );
   };

   return (
      <div
         className="grid-shell"
         ref={shellRef}
         data-paged={isPaged || undefined}
         inert={inert}
         role="region"
         aria-label="Weekly timetable grid"
         style={{ "--grid-day-count": days.length, "--grid-window-days": windowDays } as GridStyle}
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

                        {renderSchoolHours(group.classes)}

                        {group.classes.map((schoolClass) => {
                           const start = getMinutesFromMidnight(schoolClass.startDate);
                           const end = getMinutesFromMidnight(schoolClass.endDate);
                           const duration = end - start;
                           const top = getOffsetPercent(start);
                           const height = (duration / shownMinutes) * 100;
                           const width = `calc(${100 / schoolClass.overlapCount}% - 5px)`;
                           const nowWithin = showNowLine ? (nowLineTop - top) / height : -1;
                           const left = `calc(${(100 / schoolClass.overlapCount) * schoolClass.overlapIndex}% + 2.5px)`;
                           const timeRange = `${timeLabel.format(schoolClass.startDate)}-${timeLabel.format(schoolClass.endDate)}`;
                           const classLabel = getClassLabel(schoolClass);
                           const extraLabel = schoolClass.subject !== classLabel ? schoolClass.subject : "";
                           const teacher = schoolClass.teacher.trim();
                           const room = schoolClass.room.trim();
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
                                 {nowWithin > 0 && nowWithin < 1 ? (
                                    <span className="grid-class__now" style={{ top: `calc(${nowWithin * 100}% + ${nowWithin * 5 - 2.5}px)` }} />
                                 ) : null}
                                 <span className="grid-class__body">
                                    <strong>{classLabel}</strong>
                                    <span className="grid-class__meta">
                                       <span className="grid-class__time">
                                          {timeLabel.format(schoolClass.startDate)}
                                          <span className="grid-class__end">-{timeLabel.format(schoolClass.endDate)}</span>
                                       </span>
                                       {whereLabel ? (
                                          <span className="grid-class__where">
                                             <span className="grid-class__room">{room || whereLabel}</span>
                                             {room && whereLabel !== room ? (
                                                <span className="grid-class__building">
                                                   {DETAILS_SEPARATOR}
                                                   {schoolClass.location.trim()}
                                                </span>
                                             ) : null}
                                          </span>
                                       ) : null}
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
