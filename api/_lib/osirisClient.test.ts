import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { ApiError, type ApiErrorCode } from "./errors.js";
import { clearOsirisRosterCache, fetchOsirisRosterWeeks } from "./osirisClient.js";

const originalFetch = globalThis.fetch;
const originalRosterUrl = process.env["OSIRIS_ROSTER_URL"];

afterEach(() => {
   globalThis.fetch = originalFetch;
   clearOsirisRosterCache();
   if (originalRosterUrl === undefined) {
      delete process.env["OSIRIS_ROSTER_URL"];
   } else {
      process.env["OSIRIS_ROSTER_URL"] = originalRosterUrl;
   }
});

void describe("OSIRIS client", () => {
   void it("preserves upstream retry timing for rate limits and outages", async () => {
      process.env["OSIRIS_ROSTER_URL"] = "https://example.test/roster";
      for (const [status, header] of [
         [429, "120"],
         [503, new Date(Date.now() + 120_000).toUTCString()],
      ] as const) {
         globalThis.fetch = () => Promise.resolve(new Response(null, { status, headers: { "Retry-After": header } }));
         await assert.rejects(fetchOsirisRosterWeeks(0, 1, "Bearer test-token"), (error: unknown) => {
            assert.ok(error instanceof ApiError);
            assert.equal(error.retryable, true);
            assert.ok(error.retryAfterMs > 118_000 && error.retryAfterMs <= 120_000);
            return true;
         });
      }
   });

   void it("blames the token only when the OSIRIS API itself rejects it", async () => {
      process.env["OSIRIS_ROSTER_URL"] = "https://example.test/roster";
      const page = (status: number) => new Response("<h1>Onderhoud</h1>", { status, headers: { "Content-Type": "text/html" } });
      const redirected = (response: Response) => Object.defineProperty(response, "redirected", { value: true });
      const cases: [string, Response, ApiErrorCode][] = [
         ["JSON 401", Response.json({}, { status: 401 }), "UPSTREAM_AUTH_FAILED"],
         ["problem+json 401", new Response("{}", { status: 401, headers: { "Content-Type": "application/problem+json" } }), "UPSTREAM_AUTH_FAILED"],
         [
            "invalid_token challenge",
            new Response(null, { status: 401, headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' } }),
            "UPSTREAM_AUTH_FAILED",
         ],
         ["empty 401", new Response(null, { status: 401 }), "UPSTREAM_REFUSED"],
         ["401 page", page(401), "UPSTREAM_REFUSED"],
         ["JSON 403", Response.json({}, { status: 403 }), "UPSTREAM_REFUSED"],
         ["JSON 401 after a redirect", redirected(Response.json({}, { status: 401 })), "UPSTREAM_REFUSED"],
         ["redirect to a page", redirected(page(200)), "UPSTREAM_REFUSED"],
         ["redirect to a 503 page", redirected(page(503)), "UPSTREAM_UNAVAILABLE"],
         ["page instead of a roster", page(200), "UPSTREAM_UNAVAILABLE"],
      ];
      for (const [name, response, code] of cases) {
         globalThis.fetch = () => Promise.resolve(response);
         await assert.rejects(
            fetchOsirisRosterWeeks(0, 1, "Bearer test-token"),
            (error: unknown) => {
               assert.equal(error instanceof ApiError && error.code, code, name);
               return true;
            },
            name
         );
      }
   });

   void it("does not refill a cleared cache or remove its replacement request", async () => {
      process.env["OSIRIS_ROSTER_URL"] = "https://example.test/roster";
      const pending: ((response: Response) => void)[] = [];
      globalThis.fetch = () => new Promise<Response>((resolve) => pending.push(resolve));
      const response = (startdatum: string) => Response.json({ items: [{ startdatum, dagen: [] }], offset: 0 });

      const old = fetchOsirisRosterWeeks(0, 1, "Bearer test-token");
      clearOsirisRosterCache();
      const replacement = fetchOsirisRosterWeeks(0, 1, "Bearer test-token");
      pending[0]?.(response("2026-06-08"));
      await old;
      const joined = fetchOsirisRosterWeeks(0, 1, "Bearer test-token");
      assert.equal(pending.length, 2);
      pending[1]?.(response("2026-06-15"));
      const [fresh, concurrent] = await Promise.all([replacement, joined]);
      assert.equal(fresh.roster.items[0]?.startdatum, "2026-06-15");
      assert.equal(concurrent.roster.items[0]?.startdatum, "2026-06-15");
      assert.equal((await fetchOsirisRosterWeeks(0, 1, "Bearer test-token")).roster.items[0]?.startdatum, "2026-06-15");
      assert.equal(pending.length, 2);
   });

   void it("reports a mid-stream disconnect as a retryable upstream failure", async () => {
      process.env["OSIRIS_ROSTER_URL"] = "https://example.test/roster";
      const body = new ReadableStream<Uint8Array>({
         start(controller) {
            controller.enqueue(new TextEncoder().encode('{"items":'));
            controller.error(new Error("socket closed"));
         },
      });
      globalThis.fetch = () =>
         Promise.resolve(
            new Response(body, {
               status: 200,
               headers: { "Content-Type": "application/json" },
            })
         );

      await assert.rejects(fetchOsirisRosterWeeks(0, 1, "Bearer test-token"), (error: unknown) => {
         assert.ok(error instanceof ApiError);
         assert.equal(error.code, "UPSTREAM_UNAVAILABLE");
         assert.equal(error.status, 502);
         assert.equal(error.retryable, true);
         return true;
      });
   });

   void it("keeps cached weeks when a request arrives without a token", async () => {
      process.env["OSIRIS_ROSTER_URL"] = "https://example.test/roster";
      let upstreamCalls = 0;
      globalThis.fetch = () => {
         upstreamCalls += 1;
         return Promise.resolve(
            new Response(JSON.stringify({ items: [{ startdatum: "2026-06-15", dagen: [] }], offset: 0 }), {
               status: 200,
               headers: { "Content-Type": "application/json" },
            })
         );
      };

      await fetchOsirisRosterWeeks(0, 1, "Bearer known-token");
      await assert.rejects(fetchOsirisRosterWeeks(0, 1, null), /Bearer token is missing/);
      // The anonymous request must not evict the cached entry for the known token.
      await fetchOsirisRosterWeeks(0, 1, "Bearer known-token");
      assert.equal(upstreamCalls, 1);
   });
});
