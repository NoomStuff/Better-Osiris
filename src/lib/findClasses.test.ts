import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Class } from "../types/weeks";
import { findClasses } from "./findClasses";

const make = (id: string, title: string, room: string, date: string): Class => ({
   id,
   title,
   subject: "",
   start: `${date}T09:00:00`,
   end: `${date}T10:00:00`,
   teacher: "J. de Vries",
   room,
   location: "",
   description: "",
   status: "scheduled",
});
const weeks = [
   {
      week: { offset: 0, number: 25, start: "2026-06-15", end: "2026-06-21" },
      classes: [make("past", "Maths", "B2.14", "2026-06-15"), make("soon", "Maths", "A0.12", "2026-06-17"), make("dutch", "Dutch", "B2.14", "2026-06-18")],
   },
];
const now = new Date("2026-06-16T10:00:00+02:00");
const ids = (query: string) => findClasses(weeks, query, now).map(({ schoolClass }) => schoolClass.id);

void describe("find classes", () => {
   void it("lists upcoming matches before past ones", () => assert.deepEqual(ids("maths"), ["soon", "past"]));
   void it("needs every word to match somewhere", () => assert.deepEqual(ids("vries b2.14 dutch"), ["dutch"]));
   void it("shows only what is ahead before anything is typed", () => assert.deepEqual(ids(" "), ["soon", "dutch"]));
});
