import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { readAccessFromCookie } from "../../api/_lib/osirisTokenCookie";
import handler from "../../api/settings/osiris-token";
import { callApi, mockOsiris, resetApi, setApiEnvironment, toCookieHeader } from "../support/api";

/** Made by the release before schools could be chosen, for "Bearer custom-token" and the secret in the test environment. */
const LEGACY_COOKIE = "v1.5sAEYmuFjEmI5Kjt.r_xsTmSffaEK5laHTE022Q.RrdyrENHqqm0SCTGOO3TiyKi0Q";
const LEGACY_CONTEXT = "1jfKkAc7kAyVCFmzkBiz4alzpZtQPr8kOJkA_xYLtfQ";

beforeEach(() => setApiEnvironment());
afterEach(resetApi);

const call = (init?: RequestInit) => callApi(handler, "/api/settings/osiris-token", init);
const save = (token: string, school?: unknown) => call({ method: "PUT", body: JSON.stringify({ token, school }) });
const SCHOOL = { school: "osiris.test", defaultSchool: "osiris.test", ownHosts: ["osiris.test"] };

void describe("/api/settings/osiris-token", () => {
   void it("saves a verified token in an encrypted cookie that later requests recognise", async () => {
      const requests = mockOsiris();
      const saved = await save("Bearer custom-token");
      assert.equal(saved.status, 200);
      assert.equal(requests[0]?.authorization, "Bearer custom-token");
      assert.equal((saved.body["verifiedBatch"] as { contextId: string }).contextId, saved.body["contextId"]);

      const cookie = saved.headers.get("set-cookie") ?? "";
      assert.match(cookie, /; HttpOnly/);
      assert.match(cookie, /; SameSite=lax/);
      assert.ok(!cookie.includes("custom-token"));

      const read = await call({ headers: { Cookie: toCookieHeader(cookie) } });
      assert.deepEqual(read.body, { hasCustomToken: true, hasBearerToken: true, contextId: saved.body["contextId"], ...SCHOOL });

      setApiEnvironment({ COOKIE_SECRET: "a-rotated-secret-that-is-at-least-32-characters" });
      const rotated = await call({ headers: { Cookie: toCookieHeader(cookie) } });
      assert.deepEqual(rotated.body, { hasCustomToken: false, hasBearerToken: false, contextId: null, ...SCHOOL });
   });

   void it("sends every character of the token to OSIRIS, also from the saved cookie", async () => {
      const requests = mockOsiris();
      const token = `Bearer ${String.fromCharCode(...Array.from({ length: 94 }, (_, index) => 0x21 + index))}`;
      const saved = await save(token);
      assert.equal(requests[0]?.authorization, token);
      assert.equal(readAccessFromCookie(toCookieHeader(saved.headers.get("set-cookie")), process.env["COOKIE_SECRET"] ?? "")?.token, token);
   });

   void it("keeps cookies from before the school choice working under the same context", async () => {
      const read = await call({ headers: { Cookie: `osiris_bearer=${LEGACY_COOKIE}` } });
      assert.deepEqual(read.body, { hasCustomToken: true, hasBearerToken: true, contextId: LEGACY_CONTEXT, ...SCHOOL });
      mockOsiris();
      assert.equal((await save("Bearer custom-token")).body["contextId"], LEGACY_CONTEXT);
   });

   void it("checks and saves a token at the chosen school only", async () => {
      const requests = mockOsiris();
      const saved = await save("Bearer custom-token", "ma.osiris-student.nl");
      assert.equal(requests[0]?.url.origin, "https://ma.osiris-student.nl");
      assert.equal(saved.body["school"], "ma.osiris-student.nl");
      assert.notEqual(saved.body["contextId"], LEGACY_CONTEXT);
      const read = await call({ headers: { Cookie: toCookieHeader(saved.headers.get("set-cookie")) } });
      assert.equal(read.body["school"], "ma.osiris-student.nl");
      assert.equal(read.body["contextId"], saved.body["contextId"]);

      for (const school of ["attacker.example", "https://ma.osiris-student.nl@attacker.example", "", null, 1, ["ma"]]) {
         const refused = await save("Bearer custom-token", school);
         assert.equal(refused.status, 400);
         assert.equal(refused.body["code"], "SCHOOL_NOT_ALLOWED");
      }
      assert.equal(requests.length, 1);
   });

   void it("does not replace the token when OSIRIS rejects the new one", async () => {
      mockOsiris(() => Response.json({ error: "Unauthorized" }, { status: 401 }));
      const response = await save("Bearer rejected-token");
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("set-cookie"), null);
   });

   void it("reports the shared server token without copying it into the browser, also after a reset", async () => {
      setApiEnvironment({ BEARER_TOKEN: "Bearer default-token" });
      const read = await call();
      assert.equal(read.body["hasCustomToken"], false);
      assert.equal(read.body["hasBearerToken"], true);
      assert.equal(read.headers.get("set-cookie"), null);

      const reset = await call({ method: "DELETE" });
      assert.deepEqual(reset.body, read.body);
      assert.match(reset.headers.get("set-cookie") ?? "", /^osiris_bearer=; Max-Age=0/);
   });

   void it("fails closed when cookies cannot be encrypted", async () => {
      setApiEnvironment({ COOKIE_SECRET: "", BEARER_TOKEN: "Bearer default-token" });
      const response = await call();
      assert.equal(response.status, 500);
      assert.equal(response.body["code"], "CONFIGURATION_ERROR");
      assert.equal(response.body["hasBearerToken"], undefined);
   });

   void it("rejects malformed, oversized and cross-origin changes before they reach OSIRIS", async () => {
      const requests = mockOsiris();
      assert.equal((await save("not-a-bearer-token")).status, 400);
      for (const body of ["{", "null", "[]", ""]) assert.equal((await call({ method: "PUT", body })).status, 400, body);
      assert.equal((await save(`Bearer ${"x".repeat(200_000)}`)).status, 413);
      assert.equal((await call({ method: "DELETE", headers: { Origin: "https://attacker.example" } })).status, 403);
      assert.equal(requests.length, 0);
   });

   void it("tells a rate limited client when to come back", async () => {
      mockOsiris();
      for (let attempt = 0; attempt < 20; attempt += 1) assert.equal((await call({ method: "DELETE" })).status, 200);
      const limited = await call({ method: "DELETE" });
      assert.equal(limited.status, 429);
      assert.equal(limited.body["retryable"], true);
      assert.ok(Number(limited.headers.get("retry-after")) > 0);
   });
});
