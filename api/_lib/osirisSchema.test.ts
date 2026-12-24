import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOsirisRosterResponse } from "./osirisSchema.js";

const entry = {
   id_rooster: "id",
   datum: "2026-06-16",
   onderwerp: "Title",
   subonderwerp: "",
   tijd_vanaf: "09:00:59",
   tijd_tm: "10:00:00",
   locatie: "",
   locatie_adres: "",
   docenten: [],
};
const parseEntry = (value: unknown) =>
   parseOsirisRosterResponse({ offset: 0, items: [{ week: 25, startdatum: "2026-06-15", dagen: [{ datum: "2026-06-16", rooster: [value] }] }] });

void describe("OSIRIS response schema", () => {
   void it("ignores fields the timetable does not use", () => {
      assert.doesNotThrow(() => parseEntry({ ...entry, actueel: "maybe", nieuw_veld: 1 }));
   });

   void it("rejects missing fields and impossible dates or times", () => {
      assert.throws(() => parseEntry({}), /id_rooster must be a string/);
      assert.throws(() => parseEntry({ ...entry, tijd_vanaf: "09:00:60" }), /valid 24-hour time/);
      assert.throws(() => parseEntry({ ...entry, tijd_tm: "24:00" }), /valid 24-hour time/);
      assert.throws(() => parseEntry({ ...entry, datum: "2026-02-30" }), /valid date/);
   });
});
