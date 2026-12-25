import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
   getClassFetchTimes,
   getFreshIncomingWeeks,
   readWeekCache,
   storeWeekCache,
   readSessionClassDiffs,
   storeSessionClassDiffs,
   WEEK_CACHE_KEY,
   type StoredWeek,
} from "./weekPersistence";
import { reconcileWeeks, applySessionClassDiffs, type SessionClassDiffsByWeek } from "./classDiffs";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import { shiftCalendarDate } from "../../shared/calendar";
import type { Week } from "../types/weeks";

void describe("overlapping response freshness", () => {
   void it("retains freshness after a moved class disappears, including after cache reload", () => {
      const source = createWeek([classAt("moved", TODAY, "09:00-10:00")]);
      const destination = createWeek([classAt("moved", "2026-07-28", "09:00-10:00")], "2026-07-27");
      let raw = new Map([[source.week.start, source]]);
      let changes: SessionClassDiffsByWeek = new Map();
      const stored = new Map<string, StoredWeek>([[source.week.start, { data: source, fetchedAt: 1000, checkedAt: 1000, changedAt: 1000 }]]);
      const observations: [Week, number][] = [
         [destination, 3000],
         [{ ...destination, classes: [] }, 4000],
      ];
      for (const [incoming, fetchedAt] of observations) {
         const result = reconcileWeeks(raw, [incoming], changes);
         result.rawWeeks.forEach((data, date) => {
            const old = stored.get(date);
            const direct = date === incoming.week.start;
            assert.ok(direct || old);
            stored.set(date, {
               data,
               fetchedAt: direct ? fetchedAt : (old?.fetchedAt ?? fetchedAt),
               checkedAt: fetchedAt,
               changedAt: fetchedAt,
               classFetchTimes: getClassFetchTimes(old, data, fetchedAt, direct),
            });
         });
         raw = result.rawWeeks;
         changes = result.changes;
      }
      assert.deepEqual(getFreshIncomingWeeks([source], 2000, stored), []);
      assert.deepEqual(getFreshIncomingWeeks([source], 3500, stored), []);
      storeWeekCache({ contextId: "A", timeZone: "Europe/Amsterdam", weeks: [...stored.values()] }, source.week.start);
      const cache = readWeekCache();
      assert.ok(cache);
      const loaded = new Map(cache.weeks.map((item) => [item.data.week.start, item]));
      assert.deepEqual(getFreshIncomingWeeks([source], 3500, loaded), []);
      assert.deepEqual(getFreshIncomingWeeks([source], 5000, loaded), [source]);
   });
   void it("keeps newer weeks while accepting untouched weeks from a delayed batch", () => {
      const current = createWeek();
      const next = createWeek([], "2026-06-22");
      const stored = new Map([[current.week.start, { data: current, fetchedAt: 200, checkedAt: 300, changedAt: 200 }]]);
      assert.deepEqual(getFreshIncomingWeeks([current, next], 100, stored), [next]);
      assert.deepEqual(getFreshIncomingWeeks([current], 200, stored), [current]);
      assert.deepEqual(getFreshIncomingWeeks([current], 400, stored), [current]);
   });
   void it("does not move a class back when its older source week arrives late", () => {
      const movedClass = classAt("moved", "2026-06-23", "09:00-10:00");
      const source = createWeek();
      const destination = createWeek([movedClass], "2026-06-22");
      const oldSource = createWeek([classAt("moved", TODAY, "09:00-10:00")]);
      const stored = new Map([
         [source.week.start, { data: source, fetchedAt: 100, checkedAt: 100, changedAt: 300 }],
         [destination.week.start, { data: destination, fetchedAt: 300, checkedAt: 300, changedAt: 300 }],
      ]);
      const raw = new Map([...stored].map(([date, entry]) => [date, entry.data]));
      const result = reconcileWeeks(raw, getFreshIncomingWeeks([oldSource], 200, stored), new Map());
      assert.deepEqual(result.rawWeeks.get(source.week.start)?.classes, []);
      assert.deepEqual(result.rawWeeks.get(destination.week.start)?.classes, [movedClass]);
      assert.deepEqual(result.notifications, []);
      assert.deepEqual(getFreshIncomingWeeks([oldSource], 400, stored), [oldSource]);
   });
});
void describe("date and account scoped persistence", () => {
   void it("retains future weeks and all three timestamps across hydration", () => {
      const cache = {
         contextId: "A",
         timeZone: "Europe/Amsterdam",
         weeks: [0, 7, 14].map((days) => ({ data: createWeek([], shiftCalendarDate("2026-06-15", days)), fetchedAt: 100, checkedAt: 200, changedAt: 50 })),
      };
      storeWeekCache(cache, "2026-06-15");
      assert.deepEqual(readWeekCache(), cache);
   });
   void it("bounds saved weeks and retains current and previous weeks", () => {
      storeWeekCache(
         {
            contextId: "A",
            timeZone: "Europe/Amsterdam",
            weeks: Array.from({ length: 52 }, (_, index) => ({
               data: createWeek([], shiftCalendarDate("2026-06-08", index * 7)),
               fetchedAt: index + 1,
               checkedAt: index + 1,
               changedAt: index + 1,
            })),
         },
         "2026-06-15"
      );
      const stored = readWeekCache();
      assert.equal(stored?.weeks.length, 32);
      assert.ok(stored.weeks.some((row) => row.data.week.start === "2026-06-15"));
      assert.ok(stored.weeks.some((row) => row.data.week.start === "2026-06-08"));
   });
   void it("remembers which classes couldn't be read", () => {
      const data = { ...createWeek(), unreadable: [{ id: null, title: "Maths", day: TODAY, time: null }] };
      storeWeekCache({ contextId: "A", timeZone: "Europe/Amsterdam", weeks: [{ data, fetchedAt: 1, checkedAt: 1, changedAt: 1 }] }, "2026-06-15");
      assert.deepEqual(readWeekCache()?.weeks[0]?.data, data);
   });
   void it("discards corrupt cached data", () => {
      window.localStorage.setItem(WEEK_CACHE_KEY, '{"contextId":"A","timeZone":"Europe/Amsterdam","weeks":[{}]}');
      assert.equal(readWeekCache(), null);
      assert.equal(window.localStorage.getItem(WEEK_CACHE_KEY), null);
   });
   void it("restores removals only in their original account, zone and dated week", () => {
      const old = createWeek([classAt("removed", TODAY, "09:00-10:00")]);
      const empty = createWeek();
      const result = reconcileWeeks(new Map([[old.week.start, old]]), [empty], new Map());
      storeSessionClassDiffs(result.changes, "A", "Europe/Amsterdam");
      const restored = readSessionClassDiffs("A", "Europe/Amsterdam");
      assert.equal(applySessionClassDiffs(empty, restored).classes[0]?.status, "cancelled");
      assert.equal(applySessionClassDiffs(createWeek([], "2026-06-22"), restored).classes.length, 0);
      assert.equal(readSessionClassDiffs("B", "Europe/Amsterdam").size, 0);
      assert.equal(readSessionClassDiffs("A", "Asia/Tokyo").size, 0);
   });
});
