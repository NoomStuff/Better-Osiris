import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePageState, type PageState } from "./pageState";

const state: PageState = {
   week: { offset: 2, anchor: "2026-06-15" },
   openDays: [["2026-06-30", false]],
   gridDay: { index: 1, today: "2026-06-16" },
   gridZoom: "half",
};

void describe("page state kept across an update", () => {
   void it("comes back as it was saved", () => {
      assert.deepEqual(parsePageState(JSON.stringify(state)), state);
   });

   void it("is ignored when missing or unreadable", () => {
      for (const saved of [null, "", "{", "null", "[]", "{}"]) assert.equal(parsePageState(saved), null);
   });

   void it("drops only the parts another build saved differently", () => {
      const saved = { week: { offset: "2", anchor: "soon" }, openDays: [["2026-06-30", false], "2026-07-01"], gridDay: 1, gridZoom: "minute" };
      assert.deepEqual(parsePageState(JSON.stringify(saved)), { week: null, openDays: [["2026-06-30", false]], gridDay: null, gridZoom: "hour" });
   });
});
