import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Class, Week } from "../types/weeks";
import { getWeekShapes } from "./weeksAhead";

const make = (date: string, start: string, end: string, status: "scheduled" | "cancelled" = "scheduled"): Class => ({
   id: `${date}-${start}`,
   title: "Maths",
   subject: "",
   start: `${date}T${start}:00`,
   end: `${date}T${end}:00`,
   teacher: "",
   room: "",
   location: "",
   description: "",
   status,
});
const weeks: Week[] = [
   { week: { offset: 1, number: 26, start: "2026-06-22", end: "2026-06-28" }, classes: [make("2026-06-27", "14:00", "18:00")] },
   {
      week: { offset: 0, number: 25, start: "2026-06-15", end: "2026-06-21" },
      classes: [make("2026-06-15", "08:00", "10:00"), make("2026-06-16", "10:00", "12:00", "cancelled")],
   },
];

void describe("weeks ahead", () => {
   const shapes = getWeekShapes(weeks, [1, 2]);
   void it("orders weeks and leaves cancelled classes out of the count", () =>
      assert.deepEqual(
         shapes.map((shape) => [shape.week.number, shape.classCount]),
         [
            [25, 1],
            [26, 1],
         ]
      ));
   void it("adds a hidden weekday that has classes, in every row", () =>
      assert.deepEqual(
         shapes.map((shape) => shape.days.map((day) => day.weekday)),
         [
            [1, 2, 6],
            [1, 2, 6],
         ]
      ));
   void it("places blocks on one axis shared by all weeks", () => {
      assert.deepEqual(shapes[0]?.days[0]?.blocks[0], { id: "2026-06-15-08:00", status: "scheduled", top: 0, height: 20, left: 0, width: 100 });
      assert.equal(shapes[1]?.days[2]?.blocks[0]?.top, 60);
   });
   void it("puts overlapping classes side by side", () => {
      const week = { offset: 0, number: 25, start: "2026-06-15", end: "2026-06-21" };
      const [shape] = getWeekShapes([{ week, classes: [make("2026-06-15", "08:00", "10:00"), make("2026-06-15", "09:00", "11:00")] }], [1]);
      assert.deepEqual(
         shape?.days[0]?.blocks.map(({ left, width }) => [left, width]),
         [
            [0, 50],
            [50, 50],
         ]
      );
   });
});
