import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import { findClasses } from "./findClasses";

const weeks = [
   createWeek([
      classAt("past", "2026-06-15", "09:00-10:00", { title: "Maths", room: "B2.14" }),
      classAt("soon", "2026-06-17", "09:00-10:00", { title: "Maths", room: "A0.12" }),
      classAt("dutch", "2026-06-18", "09:00-10:00", { title: "Dutch", room: "B2.14" }),
   ]),
];
const ids = (query: string) => findClasses(weeks, query, new Date(`${TODAY}T10:00:00+02:00`)).map(({ schoolClass }) => schoolClass.id);

void describe("find classes", () => {
   void it("lists upcoming matches before past ones", () => assert.deepEqual(ids("maths"), ["soon", "past"]));
   void it("needs every word to match somewhere", () => assert.deepEqual(ids("vries b2.14 dutch"), ["dutch"]));
   void it("shows only what is ahead before anything is typed", () => assert.deepEqual(ids(" "), ["soon", "dutch"]));
});
