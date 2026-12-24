import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import { getDefaultExpandedDays, getNextClassDay } from "./agendaPolicy";
import { getDays, getPositionedClasses } from "./weekLayout";

const MONDAY = "2026-06-15";
const WEDNESDAY = "2026-06-17";
const week = createWeek([classAt("monday", MONDAY, "09:00-10:00"), classAt("wednesday", WEDNESDAY, "09:00-10:00")]);
const days = getDays(week.week, getPositionedClasses(week.classes)).slice(0, 3);
const now = new Date(`${TODAY}T12:00:00+02:00`);
const expanded = (...[mode, isHomeWeek, nextClassDay]: [Parameters<typeof getDefaultExpandedDays>[2], boolean, string | null]) => [
   ...getDefaultExpandedDays(days, now, mode, isHomeWeek, nextClassDay),
];

void describe("agenda automatic folding", () => {
   void it("single opens only the next class day, and nothing when that day is not in this week", () => {
      assert.deepEqual(expanded("single", false, WEDNESDAY), [WEDNESDAY]);
      assert.deepEqual(expanded("single", true, "2026-06-23"), []);
      assert.deepEqual(expanded("single", true, null), []);
   });
   void it("all opens every shown day", () => assert.deepEqual(expanded("all", true, null), [MONDAY, TODAY, WEDNESDAY]));
   void it("smart opens today and later days with classes in the home week", () => assert.deepEqual(expanded("smart", true, null), [TODAY, WEDNESDAY]));
   void it("smart opens every day with classes in another week", () => assert.deepEqual(expanded("smart", false, null), [MONDAY, WEDNESDAY]));
});

void it("finds the earliest class ahead that is not cancelled across known weeks", () => {
   const weeks = [
      createWeek([classAt("later", "2026-06-23", "10:00-11:00")], "2026-06-22"),
      createWeek([
         classAt("past", MONDAY, "10:00-11:00"),
         classAt("cancelled", TODAY, "13:00-14:00", { status: "cancelled" }),
         classAt("next", WEDNESDAY, "10:00-11:00"),
      ]),
   ];
   assert.equal(getNextClassDay(weeks, now), WEDNESDAY);
   assert.equal(getNextClassDay(weeks, new Date("2026-06-24T09:00:00+02:00")), null);
});
