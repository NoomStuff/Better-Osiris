import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { WeekRepository } from "./weekRepository";
import { dayLabel, getLocalWeekStartIso, parseLocalDateTime, timeLabel, toDayKey } from "./date";
import { setRosterTimeZone } from "./rosterTimeZone";
import { isoWeekNumber, shiftCalendarDate } from "../../shared/calendar";
import type { WeekBatch } from "../types/weeks";

const originalFetch = globalThis.fetch;
const pending = new Map<number, (response: Response) => void>();
let repository: WeekRepository;
let anchor = "";
function batch(offset: number, shift: number, limit = 5): WeekBatch {
   return {
      offset,
      limit,
      contextId: "test",
      timeZone: "Europe/Amsterdam",
      fetchedAt: Date.now(),
      weeks: Array.from({ length: limit }, (_, index) => {
         const start = shiftCalendarDate(anchor, (offset + shift + index) * 7);
         return { week: { offset: offset + index, start, end: shiftCalendarDate(start, 6), number: isoWeekNumber(start) }, classes: [] };
      }),
   };
}
async function until(predicate: () => boolean) {
   for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 1));
   }
   assert.ok(predicate(), "Expected repository state was not published");
}
function respond(offset: number, response: Response) {
   const resolve = pending.get(offset);
   assert.ok(resolve, `No request for offset ${offset}`);
   pending.delete(offset);
   resolve(response);
}
void describe("concurrent week requests", () => {
   /** Faithful Notification double: closing fires onclose, which is how deliverNotification stops tracking an instance. */
   const deliveries: string[] = [];
   const shown: TestNotification[] = [];
   class TestNotification {
      static permission = "granted";
      readonly tag: string;
      onclose?: () => void;
      constructor(_title: string, options: NotificationOptions) {
         this.tag = options.tag ?? "";
         deliveries.push(options.body ?? "");
         shown.push(this);
      }
      close() {
         this.onclose?.();
      }
   }
   beforeEach(() => {
      const items = new Map<string, string>();
      const storage = {
         getItem: (key: string) => items.get(key) ?? null,
         setItem: (key: string, value: string) => {
            items.set(key, value);
         },
         removeItem: (key: string) => {
            items.delete(key);
         },
      };
      (globalThis as { window?: unknown }).window = { localStorage: storage, sessionStorage: storage, setTimeout, clearTimeout };
      setRosterTimeZone("Europe/Amsterdam");
      anchor = getLocalWeekStartIso(new Date());
      globalThis.fetch = (input: RequestInfo | URL) => {
         const url = new URL(input instanceof Request ? input.url : input, "http://localhost");
         const offset = Number(url.searchParams.get("offset"));
         return new Promise<Response>((resolve) => {
            pending.set(offset, resolve);
         });
      };
      repository = new WeekRepository();
   });
   afterEach(() => {
      // Draining fires onclose, removing the deliveries from notificationDelivery's module-wide set before other test files run.
      for (const notification of shown.splice(0)) notification.close();
      deliveries.length = 0;
      repository.invalidate();
      pending.clear();
      globalThis.fetch = originalFetch;
      delete (globalThis as { window?: unknown }).window;
   });
   const configure = (offset: number) =>
      repository.configure({ enabled: true, clearCache: false, contextId: "test", resetKey: 0, timeZone: "Europe/Amsterdam" }, offset);

   void it("keeps content subscriptions stable during refresh and unchanged responses", async () => {
      configure(0);
      respond(0, Response.json(batch(0, 0)));
      respond(5, Response.json(batch(5, 0)));
      await until(() => repository.getSnapshot().knownWeeks.length === 10);
      const content = repository.getSnapshot().knownWeeks;
      repository.refresh();
      assert.equal(repository.getSnapshot().knownWeeks, content);
      respond(0, Response.json(batch(0, 0)));
      await until(() => !repository.getSnapshot().entries[0]?.isFetching);
      assert.equal(repository.getSnapshot().knownWeeks, content);
      repository.invalidate();
      assert.equal(repository.getSnapshot().knownWeeks.length, 0);
   });

   void it("retries cached failures sooner, respects Retry-After and clears failures on recovery", async () => {
      configure(0);
      respond(0, Response.json(batch(0, 0)));
      respond(5, Response.json(batch(5, 0)));
      await until(() => repository.getSnapshot().knownWeeks.length === 10);
      repository.refresh();
      respond(0, Response.json({ error: "Unavailable", retryable: true }, { status: 503 }));
      await until(() => Boolean(repository.getSnapshot().entries[0]?.error));
      const failed = repository.getSnapshot().entries[0];
      assert.ok(failed?.data);
      assert.ok(failed.retryDelayMs >= 15_000 && failed.retryDelayMs < 16_000);
      repository.refresh();
      assert.equal(repository.getSnapshot().entries[0]?.error, failed.error, "Retries must keep an existing warning until they succeed");
      respond(0, Response.json({ error: "Unavailable", retryable: true }, { status: 503, headers: { "Retry-After": "120" } }));
      await until(() => Boolean(repository.getSnapshot().entries[0]?.retryAt));
      assert.ok((repository.getSnapshot().entries[0]?.retryDelayMs ?? 0) >= 120_000);
      repository.refresh();
      respond(0, Response.json(batch(0, 0)));
      await until(() => !repository.getSnapshot().entries[0]?.isFetching);
      assert.equal(repository.getSnapshot().entries[0]?.error, null);
      assert.equal(repository.getSnapshot().entries[0]?.retryAt, 0);
   });

   void it("adopts a verified token batch without requesting it again", () => {
      const verifiedBatch = batch(0, 0);
      const options = { enabled: true, clearCache: false, contextId: "test", resetKey: 1, timeZone: "Europe/Amsterdam", verifiedBatch };
      repository.configure(options, 0);
      assert.equal(repository.getSnapshot().entries[0]?.data?.week.start, anchor);
      assert.equal(repository.getSnapshot().lastSuccessfulResetKey, 1);
      assert.equal(pending.has(0), false);
      assert.equal(pending.has(5), true);
      repository.configure(options, 2);
      assert.equal(pending.has(0), false);
      repository.invalidate();
      repository.configure({ ...options, contextId: "other-account" }, 0);
      assert.equal(repository.getSnapshot().entries[0]?.data, null);
      assert.equal(pending.has(0), true);
   });

   void it("does not refetch fresh source weeks because an earlier calendar week was omitted", async () => {
      configure(0);
      respond(0, Response.json(batch(0, 1)));
      respond(5, Response.json(batch(5, 1)));
      await until(() => Boolean(repository.getSnapshot().entries[6]?.data));
      configure(1);
      assert.equal(pending.has(0), false);
      configure(2);
      assert.equal(pending.has(0), false);
   });

   void it("marks calendar weeks a truncated batch does not cover as omitted", async () => {
      configure(3);
      const truncated = batch(0, 0);
      truncated.weeks = truncated.weeks.slice(0, 2);
      respond(0, Response.json(truncated));
      respond(5, Response.json(batch(5, 0)));
      await until(() => Boolean(repository.getSnapshot().entries[1]?.data));
      assert.ok(repository.getSnapshot().entries[0]?.data);
      assert.equal(repository.getSnapshot().entries[3]?.isOmitted, true);
      assert.equal(repository.getSnapshot().entries[4]?.isOmitted, true);
      assert.equal(repository.getSnapshot().entries[3]?.data ?? null, null);
      assert.equal(repository.getSnapshot().entries[3]?.isFetching ?? false, false);
      await until(() => !repository.getSnapshot().entries[0]?.isFetching);
      await new Promise((resolve) => setTimeout(resolve, 5));
      assert.equal(pending.has(0), false, "An omitted selected week must not refetch itself");
      repository.ensureWeek(3);
      configure(1);
      assert.equal(pending.has(0), false, "Home seeking and navigation must accept a settled omission");
      repository.refresh();
      assert.equal(pending.has(0), true, "Explicit refresh must still allow the horizon to grow");
   });

   void it("does not stamp an overlapping failure on a week refreshed by another request", async () => {
      configure(0);
      respond(0, Response.json(batch(0, 1)));
      respond(5, Response.json(batch(5, 1)));
      await until(() => Boolean(repository.getSnapshot().entries[6]?.data));
      repository.refresh();
      configure(5);
      repository.refresh();
      respond(4, Response.json(batch(4, 1)));
      await until(() => Boolean(repository.getSnapshot().entries[5]?.data) && !repository.getSnapshot().entries[5]?.isFetching);
      respond(0, Response.json({ error: "Failed old request" }, { status: 400 }));
      await until(() => Boolean(repository.getSnapshot().entries[1]?.error));
      assert.equal(repository.getSnapshot().entries[5]?.error, null);
      assert.ok(repository.getSnapshot().entries[5]?.data);
   });
   void it("keeps failure entries in range when the source mapping changes in flight", async () => {
      configure(50);
      repository.ensureWeek(0);
      respond(0, Response.json(batch(0, 1)));
      await until(() => repository.getSnapshot().sourceShift === 1);
      respond(50, Response.json({ error: "Failed last request" }, { status: 400 }));
      await until(() => Boolean(repository.getSnapshot().entries[50]?.error));
      assert.equal(repository.getSnapshot().entries[51], undefined);
   });

   /** One class per week, starting next week so none of them has ended yet. */
   const roomBatch = (room: string) => {
      const result = batch(0, 1);
      for (const week of result.weeks) {
         week.classes = [
            {
               id: week.week.start,
               title: `Week ${week.week.offset}`,
               subject: "",
               start: `${week.week.start}T09:00:00`,
               end: `${week.week.start}T10:00:00`,
               teacher: "",
               room,
               location: "",
               description: "",
               status: "scheduled",
            },
         ];
      }
      return result;
   };

   void it("stays silent about changes that happened before the page opened", async () => {
      Object.defineProperty(window, "Notification", { value: TestNotification });
      window.localStorage.setItem("roster-class-notifications", "true");
      configure(0);
      respond(0, Response.json(roomBatch("A")));
      await until(() => Boolean(repository.getSnapshot().entries[1]?.data));
      repository.invalidate();
      // invalidate() keeps browser storage, so this instance opens on the cached rooms like a reload.
      repository = new WeekRepository();
      configure(0);
      respond(0, Response.json(roomBatch("B")));
      await until(() => repository.getSnapshot().entries[1]?.data?.classes[0]?.status === "changed");
      repository.refresh();
      respond(0, Response.json(roomBatch("C")));
      await until(() => deliveries.length > 0);
      assert.deepEqual(deliveries, ["Week 0 changed: B → C"]);
   });

   void it("scopes change alerts to the home week when the source opens on next week", async () => {
      Object.defineProperty(window, "Notification", { value: TestNotification });
      window.localStorage.setItem("roster-class-notifications", "true");
      configure(0);
      respond(0, Response.json(roomBatch("A")));
      respond(5, Response.json(batch(5, 1)));
      await until(() => Boolean(repository.getSnapshot().entries[1]?.data));
      configure(1);
      repository.refresh();
      respond(0, Response.json(roomBatch("B")));
      await until(() => deliveries.length > 0);
      assert.deepEqual(deliveries, ["Week 0 changed: A → B"]);
   });

   void it("waits for concurrent batches before notifying a removal and still notifies confirmed removals", async () => {
      Object.defineProperty(window, "Notification", { value: TestNotification });
      window.localStorage.setItem("roster-class-notifications", "true");
      const current = batch(0, 0);
      const currentWeek = current.weeks[0];
      assert.ok(currentWeek);
      const day = toDayKey(new Date());
      const moving = {
         id: "moving",
         title: "Moving class",
         subject: "",
         teacher: "",
         room: "",
         location: "",
         description: "",
         start: `${day}T00:00:00`,
         end: `${day}T23:59:59`,
         status: "scheduled" as const,
      };
      const staying = { ...moving, id: "staying", title: "Staying class" };
      currentWeek.classes = [moving, staying];
      configure(0);
      respond(0, Response.json(current));
      respond(5, Response.json(batch(5, 0)));
      await until(() => Boolean(repository.getSnapshot().entries[5]?.data));
      configure(5);
      respond(10, Response.json(batch(10, 0)));
      await until(() => Boolean(repository.getSnapshot().entries[10]?.data));
      configure(0);
      repository.refresh();
      configure(5);
      repository.refresh();
      const changed = batch(0, 0);
      assert.ok(changed.weeks[0]);
      changed.weeks[0].classes = [staying];
      respond(0, Response.json(changed));
      await until(() => repository.getSnapshot().entries[0]?.data?.classes.some((item) => item.status === "cancelled") === true);
      assert.deepEqual(deliveries, []);
      const destination = batch(5, 0);
      const movedWeek = destination.weeks[1];
      assert.ok(movedWeek);
      const movedDay = shiftCalendarDate(movedWeek.week.start, 1);
      movedWeek.classes = [{ ...moving, start: `${movedDay}T09:00:00`, end: `${movedDay}T10:00:00` }];
      respond(5, Response.json(destination));
      await until(() => repository.getSnapshot().entries[6]?.data?.classes.some((item) => item.id === "moving") === true);
      assert.deepEqual(deliveries, []);
      configure(0);
      repository.refresh();
      respond(0, Response.json(batch(0, 0)));
      await until(() => deliveries.length > 0);
      const start = parseLocalDateTime(staying.start);
      assert.deepEqual(deliveries, [`Staying class was cancelled: ${dayLabel.format(start)} ${timeLabel.format(start)}`]);
   });
});
