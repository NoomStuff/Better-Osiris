import assert from "node:assert/strict";
import { createServer } from "node:http";
import { afterEach, describe, it } from "node:test";
import { ApiError, type ApiErrorCode } from "./errors.js";
import { clearOsirisRosterCache, fetchOsirisRosterWeeks } from "./osirisClient.js";

const originalFetch = globalThis.fetch;
const ROSTER_URL = "https://example.test/roster";

afterEach(() => {
   globalThis.fetch = originalFetch;
   clearOsirisRosterCache();
});

void describe("OSIRIS client", () => {
   void it("preserves upstream retry timing for rate limits and outages", async () => {
      for (const [status, header] of [
         [429, "120"],
         [503, new Date(Date.now() + 120_000).toUTCString()],
      ] as const) {
         globalThis.fetch = () => Promise.resolve(new Response(null, { status, headers: { "Retry-After": header } }));
         await assert.rejects(fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token"), (error: unknown) => {
            assert.ok(error instanceof ApiError);
            assert.equal(error.retryable, true);
            assert.ok(error.retryAfterMs > 118_000 && error.retryAfterMs <= 120_000);
            return true;
         });
      }
   });

   void it("blames the token only when the OSIRIS API itself rejects it", async () => {
      const page = (status: number) => new Response("<h1>Onderhoud</h1>", { status, headers: { "Content-Type": "text/html" } });
      const redirect = (location: string) => new Response(null, { status: 302, headers: { Location: location } });
      const cases: [string, Response | Response[], ApiErrorCode][] = [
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
         ["JSON 401 after a redirect", [redirect("/login"), Response.json({}, { status: 401 })], "UPSTREAM_REFUSED"],
         ["redirect to a page", [redirect("/login"), page(200)], "UPSTREAM_REFUSED"],
         ["redirect to another host", redirect("https://login.example/"), "UPSTREAM_REFUSED"],
         ["missing page", page(404), "UPSTREAM_NOT_FOUND"],
         ["redirect to a 503 page", [redirect("/down"), page(503)], "UPSTREAM_UNAVAILABLE"],
         ["page instead of a roster", page(200), "UPSTREAM_UNAVAILABLE"],
      ];
      for (const [name, answer, code] of cases) {
         const responses = [answer].flat();
         globalThis.fetch = () => Promise.resolve(responses.shift() ?? Response.error());
         await assert.rejects(
            fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token"),
            (error: unknown) => {
               assert.equal(error instanceof ApiError && error.code, code, name);
               return true;
            },
            name
         );
      }
   });

   void it("passes on the error code of OSIRIS and nothing else it says", async () => {
      const challenge = (value: string) => new Response(null, { status: 401, headers: { "WWW-Authenticate": value } });
      const cases: [Response, string][] = [
         [challenge('Bearer realm="x", error="invalid_token", error_description="private"'), "OSIRIS answered 401 without JSON (invalid_token)."],
         [Response.json({ error: "token_expired", message: "private" }, { status: 401 }), "OSIRIS answered 401 (token_expired)."],
         [Response.json({ error: "Bearer test-token" }, { status: 401 }), "OSIRIS answered 401."],
         [Response.json({ error: "a".repeat(33) }, { status: 401 }), "OSIRIS answered 401."],
         [Response.json(null, { status: 401 }), "OSIRIS answered 401."],
         [new Response("{", { status: 401, headers: { "Content-Type": "application/json" } }), "OSIRIS answered 401."],
      ];
      for (const [response, message] of cases) {
         globalThis.fetch = () => Promise.resolve(response);
         await assert.rejects(fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token"), { message });
      }
   });

   void it("sends the token along a redirect on the same host and never to another one", async () => {
      const roster = () => Response.json({ items: [{ startdatum: "2026-06-15", dagen: [] }], offset: 0 });
      const destinations: [string, string[]][] = [
         ["/roster/?offset=0", ["https://example.test/roster/?offset=0"]],
         ["https://attacker.example/roster", []],
         ["//attacker.example/roster", []],
         ["http://example.test/roster", []],
         ["https://example.test:8443/roster", []],
         ["https://example.test@attacker.example/", []],
         ["https://[", []],
      ];
      for (const [location, followed] of destinations) {
         clearOsirisRosterCache();
         const requested: string[] = [];
         globalThis.fetch = (input, init) => {
            assert.equal(init?.redirect, "manual");
            requested.push(input as string);
            return Promise.resolve(requested.length > 1 ? roster() : new Response(null, { status: 302, headers: { Location: location } }));
         };
         await fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token").catch(() => undefined);
         assert.deepEqual(requested.slice(1), followed, location);
      }
      let requests = 0;
      globalThis.fetch = () => {
         requests += 1;
         return Promise.resolve(new Response(null, { status: 302, headers: { Location: "/roster" } }));
      };
      clearOsirisRosterCache();
      await assert.rejects(fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token"));
      assert.equal(requests, 4);
   });

   void it("never reuses a connection, which can die while the server is frozen between two requests", async () => {
      const connections = new Set<unknown>();
      const osiris = createServer(({ socket }, res) => {
         connections.add(socket);
         res.setHeader("Content-Type", "application/json");
         res.end(JSON.stringify({ items: [{ startdatum: "2026-06-15", dagen: [] }], offset: 0 }));
      });
      await new Promise<void>((resolve) => osiris.listen(0, "127.0.0.1", resolve));
      try {
         const address = osiris.address();
         assert.ok(address && typeof address === "object");
         for (const token of ["Bearer first", "Bearer second", "Bearer third"]) {
            await fetchOsirisRosterWeeks(`http://127.0.0.1:${address.port}/roster`, 0, 1, token);
         }
         assert.equal(connections.size, 3);
      } finally {
         osiris.closeAllConnections();
         osiris.close();
      }
   });

   void it("says when a school's address does not exist", async () => {
      globalThis.fetch = () => Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "ENOTFOUND" }) }));
      await assert.rejects(
         fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token"),
         (error: unknown) => error instanceof ApiError && error.code === "UPSTREAM_NOT_FOUND"
      );
   });

   void it("does not refill a cleared cache or remove its replacement request", async () => {
      const pending: ((response: Response) => void)[] = [];
      globalThis.fetch = () => new Promise<Response>((resolve) => pending.push(resolve));
      const response = (startdatum: string) => Response.json({ items: [{ startdatum, dagen: [] }], offset: 0 });

      const old = fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token");
      clearOsirisRosterCache();
      const replacement = fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token");
      pending[0]?.(response("2026-06-08"));
      await old;
      const joined = fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token");
      assert.equal(pending.length, 2);
      pending[1]?.(response("2026-06-15"));
      const [fresh, concurrent] = await Promise.all([replacement, joined]);
      assert.equal(fresh.roster.items[0]?.startdatum, "2026-06-15");
      assert.equal(concurrent.roster.items[0]?.startdatum, "2026-06-15");
      assert.equal((await fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token")).roster.items[0]?.startdatum, "2026-06-15");
      assert.equal(pending.length, 2);
   });

   void it("reports a mid-stream disconnect as a retryable upstream failure", async () => {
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

      await assert.rejects(fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer test-token"), (error: unknown) => {
         assert.ok(error instanceof ApiError);
         assert.equal(error.code, "UPSTREAM_UNAVAILABLE");
         assert.equal(error.status, 502);
         assert.equal(error.retryable, true);
         return true;
      });
   });

   void it("keeps cached weeks when a request arrives without a token", async () => {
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

      await fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer known-token");
      await assert.rejects(fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, null), /No bearer token/);
      // The anonymous request must not evict the cached entry for the known token.
      await fetchOsirisRosterWeeks(ROSTER_URL, 0, 1, "Bearer known-token");
      assert.equal(upstreamCalls, 1);
   });
});
