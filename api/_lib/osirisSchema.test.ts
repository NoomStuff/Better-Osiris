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
   parseOsirisRosterResponse({ offset: 0, items: [{ startdatum: "2026-06-15", dagen: [{ datum: "2026-06-16", rooster: [value] }] }] });

void describe("OSIRIS response schema", () => {
   void it("ignores fields the timetable does not use", () => {
      assert.doesNotThrow(() => parseEntry({ ...entry, actueel: "maybe", nieuw_veld: 1 }));
   });

   void it("leaves out required values it can't read, and falls back to the day a row is listed under", () => {
      const read = (value: unknown) => parseEntry(value).items[0]?.dagen[0]?.rooster[0];
      assert.equal(read({ ...entry, tijd_vanaf: "09:00:60" })?.tijd_vanaf, null);
      assert.equal(read({ ...entry, tijd_tm: "24:00" })?.tijd_tm, null);
      assert.equal(read({ ...entry, id_rooster: null })?.id_rooster, null);
      assert.equal(read({ ...entry, id_rooster: 12 })?.id_rooster, "12");
      assert.equal(read({ ...entry, datum: "2026-02-30" })?.datum, "2026-06-16");
      assert.equal(read({ ...entry, datum: "06-07-2026" })?.datum, "2026-06-16");
      assert.equal(read("not a row")?.tijd_vanaf, null);
   });

   void it("still rejects a response without readable weeks", () => {
      const week = { startdatum: "2026-06-15", dagen: [] };
      assert.throws(() => parseOsirisRosterResponse("<html>login</html>"), /response must be an object/);
      assert.throws(() => parseOsirisRosterResponse({ items: [week] }), /offset must be an integer/);
      assert.throws(() => parseOsirisRosterResponse({ offset: 0, items: [week, null] }), /items\[1\] must be an object/);
      assert.throws(() => parseOsirisRosterResponse({ offset: 0, items: [{ ...week, startdatum: "soon" }] }), /startdatum must be a valid date/);
      assert.throws(() => parseOsirisRosterResponse({ offset: 0, items: [{ ...week, dagen: null }] }), /dagen must be an array/);
   });
});
