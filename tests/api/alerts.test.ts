import assert from "node:assert/strict";
import { setSystemTime } from "bun:test";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getCookieSecret } from "../../api/_lib/osirisConfig";
import { buildAccessCookie } from "../../api/_lib/osirisTokenCookie";
import { createHandoverCode } from "../../api/_lib/handover";
import { deliverWakeUp, sealWakeUp } from "../../api/_lib/wakeUps";
import { clearOsirisRosterCache } from "../../api/_lib/osirisClient";
import alerts from "../../api/alerts/index";
import { callApi, createOsirisRoster, resetApi, setApiEnvironment, toCookieHeader } from "../support/api";
import { QstashStandIn } from "../support/qstash";

const ORIGIN = "https://app.test";
const TOKEN = "Bearer alert-secret-token";
const DAY = 86_400_000;
const subscription = {
   endpoint: "https://updates.push.services.mozilla.com/wpush/v2/device",
   keys: {
      p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
   },
};
/** The stand-in for OSIRIS has one class a week, on Monday at 9:00. */
const NEXT_MONDAY = Date.parse("2026-06-22T09:00:00+02:00");

let qstash: QstashStandIn;
let pushes: { url: URL; ttl: number }[];
let pushStatus: number;
let osiris: (url: URL) => Response;
let osirisHosts: string[];

beforeEach(() => {
   setApiEnvironment({ QSTASH_TOKEN: "qstash-key", QSTASH_URL: "https://qstash.test/" });
   qstash = new QstashStandIn();
   pushes = [];
   pushStatus = 201;
   osiris = (url) => Response.json(createOsirisRoster(url));
   osirisHosts = [];
   globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host === "qstash.test") return Promise.resolve(qstash.respond(url, init));
      if (url.host === "updates.push.services.mozilla.com") {
         pushes.push({ url, ttl: Number(new Headers(init?.headers).get("TTL")) });
         return Promise.resolve(new Response(null, { status: pushStatus }));
      }
      osirisHosts.push(url.host);
      return Promise.resolve(osiris(url));
   };
});
afterEach(resetApi);

