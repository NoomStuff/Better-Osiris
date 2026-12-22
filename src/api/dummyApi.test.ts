import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseOsirisTokenSettings, parseRosterConfig, parseWeekBatch } from "../../shared/rosterValidation";
import { MAX_WEEK_LIMIT } from "../../shared/weeks";
import { dummyFetch } from "./dummyApi";

void describe("dummy API", () => {
   void it("answers every route in the shape the app validates", async () => {
      const batch = parseWeekBatch(await dummyFetch("/api/roster/weeks?offset=5&limit=5").json());
      assert.deepEqual(
         batch.weeks.map((week) => week.week.offset),
         [5, 6, 7, 8, 9]
      );
      const saved = (await dummyFetch("/api/settings/osiris-token", "PUT").json()) as { verifiedBatch: unknown };
      assert.equal(parseWeekBatch(saved.verifiedBatch).limit, MAX_WEEK_LIMIT);
      assert.equal(parseOsirisTokenSettings(saved).contextId, batch.contextId);
      assert.equal(parseRosterConfig(await dummyFetch("/api/roster/config").json()).timeZone, batch.timeZone);
      assert.equal(dummyFetch("/api/unknown").status, 404);
   });
   void it("puts today inside the first week", async () => {
      const batch = parseWeekBatch(await dummyFetch("/api/roster/weeks?offset=0&limit=1").json());
      const today = new Intl.DateTimeFormat("en-CA").format(new Date());
      const week = batch.weeks[0]?.week;
      assert.ok(week && week.start <= today && today <= week.end);
   });
});
