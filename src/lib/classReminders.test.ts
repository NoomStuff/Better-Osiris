import assert from "node:assert/strict";
import { it } from "node:test";
import { classAt, TODAY } from "../../tests/support/roster";
import { getClassReminderBody, getClassReminderExpiry, getNextReminderCheckDelay, isClassReminderDue } from "./classReminders";

const at = (time: string) => Date.parse(`${TODAY}T${time}:00+02:00`);

void it("reminds only within the lead window", () => {
   const item = classAt("maths", TODAY, "10:30-11:30");
   assert.equal(isClassReminderDue(item, 5, at("10:25") - 1), false);
   assert.equal(isClassReminderDue(item, 5, at("10:25")), true);
   assert.equal(isClassReminderDue(item, 5, at("10:30") - 1), true);
   assert.equal(isClassReminderDue(item, 5, at("10:30")), false);
   assert.equal(isClassReminderDue({ ...item, status: "cancelled" }, 5, at("10:27")), false);
});

void it("rounds the remaining minutes up and leaves out an unknown room", () => {
   const item = { title: "Math", room: "B12", start: `${TODAY}T10:30:00` };
   assert.equal(getClassReminderBody(item, at("10:25")), "Math is starting in 5 minutes in room B12");
   assert.equal(getClassReminderBody(item, at("10:30") - 45_000), "Math is starting in 1 minute in room B12");
   assert.equal(getClassReminderBody({ ...item, room: " " }, at("10:28")), "Math is starting in 2 minutes");
});

void it("expires at the next later reminder or the class end, ignoring cancelled and simultaneous classes", () => {
   const item = classAt("a", TODAY, "10:00-11:00");
   const next = classAt("b", TODAY, "11:00-12:00");
   assert.equal(getClassReminderExpiry(item, [item, next], 5), at("10:55"));
   assert.equal(getClassReminderExpiry(item, [item, { ...next, status: "cancelled" }], 5), at("11:00"));
   assert.equal(getClassReminderExpiry(item, [item, { ...next, start: item.start }], 5), at("11:00"));
   assert.equal(getClassReminderExpiry(item, [item, classAt("c", TODAY, "12:00-13:00")], 5), at("11:00"));
});

void it("sleeps until the nearest reminder or class end, and stops when every class is over", () => {
   const now = at("09:00");
   const delay = (...classes: Parameters<typeof getNextReminderCheckDelay>[0]) => getNextReminderCheckDelay(classes, 5 * 60_000, now);
   const morning = classAt("a", TODAY, "09:30-10:30");
   const afternoon = classAt("b", TODAY, "13:00-14:00");
   assert.equal(delay(morning, afternoon), at("09:25") - now);
   assert.equal(delay({ ...morning, status: "cancelled" }, afternoon), at("12:55") - now);
   // A class in progress wakes the check at its end, so its reminder gets removed.
   assert.equal(delay(classAt("c", TODAY, "08:30-09:15")), at("09:15") - now);
   assert.equal(delay(classAt("d", TODAY, "08:00-08:50")), null);
});