const call = (method: string, body?: object, { school = "osiris.test", origin = ORIGIN } = {}) =>
   callApi(alerts, "/api/alerts", {
      method,
      headers: {
         Cookie: toCookieHeader(buildAccessCookie({ token: TOKEN, school }, getCookieSecret())),
         Origin: origin,
         "X-Forwarded-Proto": "https",
         Host: "app.test",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
   });
const ask = (changes: object = {}, options = {}) => call("POST", { subscription, leadMinutes: 5, ...changes }, options);
const planned = () => qstash.messages.map(({ notBefore }) => notBefore).sort((a, b) => a - b);
const deliver = (index: number, now = qstash.messages[index]?.notBefore) => deliverWakeUp(qstash.messages[index]?.body.wakeUp, ORIGIN, now);

void describe("planning", () => {
   void it("plans the classes ahead on QStash and answers with the next one", async () => {
      const { status, body } = await ask();
      assert.equal(status, 200);
      assert.equal(body["isPlanned"], true);
      assert.equal((body["alert"] as { title: string }).title, "SOURCE_ROOM, Mon 09:00");
      // Four Mondays and a check-in the day after the last. QStash can't hold a message for weeks, so it gets it in steps.
      assert.equal(qstash.messages.length, 5);
      assert.equal(planned()[0], NEXT_MONDAY - 5 * 60_000);
      assert.ok(planned().every((time) => time <= Date.now() + 6 * DAY));
      assert.ok(qstash.messages.every(({ url }) => url === `${ORIGIN}/api/alerts/send`));
   });

   void it("tells QStash nothing about the token, the school, the class or the device", async () => {
      await ask({}, { school: "ma.osiris-student.nl" });
      assert.deepEqual(new Set(osirisHosts), new Set(["ma.osiris-student.nl"]));
      const sent = JSON.stringify(qstash.calls.map(({ url, headers, body }) => [url.href, [...headers], body]));
      for (const secret of ["alert-secret-token", "osiris-student", "SOURCE_", "mozilla", subscription.keys.auth]) assert.ok(!sent.includes(secret), secret);
   });

   void it("replaces the plan when the app opens again, the lead changes, or requests overlap", async () => {
      await ask();
      await ask();
      assert.equal(qstash.messages.length, 5);
      await ask({ leadMinutes: 20 });
      assert.equal(qstash.messages.length, 5);
      assert.equal(planned()[0], NEXT_MONDAY - 20 * 60_000);
      await Promise.all([ask(), ask(), ask()]);
      assert.equal(qstash.messages.length, 5);
   });

   void it("keeps another device's wake-ups, and the old ones when QStash fails", async () => {
      const laptop = { ...subscription, endpoint: `${subscription.endpoint}-laptop` };
      await ask();
      await ask({ subscription: laptop });
      assert.equal(qstash.messages.length, 10);
      qstash.isDown = true;
      const { status, body } = await ask();
      assert.deepEqual([status, body["isPlanned"], qstash.messages.length], [200, false, 10]);
      assert.ok(body["alert"]);
      qstash.isDown = false;
      assert.equal((await call("DELETE", { subscription })).status, 200);
      assert.equal(qstash.messages.length, 5);
   });

   void it("looks past a vacation that is longer than one batch, and checks in when nothing is planned", async () => {
      const withoutClasses = (until: number) => (url: URL) => {
         const roster = createOsirisRoster(url);
         if (roster.offset < until) roster.items.forEach((item) => (item.dagen = []));
         return Response.json(roster);
      };
      osiris = withoutClasses(5);
      assert.equal(((await ask()).body["alert"] as { title: string }).title, "SOURCE_ROOM, Mon 20 Jul 09:00");
      assert.equal(qstash.messages.length, 6);
      osiris = withoutClasses(50);
      clearOsirisRosterCache();
      assert.equal(((await ask()).body["alert"] as { title: string }).title, "No classes planned");
      assert.equal(qstash.messages.length, 1);
   });

   void it("stops when the token is rejected, and keeps going when OSIRIS is down", async () => {
      await ask();
      clearOsirisRosterCache();
      osiris = () => new Response("down", { status: 503 });
      assert.equal((await ask()).status, 502);
      assert.equal(qstash.messages.length, 5);
      osiris = () => Response.json({}, { status: 401 });
      assert.equal((await ask()).status, 401);
      assert.equal(qstash.messages.length, 0);
   });

   void it("refuses other sites, addresses and leads", async () => {
      assert.equal((await ask({}, { origin: "https://example.nl" })).status, 403);
      assert.equal((await ask({ subscription: { ...subscription, endpoint: "https://example.nl/" } })).status, 400);
      for (const leadMinutes of [0, 61, 2.5, "5", null]) assert.equal((await ask({ leadMinutes })).status, 400, String(leadMinutes));
      assert.deepEqual([osirisHosts, qstash.calls], [[], []]);
   });
});

void describe("without QSTASH_TOKEN", () => {
   beforeEach(() => setApiEnvironment({ QSTASH_TOKEN: "" }));

   void it("offers no key and plans nothing, without an error", async () => {
      assert.deepEqual((await call("GET")).body, { publicKey: null });
      const { status, body } = await ask();
      assert.deepEqual([status, body["isPlanned"]], [200, false]);
      assert.equal((await call("DELETE", { subscription })).status, 200);
      assert.equal(qstash.calls.length, 0);
   });
});

void it("uses the EU region unless QSTASH_URL says otherwise", async () => {
   setApiEnvironment({ QSTASH_TOKEN: "qstash-key" });
   Reflect.deleteProperty(process.env, "QSTASH_URL");
   const hosts: string[] = [];
   const { fetch } = globalThis;
   globalThis.fetch = (input, init) => {
      hosts.push(new URL(input as string).host);
      return fetch(input, init);
   };
   await ask();
   assert.ok(hosts.includes("qstash-eu-central-1.upstash.io"));
});

void describe("a wake-up", () => {
   void it("reaches the device until its class starts, and never after", async () => {
      await ask();
      await deliver(0);
      assert.equal(pushes.length, 1);
      assert.equal(pushes[0]?.ttl, 5 * 60);
      await assert.rejects(deliver(0, NEXT_MONDAY), { status: 410 });
      await assert.rejects(deliver(0, NEXT_MONDAY + 30 * DAY), { status: 410 });
      assert.equal(pushes.length, 1);
   });

   void it("is refused when this server didn't seal it", async () => {
      await ask();
      const sealed = qstash.messages[0]?.body.wakeUp ?? "";
      const handover = createHandoverCode({ token: TOKEN, school: "osiris.test" }, getCookieSecret());
      for (const forged of [undefined, "", "AAAA", sealed.slice(0, -4), `${sealed.startsWith("A") ? "B" : "A"}${sealed.slice(1)}`, handover]) {
         await assert.rejects(deliverWakeUp(forged, ORIGIN), { status: 400 });
      }
      setApiEnvironment({ COOKIE_SECRET: "another-secret-that-is-at-least-32-characters" });
      await assert.rejects(deliver(0), { status: 400 });
      assert.equal(pushes.length, 0);
   });

   void it("travels in steps when its class is weeks away", async () => {
      await ask();
      const arrivals = qstash.messages.slice(1, 2);
      let steps = 0;
      while (pushes.length === 0 && steps < 10) {
         const message = arrivals.pop();
         assert.ok(message);
         const before = qstash.messages.length;
         await deliverWakeUp(message.body.wakeUp, ORIGIN, message.notBefore);
         arrivals.push(...qstash.messages.slice(before));
         steps += 1;
      }
      // The second Monday is 13 days away, which takes two steps of six days and the alert.
      assert.equal(steps, 3);
   });

   void it("checks in every day until the device answers", async () => {
      await ask();
      const checkIn = qstash.messages.at(-1);
      assert.ok(checkIn);
      setSystemTime(new Date("2026-07-14T08:55:00+02:00"));
      await deliverWakeUp(checkIn.body.wakeUp, ORIGIN);
      assert.deepEqual([pushes.length, pushes[0]?.ttl], [1, 24 * 3600]);
      assert.equal(qstash.messages.at(-1)?.notBefore, Date.parse("2026-07-15T08:55:00+02:00"));
      clearOsirisRosterCache();
      await ask();
      assert.ok(!planned().includes(Date.parse("2026-07-15T08:55:00+02:00")));
   });

   void it("ends the plan of a subscription that is gone, and lets QStash try again after other failures", async () => {
      for (const [status, left] of [
         [404, 0],
         [410, 0],
         [500, 5],
         [307, 5],
      ] as const) {
         qstash.messages = [];
         await ask();
         pushStatus = status;
         if (left) await assert.rejects(deliver(0), { status: 502 });
         else await deliver(0);
         assert.equal(qstash.messages.length, left, String(status));
      }
   });
});

void it("seals the same wake-up differently every time", () => {
   const wakeUp = { target: { endpoint: subscription.endpoint, ...subscription.keys }, leadMinutes: 5, at: 1, start: 2 };
   assert.notEqual(sealWakeUp(wakeUp), sealWakeUp(wakeUp));
});
