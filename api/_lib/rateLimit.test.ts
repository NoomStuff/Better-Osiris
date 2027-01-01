import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { IncomingMessage } from "node:http";
import { ApiError } from "./errors.js";
import { clearRateLimitEntries, enforceRateLimit, enforceTokenRateLimit } from "./rateLimit.js";

const originalTrustProxy = process.env["TRUST_PROXY"];
const originalVercel = process.env["VERCEL"];
const originalVercelEnvironment = process.env["VERCEL_ENV"];

beforeEach(() => {
   clearRateLimitEntries();
   delete process.env["TRUST_PROXY"];
   delete process.env["VERCEL"];
   delete process.env["VERCEL_ENV"];
});

afterEach(() => {
   clearRateLimitEntries();
   restoreEnvironmentValue("TRUST_PROXY", originalTrustProxy);
   restoreEnvironmentValue("VERCEL", originalVercel);
   restoreEnvironmentValue("VERCEL_ENV", originalVercelEnvironment);
});

void describe("rate limiting client identity", () => {
   void it("gives distinct sessions behind one school address independent allowances and explicit retry timing", () => {
      const request = createRequest("203.0.113.1", "");
      for (let student = 0; student < 40; student += 1) {
         for (let fetch = 0; fetch < 120; fetch += 1) enforceRateLimit(request, "session", 120, 60_000, `student-${student}`);
      }
      assert.throws(
         () => enforceRateLimit(request, "session", 120, 60_000, "student-0"),
         (error: unknown) => error instanceof ApiError && error.status === 429 && error.retryAfterMs > 0 && error.retryAfterMs <= 60_000
      );
   });

   void it("ignores spoofed forwarded addresses in standalone deployments", () => {
      enforceRateLimit(createRequest("127.0.0.1", "198.51.100.1"), "test", 1, 60_000);

      assert.throws(
         () => enforceRateLimit(createRequest("127.0.0.1", "198.51.100.2"), "test", 1, 60_000),
         (error: unknown) => error instanceof ApiError && error.status === 429
      );
   });

   void it("uses the proxy end of the forwarded chain when proxy trust is explicit", () => {
      process.env["TRUST_PROXY"] = "true";
      enforceRateLimit(createRequest("127.0.0.1", "spoofed-one, 198.51.100.7"), "test", 1, 60_000);

      assert.throws(
         () => enforceRateLimit(createRequest("127.0.0.1", "spoofed-two, 198.51.100.7"), "test", 1, 60_000),
         (error: unknown) => error instanceof ApiError && error.status === 429
      );
   });

   void it("keeps the forwarded address when the socket is gone, and never believes it without a trusted proxy", () => {
      const limit = (forwardedFor: string) => enforceRateLimit(createRequest(null, forwardedFor), "test", 1, 60_000);
      const isLimited = (error: unknown) => error instanceof ApiError && error.status === 429;
      limit("198.51.100.1");
      assert.throws(() => limit("198.51.100.2"), isLimited);

      process.env["VERCEL"] = "1";
      limit("spoofed-one, 198.51.100.7");
      limit("198.51.100.8");
      assert.throws(() => limit("spoofed-two, 198.51.100.7"), isLimited);
   });
});

void describe("token mutation limits", () => {
   void it("caps anonymous callers tightly because every mutation validates a token upstream", () => {
      const anonymous = { token: null, school: "osiris.test", fromCookie: false };
      for (let attempt = 0; attempt < 20; attempt += 1) enforceTokenRateLimit(createRequest("198.51.100.9", ""), anonymous);

      assert.throws(
         () => enforceTokenRateLimit(createRequest("198.51.100.9", ""), anonymous),
         (error: unknown) => error instanceof ApiError && error.status === 429 && error.retryAfterMs > 0
      );
      assert.doesNotThrow(() => enforceTokenRateLimit(createRequest("198.51.100.10", ""), anonymous));
   });
});

function createRequest(remoteAddress: string | null, forwardedFor: string): IncomingMessage {
   return {
      headers: { "x-forwarded-for": forwardedFor },
      socket: remoteAddress === null ? null : { remoteAddress },
   } as unknown as IncomingMessage;
}

function restoreEnvironmentValue(key: string, value: string | undefined) {
   if (value === undefined) {
      Reflect.deleteProperty(process.env, key);
   } else {
      process.env[key] = value;
   }
}
