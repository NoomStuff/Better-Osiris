import assert from "node:assert/strict";
import { it } from "node:test";
import { WeekRequestError } from "../api/weeks";
import { toWeekLoadError } from "./weekLoadError";

void it("calls a token expired only when OSIRIS rejects one that loaded before", () => {
   const rejected = new WeekRequestError("Rejected", 401, "", false, "UPSTREAM_AUTH_FAILED");
   const missing = new WeekRequestError("Missing", 401, "", false, "AUTH_REQUIRED");
   assert.equal(toWeekLoadError(rejected, { hadSuccessfulLoad: true }).savedTokenExpired, true);
   assert.equal(toWeekLoadError(rejected).savedTokenExpired, false);
   assert.equal(toWeekLoadError(missing, { hadSuccessfulLoad: true }).savedTokenExpired, false);
});
