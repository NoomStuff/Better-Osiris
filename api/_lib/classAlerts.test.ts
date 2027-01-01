import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster.js";
import type { Class, Week } from "../../shared/weeks.js";
import { describeClassAlert, getTimedClasses, planClassAlerts } from "./classAlerts.js";

const ZONE = "Europe/Amsterdam";
const MINUTE = 60_000;
const at = (time: string, day = TODAY) => Date.parse(`${day}T${time}:00+02:00`);
const database = classAt("db", TODAY, "13:00-14:30", { title: "Database", room: "C1.05" });
const maths = classAt("maths", TODAY, "15:00-16:00", { title: "Maths", room: "A0.12" });
const describeAt = (classes: Class[], time: string, expected = 0, changes: Partial<Week> = {}) =>
   describeClassAlert([{ ...createWeek(classes), ...changes }], ZONE, at(time), expected);
const plan = (classes: Class[], lead: number, now: number, alerted?: number) =>
   planClassAlerts(getTimedClasses([createWeek(classes)], ZONE), lead * MINUTE, now, alerted);

void describe("what an alert says", () => {
   void it("names the current room of the planned class", () => {
      assert.deepEqual(describeAt([database, maths], "12:55", at("13:00")), {
         title: "C1.05, 13:00",
         body: "Database",
         expiresAt: at("14:30"),
         classId: "db",
      });
   });
   void it("names every room when classes start together, and admits a missing one", () => {
      const english = classAt("en", TODAY, "13:00-14:00", { title: "English", room: " " });
      const alert = describeAt([database, english], "12:55", at("13:00"));
      assert.deepEqual([alert?.title, alert?.body], ["No room yet or C1.05, 13:00", "English or Database"]);
   });
   void it("says a planned class is cancelled and names the next one", () => {
      const alert = describeAt([{ ...database, status: "cancelled" }, maths], "12:55", at("13:00"));
      assert.deepEqual([alert?.title, alert?.body], ["13:00 is cancelled", "Database. Next: A0.12, 15:00"]);
      const backToBack = [classAt("en", TODAY, "12:00-13:00"), { ...database, status: "cancelled" }] as Class[];
      assert.equal(describeAt(backToBack, "12:01", at("13:00"))?.body, "Database. No more classes planned");
   });
   void it("calls a class gone only when the timetable of that day is complete", () => {
      assert.equal(describeAt([maths], "12:55", at("13:00"))?.title, "13:00 is gone from OSIRIS");
      assert.equal(describeAt([maths], "12:55", at("13:00"), { unreadable: [{ id: null, title: "", day: TODAY, time: null }] }), null);
      // OSIRIS can move on to next week before this one is over.
      assert.equal(describeClassAlert([createWeek([], "2026-06-22")], ZONE, at("12:55"), at("13:00")), null);
   });
   void it("names the day of a class that isn't today, and the date of one after a vacation", () => {
      const later = (day: string, start: string) => describeClassAlert([createWeek([classAt("a", day, "09:00-10:00")], start)], ZONE, at("12:55"), 0)?.title;
      assert.equal(later("2026-06-18", "2026-06-15"), "B12, Thu 09:00");
      assert.equal(later("2026-07-13", "2026-07-13"), "B12, Mon 13 Jul 09:00");
      assert.equal(describeAt([], "12:55")?.title, "No classes planned");
   });
});

void describe("the plan", () => {
   void it("wakes once per class start, skips cancelled classes and the one it is about, and ends with a check-in", () => {
      const english = classAt("en", TODAY, "13:00-14:00");
      const cancelled = classAt("x", TODAY, "17:00-18:00", { status: "cancelled" });
      const wakeUps = [
         { at: at("12:50"), start: at("13:00") },
         { at: at("14:50"), start: at("15:00") },
         { at: at("14:50") + 24 * 60 * MINUTE, start: 0 },
      ];
      assert.deepEqual(plan([database, english, maths, cancelled], 10, at("09:00")), wakeUps);
      assert.deepEqual(plan([database, maths], 10, at("12:50") - 500, at("13:00")), wakeUps.slice(1));
   });
   void it("keeps a check-in through a vacation", () => {
      assert.deepEqual(plan([], 5, at("09:00")), [{ at: at("09:00") + 14 * 24 * 60 * MINUTE, start: 0 }]);
   });
   void it("stays small for a full timetable", () => {
      const classes = ["15", "16", "17", "18", "19"].flatMap((day) =>
         ["09", "11", "13"].map((hour) => classAt(day + hour, `2026-06-${day}`, `${hour}:00-${hour}:45`))
      );
      assert.equal(plan(classes, 5, at("00:00", "2026-06-15")).length, 9);
   });
   void it("follows the wall clock over both clock changes", () => {
      for (const [day, utc] of [
         ["2026-03-27", "07:55"],
         ["2026-03-30", "06:55"],
         ["2026-10-23", "06:55"],
         ["2026-10-26", "07:55"],
      ] as const) {
         const [first] = plan([classAt("a", day, "09:00-10:00")], 5, Date.parse(`${day}T00:00:00Z`));
         assert.equal(first?.at, Date.parse(`${day}T${utc}:00Z`), day);
      }
   });
});
