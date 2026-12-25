import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { normalizeWeeksResponse } from "./osirisRosterNormalizer.js";
import type { OsirisRosterEntry, OsirisRosterResponse } from "./osirisSchema.js";

const originalTimeZone = process.env["ROSTER_TIME_ZONE"];
afterEach(() => {
   if (originalTimeZone === undefined) delete process.env["ROSTER_TIME_ZONE"];
   else process.env["ROSTER_TIME_ZONE"] = originalTimeZone;
});

function createRoster(overrides: Partial<OsirisRosterEntry> = {}): OsirisRosterResponse {
   const entry: OsirisRosterEntry = {
      id_rooster: "lesson",
      datum: "2026-06-16",
      onderwerp: "Title - Subject - Description - Extra detail",
      subonderwerp: "   ",
      tijd_vanaf: "9:00",
      tijd_tm: "10:30:45",
      locatie: "A1",
      locatie_adres: "Campus",
      docenten: [{ naam: "First" }, { naam: " " }, { naam: "Second" }],
      ...overrides,
   };
   return { offset: 3, items: [{ startdatum: "2026-06-15", dagen: [{ datum: "2026-06-16", rooster: [entry] }] }] };
}

const normalizeClass = (overrides?: Partial<OsirisRosterEntry>) => normalizeWeeksResponse(createRoster(overrides), 3, 1)[0]?.classes[0];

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
      assert.deepEqual(normalizeWeeksResponse(createRoster(), 3, 1), [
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
      assert.throws(() => normalizeWeeksResponse(createRoster(), 4, 1), /incomplete or mismatched week batch/);
      assert.throws(() => normalizeClass({ tijd_tm: "9:00" }), /invalid time range/);
   });
});
