import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { buildAccessCookie } from "../../api/_lib/osirisTokenCookie";
import { getCookieSecret } from "../../api/_lib/osirisConfig";
import handler from "../../api/roster/weeks";
import { parseWeekBatch } from "../../shared/rosterValidation";
import { callApi, mockOsiris, resetApi, setApiEnvironment, toCookieHeader } from "../support/api";

beforeEach(() => setApiEnvironment());
afterEach(resetApi);

const getWeeks = (query: string, token?: string, school = "osiris.test") =>
   callApi(
      handler,
      `/api/roster/weeks?${query}`,
      token ? { headers: { Cookie: toCookieHeader(buildAccessCookie({ token, school }, getCookieSecret())) } } : {}
   );

void describe("GET /api/roster/weeks", () => {
   void it("loads the requested weeks with the saved token and keeps them out of shared caches", async () => {
      setApiEnvironment({ BEARER_TOKEN: "Bearer server-token" });
      const requests = mockOsiris();
      const response = await getWeeks("offset=2&limit=5", "Bearer cookie-token");

      assert.equal(response.status, 200);
      const batch = parseWeekBatch(response.body);
      assert.deepEqual(
         batch.weeks.map((week) => week.week.offset),
         [2, 3, 4, 5, 6]
      );
      assert.equal(batch.weeks[0]?.classes[0]?.title, "SOURCE_TITLE");
      assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
      assert.equal(response.headers.get("vary"), "Cookie");
      assert.deepEqual(
         requests.map(({ url, authorization }) => [url.search, authorization]),
         [["?limit=5&offset=2", "Bearer cookie-token"]]
      );
   });

   void it("keeps the weeks of two schools apart, even for the same token", async () => {
      const requests = mockOsiris();
      const first = await getWeeks("offset=0&limit=1", "Bearer same-token");
      const second = await getWeeks("offset=0&limit=1", "Bearer same-token", "ma.osiris-student.nl");
      assert.notEqual(first.body["contextId"], second.body["contextId"]);
      assert.deepEqual(
         requests.map(({ url }) => url.host),
         ["osiris.test", "ma.osiris-student.nl"]
      );
   });

   void it("drops a saved school the server no longer accepts instead of sending its token elsewhere", async () => {
      const requests = mockOsiris();
      assert.equal((await getWeeks("offset=0&limit=1", "Bearer saved-token", "former.example.nl")).status, 401);
      assert.equal(requests.length, 0);
   });

   void it("falls back to the shared server token without a cookie", async () => {
      setApiEnvironment({ BEARER_TOKEN: "Bearer server-token" });
      const requests = mockOsiris();
      assert.equal((await getWeeks("offset=4&limit=1")).status, 200);
      assert.equal(requests[0]?.authorization, "Bearer server-token");
   });

   void it("asks for a token, or for a valid range, without calling OSIRIS", async () => {
      const requests = mockOsiris();
      const anonymous = await getWeeks("offset=1&limit=3");
      assert.equal(anonymous.status, 401);
      assert.equal(anonymous.body["code"], "AUTH_REQUIRED");
      for (const query of ["offset=-1&limit=1", "offset=51&limit=1", "offset=0&limit=6", "offset=1.5&limit=1"]) {
         assert.equal((await getWeeks(query, "Bearer token")).status, 400, query);
      }
      assert.equal(requests.length, 0);
   });

   void it("never deletes the saved token, whatever OSIRIS answers", async () => {
      for (const [respond, status, code] of [
         [() => Response.json({ error: "Unauthorized" }, { status: 401 }), 401, "UPSTREAM_AUTH_FAILED"],
         [() => new Response("<h1>Onderhoud</h1>", { status: 401 }), 502, "UPSTREAM_REFUSED"],
      ] as const) {
         mockOsiris(respond);
         const response = await getWeeks("offset=0&limit=1", "Bearer saved-token");
         assert.equal(response.status, status);
         assert.equal(response.body["code"], code);
         assert.equal(response.headers.get("set-cookie"), null);
      }
   });

   void it("answers other methods with the allowed one", async () => {
      const response = await callApi(handler, "/api/roster/weeks", { method: "POST" });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get("allow"), "GET");
   });
});
