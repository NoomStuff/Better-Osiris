import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classAt, createWeek, TODAY } from "../../tests/support/roster";
import { getLiveTab } from "./liveTab";
import { collectNextUpEntries } from "./nextUp";

const entries = collectNextUpEntries([createWeek([classAt("a", TODAY, "09:00-11:00"), classAt("b", TODAY, "13:00-14:00")])]);
const at = (time: string) => getLiveTab(entries, new Date(`${TODAY}T${time}:00+02:00`));

void describe("live tab", () => {
   void it("counts the running class down", () => assert.deepEqual(at("10:30"), { title: "30 min left · B12", badge: "30", remaining: 0.25 }));
   void it("shortens three digits to hours", () => assert.equal(at("09:15")?.badge, "1h"));
   void it("announces a class an hour ahead and stays quiet before that", () => {
      assert.equal(at("11:30"), null);
      assert.equal(at("12:45")?.title, "In 15 min · B12");
   });
});
