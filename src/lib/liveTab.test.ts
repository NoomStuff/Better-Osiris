import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Class } from "../types/weeks";
import { getLiveTab } from "./liveTab";
import { collectNextUpEntries } from "./nextUp";

const make = (start: string, end: string): Class => ({
   id: start,
   title: "Maths",
   subject: "",
   start: `2026-06-16T${start}:00`,
   end: `2026-06-16T${end}:00`,
   teacher: "",
   room: "B2.14",
   location: "",
   description: "",
   status: "scheduled",
});
const entries = collectNextUpEntries([
   { week: { offset: 0, number: 25, start: "2026-06-15", end: "2026-06-21" }, classes: [make("09:00", "11:00"), make("13:00", "14:00")] },
]);
const at = (time: string) => getLiveTab(entries, new Date(`2026-06-16T${time}:00+02:00`));

void describe("live tab", () => {
   void it("counts the running class down", () => assert.deepEqual(at("10:30"), { title: "30 min left · B2.14", badge: "30", remaining: 0.25 }));
   void it("shortens three digits to hours", () => assert.equal(at("09:15")?.badge, "1h"));
   void it("announces a class an hour ahead and stays quiet before that", () => {
      assert.equal(at("11:30"), null);
      assert.equal(at("12:45")?.title, "In 15 min · B2.14");
   });
});
