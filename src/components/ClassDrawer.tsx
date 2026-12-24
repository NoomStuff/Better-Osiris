import type { ReactNode } from "react";
import { fullDayLabel, parseLocalDateTime, timeLabel } from "../lib/date";
import { CLASS_STATUS_ICONS, normalizeClassField } from "../lib/classFormat";
import { useOverlayScrollbar } from "../hooks/useOverlayScrollbar";
import { usePanelClose } from "../hooks/usePanelClose";
import type { Class } from "../types/weeks";
import { OverlayPanel } from "./OverlayPanel";
import "./ClassDrawer.css";

interface ClassDrawerProps {
   schoolClass: Class | null;
   onClose: () => void;
}

export function ClassDrawer({ schoolClass, onClose }: ClassDrawerProps) {
   const { isClosing, close: closePanel } = usePanelClose(schoolClass?.id ?? null, onClose);
   const detailsRef = useOverlayScrollbar();

   if (!schoolClass) {
      return null;
   }

   const startDate = parseLocalDateTime(schoolClass.start);
   const endDate = parseLocalDateTime(schoolClass.end);
   const room = schoolClass.room.trim();
   const location = schoolClass.location.trim();
   const title = schoolClass.title.trim();
   const subtitle = schoolClass.subject.trim();
   const teacher = schoolClass.teacher.trim();
   const details = schoolClass.description.trim();
   const showDetails = hasSubstantiveDetails(details, title, subtitle);
   const previous = schoolClass.status === "changed" ? schoolClass.previous : undefined;
   const previousStartDate = previous ? parseLocalDateTime(previous.start) : null;
   const previousEndDate = previous ? parseLocalDateTime(previous.end) : null;
   const dateValue = fullDayLabel.format(startDate);
   const previousDateValue = previousStartDate ? fullDayLabel.format(previousStartDate) : null;
   const timeValue = formatTimeRange(startDate, endDate);
   const previousTimeValue = previousStartDate && previousEndDate ? formatTimeRange(previousStartDate, previousEndDate) : null;
   const previousRoom = previous?.room.trim() ?? "";
   const previousLocation = previous?.location.trim() ?? "";
   const previousTeacher = previous?.teacher.trim() ?? "";
   const previousDetails = previous?.description.trim() ?? "";
   const showPreviousDetails = hasSubstantiveDetails(previousDetails, previous?.title ?? "", previous?.subject ?? "");
   const place = getPlace(room, location);
   const previousPlace = previous ? getPlace(previousRoom, previousLocation) : null;
   const locationChanged = Boolean(previous && (room || previousRoom) && previousLocation !== location);
   const previousPlaceValue = previousPlace && previousPlace !== place ? previousPlace : null;
   const teacherValue = teacher || "Not set";
   const previousTeacherValue = previous && previousTeacher !== teacher ? previousTeacher || "Not set" : null;
   const isCancelled = schoolClass.status === "cancelled";
   const isAdded = schoolClass.status === "added";
   const isPlaceEmpty = place === "Not set";
   const isTeacherEmpty = teacherValue === "Not set";
   const isDetailsEmpty = details === "";
   const distinctLocation = Boolean(room && location && normalizeClassField(location) !== normalizeClassField(room));
   const roomLabelCurrent = locationChanged ? location || "Not set" : distinctLocation ? location : "Room";
   const roomLabelPrevious = locationChanged ? previousLocation || "Not set" : null;
   return (
      <OverlayPanel
         className="class-panel"
         closeLabel="Close class details"
         showCloseButton
         label="Class details"
         placement="bottom"
         anchorSelector=".grid-class[data-selected]"
         isClosing={isClosing}
         closeOnSwipeDown
         swipeIgnoreSelector=".class-panel__content"
         onClose={closePanel}
      >
         <header className="class-panel__header overlay-panel__header">
            <div className="class-panel__title">
               <h2>{title || "Untitled class"}</h2>
               {schoolClass.status !== "scheduled" ? <ClassStatusBadge status={schoolClass.status} /> : null}
            </div>
            {subtitle ? <p>{subtitle}</p> : null}
            {previous && previous.title !== schoolClass.title ? <PreviousIdentity label="Previous title" value={previous.title} /> : null}
            {previous && previous.subject !== schoolClass.subject ? <PreviousIdentity label="Previous subject" value={previous.subject} /> : null}
         </header>

         <div ref={detailsRef} className="class-panel__content">
            <section className="class-panel__facts" aria-label="Where and when">
               <div className="class-panel__stats">
                  <div className="class-panel__stat class-panel__time">
                     <div className="class-panel__label">
                        <i className="fa-regular fa-calendar" aria-hidden="true" />
                        <ChangeValue current={dateValue} previous={previousDateValue !== dateValue ? previousDateValue : null} cancelled={isCancelled} />
                     </div>
                     <ChangeValue
                        className="class-panel__time-value"
                        current={timeValue}
                        previous={previousTimeValue !== timeValue ? previousTimeValue : null}
                        cancelled={isCancelled}
                        added={isAdded}
                     />
                  </div>

                  <div className="class-panel__stat class-panel__place">
                     <div className="class-panel__glance-context class-panel__label">
                        <i className="fa-solid fa-location-dot" aria-hidden="true" />
                        <ChangeValue current={roomLabelCurrent} previous={roomLabelPrevious} cancelled={isCancelled} />
                     </div>
                     <ChangeValue
                        className={`class-panel__stat-value${isPlaceEmpty ? " class-panel__value--empty" : ""}`}
                        current={place}
                        previous={previousPlaceValue}
                        cancelled={isCancelled}
                        added={isAdded}
                     />
                  </div>
               </div>

               <section className="class-panel__teacher" aria-label="Teacher">
                  <div className="class-panel__label">
                     <i className="fa-solid fa-user" aria-hidden="true" />
                     <span>Teacher</span>
                  </div>
                  <ChangeValue className={isTeacherEmpty ? "class-panel__value--empty" : undefined} current={teacherValue} previous={previousTeacherValue} />
               </section>

               {showDetails || showPreviousDetails ? (
                  <section className="class-panel__notes" aria-label="Details">
                     <div className="class-panel__label">
                        <i className="fa-solid fa-align-left" aria-hidden="true" />
                        <span>Details</span>
                     </div>
                     <ChangeValue
                        className={`class-panel__notes-value${isDetailsEmpty ? " class-panel__value--empty" : ""}`}
                        current={details || "Not set"}
                        previous={previous && previousDetails !== details ? previousDetails || "Not set" : null}
                     />
                  </section>
               ) : null}
            </section>
         </div>
      </OverlayPanel>
   );
}

