import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import type { Class, Week } from "../types/weeks";
import { collectNextUpEntries, getBreakSuggestion, getLeadLabel, getNextUpDayLabel, getNextUpSuggestion } from "./nextUp";

const at = (time: string) => new Date(`${TODAY}T${time}:00+02:00`);
function suggest(time: string, ...classes: Class[]) {
   const suggestion = getNextUpSuggestion(collectNextUpEntries([createWeek(classes)]), at(time));
   return suggestion && [suggestion.phase, suggestion.target.schoolClass.id, suggestion.lead];
}

void describe("next up suggestion", () => {
   const running = classAt("running", TODAY, "09:00-10:30");

   void it("picks the earliest class ahead, ignoring past and cancelled ones", () => {
      const past = classAt("past", "2026-06-15", "10:00-11:00");
      const cancelled = classAt("cancelled", TODAY, "11:00-12:00", { status: "cancelled" });
      const later = classAt("later", TODAY, "15:00-16:00");
      assert.deepEqual(suggest("09:00", later, past, cancelled, classAt("target", TODAY, "13:00-14:30")), ["upcoming", "target", "In 4 hours"]);
      assert.equal(suggest("09:00", past, cancelled), null);
   });

   void it("switches to the next class ten minutes before it starts", () => {
      const next = classAt("next", TODAY, "10:30-11:30");
      assert.deepEqual(suggest("10:19", running, next), ["now", "running", "Now"]);
      assert.deepEqual(suggest("10:20", running, next), ["upcoming", "next", "In 10 minutes"]);
   });

   void it("points at the class after a break in the last ten minutes", () => {
      const cancelled = classAt("cancelled", TODAY, "10:45-11:00", { status: "cancelled" });
      const entries = collectNextUpEntries([createWeek([running, cancelled, classAt("after-break", TODAY, "11:00-12:00")])]);
      const leadAndFollowing = (time: string) => {
         const suggestion = getNextUpSuggestion(entries, at(time));
         return [suggestion?.lead, suggestion?.following?.schoolClass.id];
      };
      assert.deepEqual(leadAndFollowing("10:19"), ["Now", undefined]);
      assert.deepEqual(leadAndFollowing("10:20"), ["10 min left", "after-break"]);
   });

   void it("keeps the running class to its end when a break or nothing follows", () => {
      assert.deepEqual(suggest("10:29", running, classAt("after-break", TODAY, "11:00-12:00")), ["now", "running", "1 min left"]);
      assert.deepEqual(suggest("10:29", running), ["now", "running", "Now"]);
      assert.equal(suggest("10:30", running), null);
   });

   void it("stays hidden until the next class is within a day", () => {
      const tomorrow = classAt("tomorrow", "2026-06-17", "15:00-16:00");
      assert.equal(suggest("14:59", tomorrow), null);
      assert.deepEqual(suggest("15:00", tomorrow), ["upcoming", "tomorrow", "Tomorrow"]);
   });
});

void describe("next up labels", () => {
   void it("leads with minutes, then hours, then Tomorrow", () => {
      const now = at("09:00");
      assert.equal(getLeadLabel(30_000, now), "In 1 minute");
      assert.equal(getLeadLabel(59 * 60_000, now), "In 59 minutes");
      assert.equal(getLeadLabel(60 * 60_000, now), "In 1 hour");
      assert.equal(getLeadLabel(65 * 60_000, now), "In 1 hour, 5 minutes");
      assert.equal(getLeadLabel(3.4 * 3_600_000, now), "In 3 hours");
      // 13 hours ahead lands the same evening, so the clock keeps counting.
      assert.equal(getLeadLabel(13 * 3_600_000, now), "In 13 hours");
      // 12.75 hours ahead crosses midnight, so the calendar word takes over.
      assert.equal(getLeadLabel(12.75 * 3_600_000, at("20:00")), "Tomorrow");
      // Late in the evening a class half past midnight is an hour away, not "Tomorrow".
      assert.equal(getLeadLabel(60 * 60_000, at("23:30")), "In 1 hour");
   });

   void it("marks only a class on the next calendar day as Tomorrow", () => {
      const entries = collectNextUpEntries([createWeek([classAt("today", TODAY, "21:00-22:00"), classAt("tomorrow", "2026-06-17", "08:45-10:00")])]);
      assert.deepEqual(
         entries.map((entry) => getNextUpDayLabel(entry, at("20:00"))),
         [null, "Tomorrow"]
      );
   });
});

void describe("the class that ends a break", () => {
   const lastWeek = createWeek([classAt("before", "2026-12-24", "09:00-10:00")], "2026-12-21");
   const week53 = createWeek([], "2026-12-28");
   const back = createWeek(
      [
         classAt("late", "2027-01-04", "13:00-14:00"),
         classAt("dropped", "2027-01-04", "08:30-09:00", { status: "cancelled" }),
         classAt("back", "2027-01-04", "09:00-10:00"),
      ],
      "2027-01-04"
   );
   const find = (day: string, ...weeks: Week[]) => {
      const suggestion = getBreakSuggestion(weeks, new Date(`${day}T10:00:00+01:00`));
      return suggestion && [suggestion.phase, suggestion.target.schoolClass.id, suggestion.lead];
   };
   const answer = ["break", "back", "Back Mon 4 Jan, 09:00"];

   void it("skips empty weeks, past and cancelled classes across the year change", () => {
      assert.deepEqual(find("2026-12-25", back, week53, lastWeek), answer);
      assert.deepEqual(find("2026-12-26", week53, back), answer);
   });

   void it("stays silent once the home week shows the class", () => {
      assert.equal(find("2026-12-28", week53, back), null);
      assert.equal(find("2026-12-23", lastWeek, week53, back), null);
   });

   void it("stays silent when no class is loaded or a week before it is missing", () => {
      assert.equal(find("2026-12-25", lastWeek, week53), null);
      assert.equal(find("2026-12-25", lastWeek, back), null);
      assert.equal(find("2026-12-25", week53, back), null);
   });

   void it("stays silent when an unreadable class could come first", () => {
      const unreadable = [{ id: null, title: "Maths", day: "2026-12-30", time: null }];
      assert.equal(find("2026-12-25", lastWeek, { ...week53, unreadable }, back), null);
      assert.equal(find("2026-12-25", lastWeek, week53, { ...back, unreadable }), null);
   });
});
