import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getCookieSecret, getDefaultOsirisToken, getOsirisRosterUrl, getRosterTimeZone, normalizeBearerToken } from "./osirisConfig.js";

const VARIABLES = ["OSIRIS_ROSTER_URL", "ROSTER_TIME_ZONE", "COOKIE_SECRET", "BEARER_TOKEN", "ALLOW_SHARED_BEARER_TOKEN", "NODE_ENV"];
const original = new Map(VARIABLES.map((name) => [name, process.env[name]]));

afterEach(() => {
   original.forEach((value, name) => {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
   });
});

void describe("OSIRIS configuration", () => {
   void it("requires an HTTPS roster endpoint, since requests carry the bearer token", () => {
      for (const [value, message] of [
         ["", /is required/],
         ["roster", /valid absolute URL/],
         ["http://example.test/roster", /must use HTTPS/],
      ] as const) {
         process.env["OSIRIS_ROSTER_URL"] = value;
         assert.throws(() => getOsirisRosterUrl(), message);
      }
   });

   void it("rejects whitespace inside bearer credentials", () => {
      assert.throws(() => normalizeBearerToken("Bearer first second"), /without whitespace/);
      assert.throws(() => normalizeBearerToken("Bearer\nsecond"), /without whitespace/);
   });

   void it("requires a strong cookie secret", () => {
      for (const weak of ["short", "replace-with-at-least-32-cryptographically-random-characters"]) {
         process.env["COOKIE_SECRET"] = weak;
         assert.throws(() => getCookieSecret(), /unique random value of at least 32 characters/);
      }
   });

   void it("canonicalizes the roster time zone and rejects unknown ones", () => {
      process.env["ROSTER_TIME_ZONE"] = "asia/tokyo";
      assert.equal(getRosterTimeZone(), "Asia/Tokyo");
      process.env["ROSTER_TIME_ZONE"] = "Mars/Olympus_Mons";
      assert.throws(() => getRosterTimeZone(), /valid IANA time zone/);
   });

   void it("requires an explicit production acknowledgement for a shared token", () => {
      process.env["NODE_ENV"] = "production";
      process.env["BEARER_TOKEN"] = "Bearer shared-token";
      Reflect.deleteProperty(process.env, "ALLOW_SHARED_BEARER_TOKEN");
      assert.throws(() => getDefaultOsirisToken(), /ALLOW_SHARED_BEARER_TOKEN=true/);
      process.env["ALLOW_SHARED_BEARER_TOKEN"] = "true";
      assert.equal(getDefaultOsirisToken(), "Bearer shared-token");
   });
});
