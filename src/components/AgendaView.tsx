import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import { dayLabel, monthDayLabel, timeLabel, toDayKey } from "../lib/date";
import { getClassDetailsLabel, getClassLabel } from "../lib/classFormat";
import { isRoomFirst } from "../lib/devRoomFirst";
import { getBreakIcon, getEmptyTodayMessage } from "../lib/flavor";
import type { Day, Class } from "../types/weeks";
import { getBreaktimeLabel, getCurrentAgendaSegment, getDayTimeline, getSegmentProgress, getTodayProgressAnchor, isActiveClass } from "../lib/dayTimeline";
import { useClock } from "../hooks/useClock";
import { ClassStatusMarker } from "./ClassStatusMarker";
import "./AgendaView.css";

interface AgendaViewProps {
   inert?: boolean;
   days: Day[];
   expandedDays: Set<string>;
   animate: boolean;
   now: Date;
   timeOverride: Date | null;
   onToggleDay: (dayKey: string) => void;
   onSelectClass: (schoolClass: Class) => void;
}

const CURRENT_INDICATOR_MIN_HEIGHT = 8;
const CURRENT_INDICATOR_MAX_HEIGHT = 32;
const CURRENT_INDICATOR_CLASS_INSET = 28;
const CURRENT_INDICATOR_BREAK_INSET = 12;
interface CurrentIndicatorPlacement {
   visible: boolean;
   top: number;
   height: number;
}

function AgendaCurrentIndicator({
   days,
   expandedDays,
   agendaRef,
   timeOverride,
}: {
   days: Day[];
   expandedDays: Set<string>;
   agendaRef: RefObject<HTMLElement | null>;
   timeOverride: Date | null;
}) {
   const now = useClock(1000, timeOverride);
   const activeDayKey = toDayKey(now);
   const activeSegment = getCurrentAgendaSegment(days, now);
   const segmentKey = activeSegment?.key ?? null;
   const segmentType = activeSegment?.type ?? null;
   const todayExpanded = expandedDays.has(activeDayKey);
   const anchor = activeSegment ? null : getTodayProgressAnchor(days, now);
   const anchorId = anchor?.schoolClass.id ?? null;
   const anchorPosition = anchor?.position ?? null;
   const [indicatorPlacement, setIndicatorPlacement] = useState<CurrentIndicatorPlacement | null>(null);
   useEffect(() => {
      const measureIndicator = () => {
         const agendaElement = agendaRef.current;
         if (!agendaElement) {
            return;
         }

         const todayBodyElement = agendaElement.querySelector<HTMLElement>(`[data-day="${CSS.escape(activeDayKey)}"] .day-group__body-inner`);
         const selector = segmentKey ? `[data-current-segment="${CSS.escape(segmentKey)}"]` : null;
         const targetElement = selector && todayBodyElement ? todayBodyElement.querySelector<HTMLElement>(selector) : null;

         if (segmentKey && targetElement && todayBodyElement && todayExpanded) {
            const bodyRect = todayBodyElement.getBoundingClientRect();
            const targetRect = targetElement.getBoundingClientRect();
            const inset = segmentType === "break" ? CURRENT_INDICATOR_BREAK_INSET : CURRENT_INDICATOR_CLASS_INSET;
            const height = Math.max(CURRENT_INDICATOR_MIN_HEIGHT, Math.min(CURRENT_INDICATOR_MAX_HEIGHT, targetRect.height - inset));
            const top = targetRect.top - bodyRect.top + (targetRect.height - height) / 2;

            setIndicatorPlacement({ visible: true, top, height });
            return;
         }

         const anchorElement =
            anchorId && todayBodyElement ? todayBodyElement.querySelector<HTMLElement>(`[data-current-segment="${CSS.escape(anchorId)}"]`) : null;

         if (anchorElement && todayBodyElement && todayExpanded) {
            const bodyRect = todayBodyElement.getBoundingClientRect();
            const anchorRect = anchorElement.getBoundingClientRect();
            const height = Math.max(CURRENT_INDICATOR_MIN_HEIGHT, Math.min(CURRENT_INDICATOR_MAX_HEIGHT, anchorRect.height - CURRENT_INDICATOR_CLASS_INSET));
            const top = anchorPosition === "before-first" ? anchorRect.top - bodyRect.top - height - 8 : anchorRect.bottom - bodyRect.top + 8;

            setIndicatorPlacement({ visible: false, top, height });
            return;
         }

         setIndicatorPlacement((current) => (current?.visible ? { ...current, visible: false } : current));
      };
      const element = agendaRef.current;
      if (!element) return;
      measureIndicator();
      const observer = new ResizeObserver(measureIndicator);
      observer.observe(element);
      const body = element.querySelector(`[data-day="${CSS.escape(activeDayKey)}"] .day-group__body-inner`);
      if (body) {
         observer.observe(body);
         for (const segment of body.querySelectorAll("[data-current-segment]")) observer.observe(segment);
      }
      return () => {
         observer.disconnect();
      };
   }, [activeDayKey, agendaRef, anchorId, anchorPosition, days, segmentKey, segmentType, todayExpanded]);
   if (!indicatorPlacement) return null;
   return (
      <span
         className="agenda-current-indicator"
         aria-hidden="true"
         data-visible={indicatorPlacement.visible}
         style={{ top: `${indicatorPlacement.top}px`, height: `${indicatorPlacement.height}px` }}
      >
         <span className="agenda-current-indicator__progress" style={{ height: `${getSegmentProgress(activeSegment, now) * 100}%` }} />
      </span>
   );
}