interface ChangeValueProps {
   className?: string | undefined;
   current: ReactNode;
   previous: ReactNode | null;
   cancelled?: boolean;
   added?: boolean;
}

function ChangeValue({ className, current, previous, cancelled = false, added = false }: ChangeValueProps) {
   if (previous === null) {
      if (cancelled) {
         return <s className={["class-panel__cancelled-value", className].filter(Boolean).join(" ")}>{current}</s>;
      }

      if (added) {
         return (
            <span className={["class-panel__added-value", className].filter(Boolean).join(" ")}>
               <i className="fa-solid fa-plus" aria-hidden="true" />
               <strong>{current}</strong>
            </span>
         );
      }

      return <span className={className}>{current}</span>;
   }

   return (
      <span className={["class-panel__change-values", className].filter(Boolean).join(" ")}>
         <s>{previous}</s>
         <i className="fa-solid fa-arrow-right" aria-hidden="true" />
         <strong>{current}</strong>
      </span>
   );
}

function ClassStatusBadge({ status }: { status: Exclude<Class["status"], "scheduled"> }) {
   return (
      <span className={`class-panel__status class-panel__status--${status}`}>
         <i className={CLASS_STATUS_ICONS[status]} aria-hidden="true" />
         {status}
      </span>
   );
}

function PreviousIdentity({ label, value }: { label: string; value: string }) {
   return (
      <p className="class-panel__identity-history">
         <span>{label}</span>
         <s>{value || "Not set"}</s>
      </p>
   );
}

function hasSubstantiveDetails(text: string, title: string, subject: string) {
   return Boolean(text) && normalizeClassField(text) !== normalizeClassField(title) && normalizeClassField(text) !== normalizeClassField(subject);
}

function formatTimeRange(start: Date, end: Date) {
   return `${timeLabel.format(start)} – ${timeLabel.format(end)}`;
}

function getPlace(room: string, location: string) {
   return room || location || "Not set";
}
