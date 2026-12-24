import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import handler from "../../api/settings/osiris-token";
import { callApi, mockOsiris, resetApi, setApiEnvironment, toCookieHeader } from "../support/api";

beforeEach(() => setApiEnvironment());
afterEach(resetApi);

const call = (init?: RequestInit) => callApi(handler, "/api/settings/osiris-token", init);
const save = (token: string) => call({ method: "PUT", body: JSON.stringify({ token }) });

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
      assert.deepEqual(read.body, { hasCustomToken: true, hasBearerToken: true, contextId: saved.body["contextId"] });

      setApiEnvironment({ COOKIE_SECRET: "a-rotated-secret-that-is-at-least-32-characters" });
      const rotated = await call({ headers: { Cookie: toCookieHeader(cookie) } });
      assert.deepEqual(rotated.body, { hasCustomToken: false, hasBearerToken: false, contextId: null });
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
