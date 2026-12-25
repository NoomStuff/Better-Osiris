import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { normalizeWeeksResponse } from "./osirisRosterNormalizer.js";
import { parseOsirisRosterResponse } from "./osirisSchema.js";

const originalTimeZone = process.env["ROSTER_TIME_ZONE"];
afterEach(() => {
   if (originalTimeZone === undefined) delete process.env["ROSTER_TIME_ZONE"];
   else process.env["ROSTER_TIME_ZONE"] = originalTimeZone;
});

const entry = {
   id_rooster: "lesson",
   datum: "2026-06-16",
   onderwerp: "Title - Subject - Description - Extra detail",
   subonderwerp: "   ",
   tijd_vanaf: "9:00",
   tijd_tm: "10:30:45",
   locatie: "A1",
   locatie_adres: "Campus",
   docenten: [{ naam: "First" }, { naam: " " }, { naam: "Second" }],
};
const createRoster = (...rows: unknown[]) =>
   parseOsirisRosterResponse({ offset: 3, items: [{ startdatum: "2026-06-15", dagen: [{ datum: "2026-06-16", rooster: rows }] }] });
/** Rows next to one good class, so a response never looks broken as a whole. */
const normalizeRows = (...rows: object[]) =>
   normalizeWeeksResponse(createRoster({ ...entry, id_rooster: "good" }, ...rows.map((row) => ({ ...entry, ...row }))), 3, 1)[0];
const normalizeClass = (overrides: object = {}) => normalizeWeeksResponse(createRoster({ ...entry, ...overrides }), 3, 1)[0]?.classes[0];

void describe("OSIRIS roster normalizer", () => {
   void it("maps an OSIRIS week and class to the app's shape", () => {
      const details = {
         title: "Title",
         subject: "Subject",
         description: "Description - Extra detail",
         teacher: "First, Second",
         room: "A1",
         location: "Campus",
      };
      assert.deepEqual(normalizeWeeksResponse(createRoster(entry), 3, 1), [
         {
            week: { offset: 3, number: 25, start: "2026-06-15", end: "2026-06-21" },
            classes: [{ id: "lesson", ...details, start: "2026-06-16T09:00:00", end: "2026-06-16T10:30:45", status: "scheduled" }],
         },
      ]);
   });

   void it("reads the date part of full timestamps in the configured roster time zone", () => {
      process.env["ROSTER_TIME_ZONE"] = "Asia/Tokyo";
      // 2026-06-15T15:30Z is 2026-06-16T00:30 in Tokyo, so the class lands on June 16.
      assert.equal(normalizeClass({ datum: "2026-06-15T15:30:00Z" })?.start, "2026-06-16T09:00:00");
   });

   void it("reads a cancellation from any status field, and leaves changes to the client that has the previous snapshot", () => {
      assert.equal(normalizeClass({ status: "", status_omschrijving: "Geannuleerd" })?.status, "cancelled");
      assert.equal(normalizeClass({ roosterstatus: "VERVALLEN" })?.status, "cancelled");
      assert.equal(normalizeClass({ status_omschrijving: "Gewijzigd" })?.status, "scheduled");
   });

   void it("numbers weeks from their Monday, so week 53 needs nothing from OSIRIS", () => {
      const items = ["2026-12-21", "2026-12-28", "2027-01-04"].map((startdatum) => ({ startdatum, dagen: [] }));
      const weeks = normalizeWeeksResponse({ offset: 0, items }, 0, 5);
      assert.deepEqual(
         weeks.map(({ week }) => week.number),
         [52, 53, 1]
      );
   });

   void it("rejects batches that do not answer the request", () => {
      assert.throws(() => normalizeWeeksResponse({ offset: 3, items: [] }, 3, 2), /incomplete or mismatched week batch/);
      assert.throws(() => normalizeWeeksResponse(createRoster(entry), 4, 1), /incomplete or mismatched week batch/);
      assert.throws(() => normalizeWeeksResponse(createRoster({ onderwerp: "A" }, { onderwerp: "B" }), 3, 1), /no readable classes/);
   });

   void it("keeps a class whose optional text is missing", () => {
      const schoolClass = normalizeClass({ onderwerp: null, subonderwerp: null, locatie: null, locatie_adres: null, docenten: null });
      assert.deepEqual([schoolClass?.title, schoolClass?.room, schoolClass?.teacher], ["Untitled class", "", ""]);
      assert.equal(normalizeClass({ onderwerp: "", subonderwerp: "Exam" })?.title, "Exam");
   });

   void it("reports what is known about a class that can't be placed", () => {
      const known = { id: "lesson", title: "Title", day: "2026-06-16", time: "09:00" };
      const cases: [object, object][] = [
         [{ tijd_tm: null }, known],
         [{ tijd_tm: "9:00" }, known],
         [{ id_rooster: null }, { ...known, id: null }],
         [{ tijd_tm: "8:00" }, { ...known, time: null }],
         [{ tijd_vanaf: "soon" }, { ...known, time: null }],
         [{ datum: "2026-09-01" }, { ...known, day: null }],
      ];
      for (const [row, expected] of cases) {
         const week = normalizeRows(row);
         assert.deepEqual(week?.unreadable, [expected], JSON.stringify(row));
         assert.deepEqual(
            week.classes.map((item) => item.id),
            ["good"]
         );
      }
      const brokenDay = parseOsirisRosterResponse({ offset: 3, items: [{ startdatum: "2026-06-15", dagen: [{ datum: "2026-06-17" }] }] });
      assert.deepEqual(normalizeWeeksResponse(brokenDay, 3, 1)[0]?.unreadable, [{ id: null, title: "", day: "2026-06-17", time: null }]);
   });

   void it("shows a class with an unreadable status, but never as certain", () => {
      const week = normalizeRows({ status: { code: 3 }, status_omschrijving: "Definitief" });
      assert.deepEqual([week?.classes.length, week?.unreadable?.[0]?.id], [2, "lesson"]);
      const cancelled = normalizeRows({ status: { code: 3 }, status_omschrijving: "Vervallen" });
      assert.deepEqual([cancelled?.classes[1]?.status, cancelled?.unreadable], ["cancelled", undefined]);
   });

   void it("ignores an exact duplicate and reports one that contradicts the first", () => {
      assert.equal(normalizeRows({}, {})?.unreadable, undefined);
      assert.equal(normalizeRows({}, { status: "Vervallen" })?.unreadable?.[0]?.id, "lesson");
      assert.deepEqual(normalizeRows({}, { tijd_vanaf: "10:00" })?.unreadable, [{ id: null, title: "Title", day: "2026-06-16", time: "10:00" }]);
   });
});
