import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import decodeQR from "qr/decode.js";
import encodeQR from "qr";
import { createApiHandler } from "../../api/_lib/http";
import { createHandoverCode, HANDOVER_LIFETIME_MS, openHandoverCode } from "../../api/_lib/handover";
import handover from "../../api/settings/handover";
import osirisToken from "../../api/settings/osiris-token";
import { readHandoverHash } from "../../shared/handoverLink";
import { callApi, mockOsiris, resetApi, setApiEnvironment, toCookieHeader } from "../support/api";

const SECRET = "api-secret-that-is-at-least-32-characters";
const SCHOOL = "ma.osiris-student.nl";
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const TOKEN = `Bearer ${encode({ alg: "RS256" })}.${encode({ sub: "made-up" })}.${randomBytes(256).toString("base64url")}`;
/** Not every token is a JWT, and a shortened one would be refused or belong to nobody. */
const ODD_TOKEN = 'Bearer AAIkY2U:made%2Fup,token=in==the;middle|{"a":1}~+/.x.é';
const ORIGIN = "https://app.test";
/** What the browser on a deployed site sends along. */
const APP_HEADERS = { Origin: ORIGIN, Host: "app.test", "X-Forwarded-Proto": "https" };

beforeEach(() => setApiEnvironment());
afterEach(resetApi);

const call = (method: string, init: RequestInit = {}) =>
   callApi(handover, "/api/settings/handover", { method, ...init, headers: { ...APP_HEADERS, ...(init.headers as Record<string, string> | undefined) } });
const redeem = (code: unknown) => call("PUT", { body: JSON.stringify({ code }) });

async function getSavedCookie() {
   const saved = await callApi(osirisToken, "/api/settings/osiris-token", { method: "PUT", body: JSON.stringify({ token: TOKEN, school: SCHOOL }) });
   return { cookie: toCookieHeader(saved.headers.get("set-cookie")), contextId: saved.body["contextId"] };
}

