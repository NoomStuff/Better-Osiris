import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useOverlayScrollbar } from "../hooks/useOverlayScrollbar";
import { usePanelClose } from "../hooks/usePanelClose";
import { getClassDetailsLabel, getClassLabel } from "../lib/classFormat";
import { dayShortLabel, monthDayLabel, parseIsoDateToLocal, parseLocalDateTime, timeLabel, toDayKey, type IsoWeekday } from "../lib/date";
import { findClasses, getClassNames, type FoundClass } from "../lib/findClasses";
import { formatWeekLabel } from "../lib/weekPolicy";
import { getWeekShapes } from "../lib/weeksAhead";
import type { Week } from "../types/weeks";
import { Button } from "./Button";
import { ClassStatusMarker } from "./ClassStatusMarker";
import { OverlayPanel } from "./OverlayPanel";
import { TextField } from "./TextField";
import "./WeeksAhead.css";

interface WeeksAheadProps {
   weeks: readonly Week[];
   shownWeekdays: readonly IsoWeekday[];
   selectedOffset: number;
   now: Date;
   onSelect: (offset: number) => void;
   onSelectClass: (match: FoundClass) => void;
   onClose: () => void;
}

/** Touch devices open on the weeks. Focusing the field there would cover them with the keyboard. */
const INITIAL_FOCUS = window.matchMedia("(pointer: coarse)").matches ? "[aria-current]" : "input";

/** iOS lays the keyboard over the results, so dragging them puts it away. */
const dismissKeyboard = () => {
   if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
};

/** Every loaded week at a glance. Typing swaps the weeks for matching classes. */
export function WeeksAhead({ weeks, shownWeekdays, selectedOffset, now, onSelect, onSelectClass, onClose }: WeeksAheadProps) {
   const { isClosing, close } = usePanelClose(true, onClose);
   const [query, setQuery] = useState("");
   const bodyRef = useRef<HTMLDivElement>(null);
   const attachScrollbar = useOverlayScrollbar();
   const shapes = useMemo(() => getWeekShapes(weeks, shownWeekdays), [weeks, shownWeekdays]);
   const todayKey = toDayKey(now);
   const dayCount = shapes[0]?.days.length ?? 0;
   const classNames = useMemo(() => getClassNames(weeks), [weeks]);
   const isSearching = query.trim() !== "";
   const matches = useMemo(() => (isSearching ? findClasses(weeks, query, now) : []), [isSearching, weeks, query, now]);

   const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const first = matches[0];
      if (event.key === "Enter" && event.target instanceof HTMLInputElement && first) {
         event.preventDefault();
         onSelectClass(first);
         return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const stops = [...(bodyRef.current?.querySelectorAll<HTMLElement>("input, .weeks-ahead__week, .weeks-ahead__match") ?? [])];
      const index = stops.findIndex((stop) => stop === document.activeElement);
      stops[Math.max(0, Math.min(stops.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
   };

   return (
      <OverlayPanel
         className="weeks-ahead"
         closeLabel="Close weeks and search"
         showCloseButton
         label="Weeks and search"
         dockWhenWide
         isClosing={isClosing}
         closeOnSwipeDown
         swipeIgnoreSelector=".weeks-ahead__rows"
         initialFocusSelector={INITIAL_FOCUS}
         onClose={close}
      >
         <div className="weeks-ahead__body" ref={bodyRef} style={{ "--weeks-ahead-days": dayCount } as CSSProperties} onKeyDown={handleKeyDown}>
            <div className="weeks-ahead__field">
               <TextField
                  type="text"
                  value={query}
                  placeholder="Subject, teacher or room"
                  aria-label="Find a class"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => setQuery(event.target.value)}
               />
               <div className="weeks-ahead__names" role="group" aria-label="Your classes">
                  {classNames.map((name) => (
                     <Button key={name} pressed={query === name} onClick={() => setQuery(query === name ? "" : name)}>
                        {name}
                     </Button>
                  ))}
               </div>
            </div>
            <div className="weeks-ahead__weekdays" aria-hidden="true" hidden={isSearching}>
               <span />
               {shapes[0]?.days.map((day) => (
                  <span key={day.weekday}>{dayShortLabel.format(parseIsoDateToLocal(day.key))}</span>
               ))}
            </div>
            <div className="weeks-ahead__rows" ref={attachScrollbar} onTouchMove={dismissKeyboard}>
               {matches.map((match) => {
                  const { schoolClass } = match;
                  const start = parseLocalDateTime(schoolClass.start);
                  return (
                     <button
                        className="weeks-ahead__match"
                        type="button"
                        key={schoolClass.id}
                        data-past={parseLocalDateTime(schoolClass.end) <= now}
                        data-status={schoolClass.status}
                        onClick={() => onSelectClass(match)}
                     >
                        <span>
                           <strong>
                              {getClassLabel(schoolClass)} <ClassStatusMarker status={schoolClass.status} />
                           </strong>
                           <span>{getClassDetailsLabel(schoolClass)}</span>
                        </span>
                        <span>
                           <strong>{timeLabel.format(start)}</strong>
                           <span>
                              {dayShortLabel.format(start)} {monthDayLabel.format(start)}
                           </span>
                        </span>
                     </button>
                  );
               })}
               {isSearching && matches.length === 0 ? <p className="weeks-ahead__empty">No match in the loaded weeks</p> : null}
               {(isSearching ? [] : shapes).map(({ week, classCount, days }) => (
                  <button
                     className="weeks-ahead__week"
                     type="button"
                     key={week.start}
                     aria-current={week.offset === selectedOffset ? "true" : undefined}
                     data-past={week.end < todayKey}
                     onClick={() => onSelect(week.offset)}
                  >
                     <span className="weeks-ahead__label">
                        <strong>{formatWeekLabel(week.offset)}</strong>
                        <span>
                           {monthDayLabel.format(parseIsoDateToLocal(week.start))} - {monthDayLabel.format(parseIsoDateToLocal(week.end))}
                        </span>
                        <span>{classCount === 0 ? "No classes" : `${classCount} class${classCount === 1 ? "" : "es"}`}</span>
                     </span>
                     {days.map((day) => (
                        <span className="weeks-ahead__day" key={day.key} data-today={day.key === todayKey} aria-hidden="true">
                           {day.blocks.map((block) => (
                              <span
                                 className="weeks-ahead__block"
                                 key={block.id}
                                 data-status={block.status}
                                 style={{
                                    top: `${block.top}%`,
                                    height: `calc(${block.height}% - 2px)`,
                                    left: `${block.left}%`,
                                    width: `calc(${block.width}% - 2px)`,
                                 }}
                              />
                           ))}
                        </span>
                     ))}
                  </button>
               ))}
            </div>
         </div>
      </OverlayPanel>
   );
}
