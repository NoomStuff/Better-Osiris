import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import type { Class } from "../types/weeks";
import { getDays, getHiddenDaysWithClasses, getPositionedClasses, getVisibleDays, getWeekdaysWithClasses } from "./weekLayout";

const layOut = (...classes: Class[]) => getPositionedClasses(classes).map((item) => [item.id, item.overlapIndex, item.overlapCount]);

void describe("overlapping classes", () => {
   void it("share the width with every class in the same cluster and reuse freed columns", () =>
      // a, b and c form one cluster, since b still runs when c starts. d starts after all of them.
      assert.deepEqual(
         layOut(classAt("d", TODAY, "11:00-12:00"), classAt("a", TODAY, "09:00-10:00"), classAt("b", TODAY, "09:30-10:30"), classAt("c", TODAY, "10:00-11:00")),
         [
            ["a", 0, 2],
            ["b", 1, 2],
            ["c", 0, 2],
            ["d", 0, 1],
         ]
      ));
   void it("stay full width when they follow each other or fall on different days", () =>
      assert.deepEqual(
         layOut(classAt("first", TODAY, "09:00-10:00"), classAt("second", TODAY, "10:00-11:00"), classAt("next-day", "2026-06-17", "09:00-11:00")),
         [
            ["first", 0, 1],
            ["second", 0, 1],
            ["next-day", 0, 1],
         ]
      ));
});

void describe("days of a week", () => {
   const week = createWeek([classAt("late", TODAY, "13:00-14:00"), classAt("early", TODAY, "09:00-10:30"), classAt("saturday", "2026-06-20", "09:00-10:00")]);
   const days = getDays(week.week, getPositionedClasses(week.classes));

   void it("sorts classes into all seven calendar days", () =>
      assert.deepEqual(
         days.map((day) => [day.key, day.classes.map((item) => item.id)]),
         [
            ["2026-06-15", []],
            ["2026-06-16", ["early", "late"]],
            ["2026-06-17", []],
            ["2026-06-18", []],
            ["2026-06-19", []],
            ["2026-06-20", ["saturday"]],
            ["2026-06-21", []],
         ]
      ));
   void it("reports a hidden day only when it holds classes", () => {
      const keys = (hidden: typeof days) => hidden.map((day) => day.key);
      assert.deepEqual(keys(getVisibleDays(days, [1, 2])), ["2026-06-15", "2026-06-16"]);
      assert.deepEqual(keys(getHiddenDaysWithClasses(days, [1, 2])), ["2026-06-20"]);
      assert.deepEqual(keys(getHiddenDaysWithClasses(days, [6])), ["2026-06-16"]);
   });
   void it("finds the weekdays used across weeks", () =>
      assert.deepEqual(getWeekdaysWithClasses([week, createWeek([classAt("monday", "2026-06-22", "09:00-10:00")], "2026-06-22")]), [1, 2, 6]));
});