export function AgendaView({ inert, days, expandedDays, animate, now, timeOverride, onToggleDay, onSelectClass }: AgendaViewProps) {
   const agendaRef = useRef<HTMLElement | null>(null);
   const todayKey = toDayKey(now);
   return (
      <section className="agenda-view" inert={inert} ref={agendaRef} aria-label="Weekly agenda">
         {days.map((group) => {
            const expanded = expandedDays.has(group.key);
            const timeline = getDayTimeline(group.classes);
            const count = group.classes.filter(isActiveClass).length;
            const countLabel = count === 0 ? "empty" : `${count} class${count === 1 ? "" : "es"}`;
            const isToday = group.key === todayKey;
            const emptyTodayMessage = isToday ? getEmptyTodayMessage(group.key) : null;

            return (
               <section
                  className="day-group"
                  data-day={group.key}
                  data-animate={animate}
                  data-expanded={expanded}
                  data-today={isToday}
                  data-empty={group.classes.length === 0}
                  key={group.key}
               >
                  <h3 className="day-group__heading">
                     <button className="day-group__header" type="button" onClick={() => onToggleDay(group.key)} aria-expanded={expanded}>
                        <span className="day-group__daymark">
                           <span className="day-group__weekday">{dayLabel.format(group.date)}</span>
                           <span className="day-group__date">{monthDayLabel.format(group.date)}</span>
                        </span>

                        <span className="day-group__meta">
                           <span>{countLabel}</span>
                           <i className="fa-solid fa-chevron-down day-group__chevron" />
                        </span>
                     </button>
                  </h3>

                  <div className="day-group__body" aria-hidden={!expanded} inert={!expanded ? true : undefined}>
                     <div className="day-group__body-inner">
                        {isToday ? <AgendaCurrentIndicator days={days} expandedDays={expandedDays} agendaRef={agendaRef} timeOverride={timeOverride} /> : null}
                        {group.classes.length === 0 ? (
                           <div className="empty-state" data-today={isToday}>
                              {emptyTodayMessage ? (
                                 <>
                                    <i className={emptyTodayMessage.icon} aria-hidden="true" />
                                    <span className="empty-state__divider" aria-hidden="true" />
                                 </>
                              ) : null}
                              <span className="empty-state__copy">
                                 {emptyTodayMessage ? <strong>{emptyTodayMessage.title}</strong> : <span>No classes scheduled.</span>}
                                 {emptyTodayMessage ? <span>{emptyTodayMessage.detail}</span> : null}
                              </span>
                           </div>
                        ) : (
                           group.classes.map((schoolClass, classIndex) => {
                              const classLabel = getClassLabel(schoolClass);
                              const room = schoolClass.room.trim();
                              const location = schoolClass.location.trim();
                              const detailsLabel = isRoomFirst ? schoolClass.teacher.trim() : getClassDetailsLabel(schoolClass);
                              const breakSegment = timeline.breaksBefore.get(schoolClass.id);
                              const breaktimeLabel = breakSegment ? getBreaktimeLabel(breakSegment) : null;
                              const breakIcon = breakSegment ? getBreakIcon(breakSegment.startDate, breakSegment.endDate, classIndex) : "";

                              return (
                                 <Fragment key={schoolClass.id}>
                                    {breakSegment && breaktimeLabel ? (
                                       <div className="agenda-breaktime" role="note" data-current-segment={breakSegment.key}>
                                          <span className="agenda-breaktime__line" aria-hidden="true" />
                                          <span className="agenda-breaktime__label">
                                             <i className={breakIcon} aria-hidden="true" />
                                             {breaktimeLabel}
                                          </span>
                                          <span className="agenda-breaktime__line" aria-hidden="true" />
                                       </div>
                                    ) : null}

                                    <button
                                       className={`agenda-class status-${schoolClass.status}`}
                                       type="button"
                                       data-current-segment={schoolClass.id}
                                       data-past={schoolClass.endDate.getTime() <= now.getTime()}
                                       onClick={() => onSelectClass(schoolClass)}
                                    >
                                       <div className="agenda-class__time">
                                          <span>
                                             {timeLabel.format(schoolClass.startDate)}
                                             <ClassStatusMarker status={schoolClass.status} />
                                          </span>
                                          <span>{timeLabel.format(schoolClass.endDate)}</span>
                                       </div>

                                       <div className="agenda-class__body">
                                          <strong title={classLabel}>{classLabel}</strong>
                                          <p title={detailsLabel}>
                                             {isRoomFirst ? (
                                                detailsLabel
                                             ) : (
                                                <>
                                                   <b>{room || location}</b>
                                                   {detailsLabel.slice((room || location).length)}
                                                </>
                                             )}
                                          </p>
                                          <small title={schoolClass.subject}>{schoolClass.subject}</small>
                                       </div>

                                       {isRoomFirst && (room || location) ? (
                                          <span className="agenda-class__where">
                                             <strong>{room || location}</strong>
                                             {room && location && room.toLowerCase() !== location.toLowerCase() ? <span>{location}</span> : null}
                                          </span>
                                       ) : null}

                                       <i className="fa-solid fa-angle-right agenda-class__icon" />
                                    </button>
                                 </Fragment>
                              );
                           })
                        )}
                     </div>
                  </div>
               </section>
            );
         })}
      </section>
   );
}
