import assert from "node:assert/strict";
import { it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import { getWeekShapes } from "./weeksAhead";

void it("draws every week, in order, on the same hours and weekdays", () => {
   const [current, next] = getWeekShapes(
      [
         createWeek([classAt("saturday", "2026-06-27", "14:00-18:00")], "2026-06-22"),
         createWeek([classAt("monday", "2026-06-15", "08:00-10:00"), classAt("cancelled", TODAY, "10:00-12:00", { status: "cancelled" })]),
      ],
      [1, 2]
   );
   assert.ok(current && next);
   assert.deepEqual([current.week.number, next.week.number], [25, 26]);
   assert.equal(current.classCount, 1, "A cancelled class must not count");
   // Saturday is hidden in the views, but its class has to show up here.
   for (const shape of [current, next])
      assert.deepEqual(
         shape.days.map((day) => day.weekday),
         [1, 2, 6]
      );
   assert.deepEqual(current.days[0]?.blocks, [{ id: "monday", status: "scheduled", top: 0, height: 20, left: 0, width: 100 }]);
   assert.equal(next.days[2]?.blocks[0]?.top, 60);
});
