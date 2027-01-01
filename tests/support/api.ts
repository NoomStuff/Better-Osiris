import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { clearOsirisRosterCache } from "../../api/_lib/osirisClient";
import { clearRateLimitEntries } from "../../api/_lib/rateLimit";
import { isoWeekNumber, shiftCalendarDate } from "../../shared/calendar";

const realFetch = globalThis.fetch;
const COOKIE_SECRET = "api-secret-that-is-at-least-32-characters";
const API_VARIABLES = ["COOKIE_SECRET", "OSIRIS_ROSTER_URL", "OSIRIS_EXTRA_HOSTS", "BEARER_TOKEN", "QSTASH_TOKEN", "QSTASH_URL"];

export function setApiEnvironment(overrides: Record<string, string> = {}) {
   // An empty value stops a developer's own .env from leaking into the test.
   Object.assign(process.env, {
      COOKIE_SECRET,
      OSIRIS_ROSTER_URL: "https://osiris.test/roster",
      OSIRIS_EXTRA_HOSTS: "",
      BEARER_TOKEN: "",
      QSTASH_TOKEN: "",
      ...overrides,
   });
}

export function resetApi() {
   globalThis.fetch = realFetch;
   clearOsirisRosterCache();
   clearRateLimitEntries();
   API_VARIABLES.forEach((name) => Reflect.deleteProperty(process.env, name));
}

/** Replaces OSIRIS and returns every request that reached it. */
export function mockOsiris(respond: (url: URL) => Response = (url) => Response.json(createOsirisRoster(url))) {
   const requests: { url: URL; authorization: string | null }[] = [];
   globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      requests.push({ url, authorization: new Headers(init?.headers).get("authorization") });
      return Promise.resolve(respond(url));
   };
   return requests;
}

export function createOsirisRoster({ searchParams }: URL) {
   const offset = Number(searchParams.get("offset"));
   const items = Array.from({ length: Number(searchParams.get("limit")) }, (_, index) => {
      const start = shiftCalendarDate("2026-06-15", (offset + index) * 7);
      const entry = {
         id_rooster: `class-${offset + index}`,
         datum: start,
         onderwerp: "SOURCE_TITLE - SOURCE_SUBJECT",
         subonderwerp: "",
         tijd_vanaf: "9:00",
         tijd_tm: "10:30",
         locatie: "SOURCE_ROOM",
         locatie_adres: "SOURCE_LOCATION",
         docenten: [{ naam: "SOURCE_TEACHER" }],
         actueel: "J",
      };
      return { week: isoWeekNumber(start), startdatum: start, dagen: [{ datum: start, rooster: [entry] }] };
   });
   return { offset, items };
}

type ApiHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/**
 * Runs the handler behind a real HTTP server, so streams, headers and status codes behave as deployed.
 * On Vercel a request has no socket anymore once its body has been read.
 */
export async function callApi(handler: ApiHandler, path: string, init?: RequestInit) {
   const server = createServer((req, res) => {
      req.once("end", () => Object.defineProperty(req, "socket", { value: null }));
      void handler(req, res);
   });
   await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
   try {
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const response = await realFetch(`http://127.0.0.1:${address.port}${path}`, init);
      return { status: response.status, headers: response.headers, body: (await response.json()) as Record<string, unknown> };
   } finally {
      server.closeAllConnections();
      server.close();
   }
}

/** The `name=value` half of a Set-Cookie header, as the browser sends it back. */
export function toCookieHeader(setCookie: string | null) {
   assert.ok(setCookie);
   return setCookie.split(";")[0] ?? "";
}