void describe("/api/settings/handover", () => {
   void it("gives another device its own cookie for the same timetable, without showing the token", async () => {
      const requests = mockOsiris();
      const { cookie, contextId } = await getSavedCookie();
      const created = await call("POST", { headers: { Cookie: cookie } });
      assert.equal(created.status, 200);
      assert.match(created.headers.get("cache-control") ?? "", /no-store/);
      const link = new URL(created.body["link"] as string);
      assert.equal(link.origin + link.pathname + link.search, `${ORIGIN}/`);

      const received = await redeem(readHandoverHash(link.hash));
      assert.equal(received.status, 200);
      assert.equal(received.body["contextId"], contextId);
      assert.equal(received.body["school"], SCHOOL);
      assert.ok(received.body["verifiedBatch"]);
      assert.match(received.headers.get("set-cookie") ?? "", /; HttpOnly/);
      assert.ok(requests.every((request) => request.authorization === TOKEN && request.url.hostname === SCHOOL));
      for (const part of TOKEN.split(/[ .]/).slice(1)) assert.ok(!JSON.stringify([created.body, received.body]).includes(part));
   });

   void it("has nothing to move without a saved token, not even the server's shared one", async () => {
      assert.equal((await call("POST")).status, 401);
      setApiEnvironment({ BEARER_TOKEN: "Bearer default-token" });
      assert.equal((await call("POST")).status, 401);
   });

   void it("turns away other sites and requests without an origin", async () => {
      const requests = mockOsiris();
      const { cookie } = await getSavedCookie();
      const code = createHandoverCode({ token: TOKEN, school: SCHOOL }, SECRET);
      requests.length = 0;
      for (const Origin of ["https://attacker.example", ""]) {
         assert.equal((await call("POST", { headers: { Cookie: cookie, Origin } })).status, 403);
         assert.equal((await call("PUT", { headers: { Origin }, body: JSON.stringify({ code }) })).status, 403);
      }
      assert.equal(requests.length, 0);
   });

   void it("refuses expired, damaged and foreign codes before they reach OSIRIS", async () => {
      const requests = mockOsiris();
      const code = createHandoverCode({ token: TOKEN, school: SCHOOL }, SECRET);
      const expired = createHandoverCode({ token: TOKEN, school: SCHOOL }, SECRET, Date.now() - HANDOVER_LIFETIME_MS);
      const foreign = createHandoverCode({ token: TOKEN, school: SCHOOL }, "another-secret-that-is-at-least-32-characters");
      for (const wrong of [expired, foreign, code.slice(0, -4), `A${code}`, "", null, 7, ["x"]]) {
         const refused = await redeem(wrong);
         assert.equal(refused.status, 410, String(wrong));
         assert.equal(refused.body["code"], "HANDOVER_INVALID");
         assert.equal(refused.headers.get("set-cookie"), null);
      }
      const unsupported = await redeem(createHandoverCode({ token: TOKEN, school: "attacker.example" }, SECRET));
      assert.equal(unsupported.body["code"], "SCHOOL_NOT_ALLOWED");
      assert.equal(requests.length, 0);
   });

   void it("logs the code of a failure and nothing about the token, the school or what went wrong", async () => {
      const code = createHandoverCode({ token: TOKEN, school: SCHOOL }, SECRET);
      const warn = mock.method(console, "warn", () => undefined);
      try {
         mockOsiris(() => Response.json({ error: "private_reason" }, { status: 403 }));
         assert.equal((await redeem(code)).status, 502);
         setApiEnvironment({ COOKIE_SECRET: "short" });
         assert.equal((await redeem(code)).status, 500);
         const lines = warn.mock.calls.map(({ arguments: [line] }) => JSON.parse(String(line)) as Record<string, unknown>);
         assert.deepEqual(
            lines.map(({ status, code: logged }) => [status, logged]),
            [
               [502, "UPSTREAM_REFUSED"],
               [500, "CONFIGURATION_ERROR"],
            ]
         );
         for (const line of lines) assert.deepEqual(Object.keys(line), ["requestId", "route", "method", "status", "code", "durationMs"]);
      } finally {
         warn.mock.restore();
      }
   });

   void it("logs where an unexpected error came from, and never its message", async () => {
      const warn = mock.method(console, "warn", () => undefined);
      try {
         const handler = createApiHandler("/api/test", "It failed.", {
            GET: () => {
               throw Object.assign(new TypeError(`${TOKEN} in C1.05\n    at /api/private.ts:1:1`), { code: "ERR_INVALID_CHAR" });
            },
         });
         const failed = await callApi(handler, "/api/test");
         assert.deepEqual([failed.status, failed.body["code"], failed.body["error"]], [500, "INTERNAL_ERROR", "It failed."]);
         const line = String(warn.mock.calls[0]?.arguments[0]);
         const { unexpected } = JSON.parse(line) as { unexpected: { name: string; reason: string; at: string[] } };
         assert.deepEqual([unexpected.name, unexpected.reason], ["TypeError", "ERR_INVALID_CHAR"]);
         assert.ok(unexpected.at.some((frame) => /^api\/_lib\/http\.ts:\d+$/.test(frame)));
         for (const secret of ["Bearer", "C1.05", "private"]) assert.ok(!line.includes(secret), secret);
      } finally {
         warn.mock.restore();
      }
   });

   void it("never lets a cookie pass for a code or a code for a cookie", async () => {
      mockOsiris();
      const { cookie } = await getSavedCookie();
      const parts = (cookie.split("=")[1] ?? "").split(".").slice(1);
      const asCode = Buffer.concat(parts.map((part) => Buffer.from(part, "base64url"))).toString("base64url");
      assert.equal((await redeem(asCode)).status, 410);
      const sealed = Buffer.from(createHandoverCode({ token: TOKEN, school: SCHOOL }, SECRET), "base64url");
      const asCookie = [sealed.subarray(0, 12), sealed.subarray(12, 28), sealed.subarray(28)].map((part) => part.toString("base64url")).join(".");
      const read = await callApi(osirisToken, "/api/settings/osiris-token", { headers: { Cookie: `osiris_bearer=v2.${asCookie}` } });
      assert.equal(read.body["hasCustomToken"], false);
   });

   void it("limits how often a device asks for codes and how often one is used", async () => {
      mockOsiris();
      const { cookie } = await getSavedCookie();
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 21; attempt += 1) statuses.push((await call("POST", { headers: { Cookie: cookie } })).status);
      assert.equal(statuses.at(-1), 429);
      assert.equal((await redeem(createHandoverCode({ token: TOKEN, school: SCHOOL }, SECRET))).status, 429);
   });
});

void it("keeps any token intact, and the longest one still fits a readable code", () => {
   const longest = `Bearer ${encode({ alg: "RS256" })}.${encode({ pad: randomBytes(900).toString("base64url") })}.`;
   const tokens = [
      TOKEN,
      "Bearer opaque-Token_1234",
      ODD_TOKEN,
      `${TOKEN}=`,
      "bearer lower.case.scheme",
      "Bearer a.b.c",
      "Bearer pad==.x.y",
      longest + randomBytes(256).toString("base64url"),
   ];
   for (const token of tokens) {
      const code = createHandoverCode({ token, school: SCHOOL }, SECRET);
      assert.deepEqual(openHandoverCode(code, SECRET), { token, school: SCHOOL });
      const link = `${ORIGIN}/#move=${code}`;
      const rows = encodeQR(link, "raw", { ecc: "low", border: 4, scale: 4 });
      const data = Uint8Array.from(rows.flatMap((row) => row.flatMap((isDark) => (isDark ? [0, 0, 0, 255] : [255, 255, 255, 255]))));
      assert.equal(decodeQR({ width: rows.length, height: rows.length, data }), link);
   }
});
