import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import type { Class } from "../types/weeks";
import { getCurrentAgendaSegment, getDayTimeline } from "./dayTimeline";
import { getDays, getPositionedClasses } from "./weekLayout";

const at = (time: string) => new Date(`${TODAY}T${time}:00+02:00`);
const breaks = (...classes: Class[]) =>
   [...getDayTimeline(getPositionedClasses(classes)).breaksBefore].map(([id, segment]) => [id, segment.startDate, segment.endDate]);

void describe("breaks between classes", () => {
   void it("starts a break when the longest overlapping class ends", () =>
      assert.deepEqual(
         breaks(
            classAt("long", TODAY, "09:00-12:00"),
            classAt("short", TODAY, "09:30-10:00"),
            classAt("third", TODAY, "11:00-11:30"),
            classAt("next", TODAY, "13:00-14:00")
         ),
         [["next", at("12:00"), at("13:00")]]
      ));
   void it("counts the time of a cancelled class as free", () => {
      const classes = [
         classAt("cancelled", TODAY, "09:00-12:00", { status: "cancelled" }),
         classAt("a", TODAY, "09:00-10:00"),
         classAt("b", TODAY, "11:00-12:00"),
      ];
      const days = getDays(createWeek().week, getPositionedClasses(classes));
      assert.deepEqual(breaks(...classes), [["b", at("10:00"), at("11:00")]]);
      assert.equal(getCurrentAgendaSegment(days, at("10:30"))?.type, "break");
   });
});
