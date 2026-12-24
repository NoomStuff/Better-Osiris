import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { setSystemTime } from "bun:test";
import { createClass, TODAY, UNIT_TEST_NOW, type ClassOverrides } from "../../tests/support/roster";
import type { SessionClassDiff } from "./classDiffs";
import { formatDiffGroup, notifyClassDiffs } from "./classNotifications";
import { toClassSnapshot } from "./classSnapshot";
import { runNotificationQueue } from "./notificationDelivery";

function createDiff(status: "changed" | "cancelled", overrides: ClassOverrides = {}, previousOverrides: ClassOverrides = {}) {
   const previousClass = toClassSnapshot(createClass({ ...overrides, ...previousOverrides }));
   return { schoolClass: createClass({ ...overrides, status, previous: previousClass }), previousClass, status } satisfies SessionClassDiff;
}
const ADDITION: SessionClassDiff = { schoolClass: createClass({ status: "added" }), status: "added" };

void describe("class change messages", () => {
   void it("say when a new or cancelled class is", () => {
      assert.equal(formatDiffGroup([ADDITION]), "Web Development was added: Tuesday 10:30");
      assert.equal(formatDiffGroup([createDiff("cancelled")]), "Web Development was cancelled: Tuesday 10:30");
   });
   void it("name one change, with the room before everything else", () => {
      const moved = { start: `${TODAY}T11:00:00`, end: `${TODAY}T12:30:00` };
      assert.equal(formatDiffGroup([createDiff("changed", { ...moved, room: "C04" }, createClass())]), "Web Development changed: B12 → C04");
      assert.equal(formatDiffGroup([createDiff("changed", moved, createClass())]), "Web Development changed: Tuesday 10:30–12:00 → Tuesday 11:00–12:30");
   });
   void it("count several changes instead of listing them", () =>
      assert.equal(formatDiffGroup([createDiff("cancelled"), createDiff("cancelled", { id: "second" })]), "2 classes were cancelled"));
});

void describe("class change delivery", () => {
   let messages: string[];
   beforeEach(() => {
      messages = [];
      class TestNotification {
         static permission = "granted";
         readonly tag: string;
         constructor(_title: string, options: NotificationOptions) {
            this.tag = options.tag ?? "";
            messages.push(options.body ?? "");
         }
      }
      Object.defineProperty(window, "Notification", { value: TestNotification });
      window.localStorage.setItem("roster-class-notifications", "true");
   });
   void it("suppresses additions, changes and cancellations once the class has ended", async () => {
      const end = `${TODAY}T09:45:00`;
      await notifyClassDiffs(
         [
            { schoolClass: createClass({ id: "added", status: "added", end }), status: "added" },
            createDiff("changed", { id: "changed", room: "C04", end }),
            createDiff("cancelled", { id: "cancelled", end: "2026-06-15T12:00:00" }),
         ],
         crypto.randomUUID()
      );
      assert.deepEqual(messages, []);
   });
   void it("excludes finished classes from grouped alerts and still alerts for ongoing classes", async () => {
      await notifyClassDiffs(
         [createDiff("cancelled", { id: "past", end: "2026-06-16T09:00:00" }), createDiff("cancelled", { id: "ongoing", start: "2026-06-16T09:00:00" })],
         crypto.randomUUID()
      );
      assert.deepEqual(messages, ["Web Development was cancelled: Tuesday 09:00"]);
   });
   void it("discards a change when the class ends while waiting in the delivery queue", async () => {
      let release: (() => void) | undefined;
      const gate = new Promise<void>((resolve) => {
         release = resolve;
      });
      const blocking = runNotificationQueue(() => gate);
      const notification = notifyClassDiffs([createDiff("cancelled")], crypto.randomUUID());
      setSystemTime(new Date("2026-06-16T12:00:00+02:00"));
      release?.();
      await Promise.all([blocking, notification]);
      assert.deepEqual(messages, []);
   });
   void it("delivers A to B to A to B, but suppresses duplicate observations", async () => {
      const context = crypto.randomUUID();
      const forward = createDiff("changed", { room: "B" }, { room: "A" });
      const back = createDiff("changed", { room: "A" }, { room: "B" });
      await notifyClassDiffs([forward], context);
      await notifyClassDiffs([forward], context);
      await notifyClassDiffs([back], context);
      await notifyClassDiffs([forward], context);
      assert.deepEqual(messages, ["Web Development changed: A → B", "Web Development changed: B → A", "Web Development changed: A → B"]);
   });
   void it("ignores delivery history from before the page opened", async () => {
      const context = crypto.randomUUID();
      await notifyClassDiffs([createDiff("changed", { room: "B" }, { room: "A" })], context);
      setSystemTime(new Date(UNIT_TEST_NOW.getTime() + performance.now() + 60_000));
      await notifyClassDiffs([createDiff("changed", { room: "B" }, { room: "C" })], context);
      assert.deepEqual(messages, ["Web Development changed: A → B", "Web Development changed: C → B"]);
   });
   void it("suppresses a round trip before delivery and combines pending edits", async () => {
      const context = crypto.randomUUID();
      await Promise.all([
         notifyClassDiffs([createDiff("changed", { room: "B" }, { room: "A" })], context),
         notifyClassDiffs([createDiff("changed", { room: "A" }, { room: "B" })], context),
      ]);
      assert.deepEqual(messages, []);
      await Promise.all([
         notifyClassDiffs([createDiff("changed", { room: "B" }, { room: "A" })], context),
         notifyClassDiffs([createDiff("changed", { room: "C" }, { room: "B" })], context),
      ]);
      assert.deepEqual(messages, ["Web Development changed: A → C"]);
   });
   void it("only cancels a pending addition after the addition has been delivered", async () => {
      const context = crypto.randomUUID();
      const cancellation = createDiff("cancelled");
      await Promise.all([notifyClassDiffs([ADDITION], context), notifyClassDiffs([cancellation], context)]);
      assert.deepEqual(messages, []);
      await notifyClassDiffs([ADDITION], context);
      await notifyClassDiffs([cancellation], context);
      assert.deepEqual(messages, ["Web Development was added: Tuesday 10:30", "Web Development was cancelled: Tuesday 10:30"]);
   });
   void it("does not show an alert if the class ends while the notification worker activates", async () => {
      const savedWorker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
      let release: (() => void) | undefined;
      let activating: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
         activating = resolve;
      });
      const ready = new Promise<unknown>((resolve) => {
         release = () => resolve({ showNotification: () => messages.push("Worker alert") });
      });
      Object.defineProperty(navigator, "serviceWorker", {
         configurable: true,
         value: {
            register: () => {
               activating?.();
               return Promise.resolve({});
            },
            ready,
         },
      });
      try {
         const delivery = notifyClassDiffs([createDiff("cancelled")], crypto.randomUUID());
         await started;
         setSystemTime(new Date("2026-06-16T12:00:00+02:00"));
         release?.();
         await delivery;
         assert.deepEqual(messages, []);
      } finally {
         release?.();
         if (savedWorker) Object.defineProperty(navigator, "serviceWorker", savedWorker);
         else Reflect.deleteProperty(navigator, "serviceWorker");
      }
   });
});
