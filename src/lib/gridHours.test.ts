import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import { countClassesOutsideGridHours, getSmartGridHours, normalizeGridHourRange } from "./gridHours";
import { getDays, getPositionedClasses } from "./weekLayout";

void describe("grid hour ranges", () => {
   const week = createWeek([classAt("early", TODAY, "08:30-10:00"), classAt("late", TODAY, "17:00-18:01")]);

   void it("rounds class times outward to whole hours", () => assert.deepEqual(getSmartGridHours([week]), [8, 19]));

   void it("counts a class that sticks out by a minute as hidden", () => {
      const days = getDays(week.week, getPositionedClasses(week.classes));
      assert.equal(countClassesOutsideGridHours(days, [8, 19]), 0);
      assert.equal(countClassesOutsideGridHours(days, [8, 18]), 1);
      assert.equal(countClassesOutsideGridHours(days, [9, 18]), 2);
   });

   void it("always leaves at least one hour", () => {
      assert.deepEqual(normalizeGridHourRange(24, 24), [23, 24]);
      assert.deepEqual(normalizeGridHourRange(0, 0), [0, 1]);
   });
});
