import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { classAt, createClass, createWeek, TODAY } from "../../tests/support/roster";
import type { Week } from "../types/weeks";
import { applySessionClassDiffs, reconcileWeeks, type SessionClassDiffsByWeek } from "./classDiffs";

let raw: ReadonlyMap<string, Week>;
let changes: SessionClassDiffsByWeek;

/** Feeds one server response through reconciliation, like the repository does. Returns what it would notify about. */
function receive(...weeks: Week[]) {
   const result = reconcileWeeks(raw, weeks, changes);
   raw = result.rawWeeks;
   changes = result.changes;
   return result.notifications.map((diff) => [diff.schoolClass.id, diff.status, diff.previousClass?.room ?? null]);
}
function displayed(start = "2026-06-15") {
   const week = raw.get(start);
   assert.ok(week);
   return applySessionClassDiffs(week, changes).classes.map((item) => [item.id, item.status, item.previous?.room ?? null]);
}
const withRoom = (room: string) => createWeek([createClass({ room })]);

void describe("changes seen during a session", () => {
   beforeEach(() => {
      raw = new Map();
      changes = new Map();
   });

   void it("keeps comparing with the first version a class had, through further edits and refreshes", () => {
      receive(withRoom("A"));
      assert.deepEqual(receive(withRoom("B")), [["class", "changed", "A"]]);
      assert.deepEqual(receive(withRoom("C")), [["class", "changed", "B"]]);
      assert.deepEqual(receive(withRoom("C")), []);
      assert.deepEqual(displayed(), [["class", "changed", "A"]]);
   });

   void it("forgets a change once the class is back to its first version, but still notifies", () => {
      receive(withRoom("A"));
      receive(withRoom("B"));
      assert.deepEqual(receive(withRoom("A")), [["class", "changed", "B"]]);
      assert.deepEqual(displayed(), [["class", "scheduled", null]]);
      assert.equal(changes.size, 0);
   });

   void it("shows a class that vanished as cancelled and restores it when it returns", () => {
      const both = createWeek([createClass({ id: "gone" }), createClass({ id: "stays" })]);
      receive(both);
      assert.deepEqual(receive(createWeek([createClass({ id: "stays" })])), [["gone", "cancelled", "B12"]]);
      assert.deepEqual(displayed(), [
         ["stays", "scheduled", null],
         ["gone", "cancelled", "B12"],
      ]);
      receive(both);
      assert.deepEqual(displayed(), [
         ["gone", "scheduled", null],
         ["stays", "scheduled", null],
      ]);
   });

   void it("shows a cancellation from OSIRIS and keeps it, without a second alert, when the row disappears", () => {
      receive(createWeek([createClass()]));
      assert.deepEqual(receive(createWeek([createClass({ status: "cancelled" })])), [["class", "cancelled", "B12"]]);
      assert.deepEqual(receive(createWeek()), []);
      assert.deepEqual(displayed(), [["class", "cancelled", "B12"]]);
   });

   void it("treats a look-alike with another ID as a cancellation and an addition, never as a change", () => {
      receive(createWeek([classAt("old", TODAY, "09:00-10:30")]));
      receive(createWeek([classAt("new", TODAY, "13:00-14:30")]));
      assert.deepEqual(displayed(), [
         ["new", "added", null],
         ["old", "cancelled", "B12"],
      ]);
   });

   void it("drops an added class that disappears again", () => {
      receive(createWeek());
      assert.deepEqual(receive(createWeek([createClass()])), [["class", "added", null]]);
      assert.deepEqual(receive(createWeek()), [["class", "cancelled", "B12"]]);
      assert.deepEqual(displayed(), []);
      assert.equal(changes.size, 0);
   });

   void it("follows a class that moves to another week instead of cancelling it", () => {
      const original = createWeek([createClass()]);
      receive(original);
      assert.deepEqual(receive(createWeek([classAt("class", "2026-06-23", "10:30-12:00")], "2026-06-22")), [["class", "changed", "B12"]]);
      assert.deepEqual(displayed(), []);
      assert.deepEqual(displayed("2026-06-22"), [["class", "changed", "B12"]]);
      assert.equal(original.classes.length, 1, "Reconciliation must not mutate the week it was given");
   });

   void it("does not mark the classes of a week it sees for the first time", () => {
      receive(createWeek([createClass({ id: "old" })]));
      assert.deepEqual(receive(createWeek([classAt("new", "2026-06-23", "09:00-10:00")], "2026-06-22")), []);
      assert.deepEqual(displayed("2026-06-22"), [["new", "scheduled", null]]);
      assert.deepEqual(displayed(), [["old", "scheduled", null]]);
   });
});
