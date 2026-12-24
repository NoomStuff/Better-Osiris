import { Fragment } from "react";
import { DETAILS_SEPARATOR, hasNewStart } from "../lib/classFormat";
import { dayShortLabel, parseLocalDateTime, timeLabel, toDayKey } from "../lib/date";
import type { Class } from "../types/weeks";
import "./ChangedValue.css";

/** The current value, then the struck old one. In that order, so a narrow card cuts off the old value first. */
export function ChangedValue({ schoolClass, field }: { schoolClass: Class; field: "teacher" | "room" }) {
   const previous = schoolClass.status === "changed" ? schoolClass.previous[field].trim() : "";
   const current = schoolClass[field].trim();
   return (
      <>
         {current}
         {previous && previous !== current ? <s className="changed-value">{previous}</s> : null}
      </>
   );
}

/** Renders only for a class that moved. The old day is named when it moved to another one. */
export function ChangedStart({ schoolClass }: { schoolClass: Class }) {
   if (schoolClass.status !== "changed" || !hasNewStart(schoolClass)) return null;
   const current = parseLocalDateTime(schoolClass.start);
   const previous = parseLocalDateTime(schoolClass.previous.start);
   const movedDay = toDayKey(previous) !== toDayKey(current);
   return (
      <>
         {timeLabel.format(current)}
         <s className="changed-value">
            {movedDay ? `${dayShortLabel.format(previous)} ` : ""}
            {timeLabel.format(previous)}
         </s>
      </>
   );
}

/** "Time · Teacher · Room · Location" with every changed part next to what it was. */
export function ClassDetails({ schoolClass }: { schoolClass: Class }) {
   const room = schoolClass.room.trim();
   const location = schoolClass.location.trim();
   const parts = [
      hasNewStart(schoolClass) ? <ChangedStart schoolClass={schoolClass} /> : null,
      schoolClass.teacher.trim() ? <ChangedValue schoolClass={schoolClass} field="teacher" /> : null,
      room ? <ChangedValue schoolClass={schoolClass} field="room" /> : null,
      location && location.toLowerCase() !== room.toLowerCase() ? location : null,
   ].filter((part) => part !== null);
   return parts.map((part, index) => (
      <Fragment key={index}>
         {index > 0 ? DETAILS_SEPARATOR : null}
         {part}
      </Fragment>
   ));
}
