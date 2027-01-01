import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resetApi, setApiEnvironment } from "../../tests/support/api.js";
import { encryptPayload, parsePushTarget, sendPush } from "./webPush.js";

const keys = {
   p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
   auth: "BTBZMqHH6r4Tts7J_aSIgg",
};

beforeEach(() => setApiEnvironment());
afterEach(resetApi);

void describe("push addresses", () => {
   void it("accepts the services of Apple, Google, Mozilla and Microsoft", () => {
      for (const endpoint of [
         "https://web.push.apple.com/QGuQyavXutnMH",
         "https://fcm.googleapis.com/fcm/send/abc:def",
         "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
         "https://wns2-par02p.notify.windows.com/w/?token=BQYAAA",
      ]) {
         assert.equal(parsePushTarget({ endpoint, keys }).endpoint, endpoint);
      }
   });
   void it("refuses every other address", () => {
      for (const endpoint of [
         "http://fcm.googleapis.com/fcm/send/abc",
         "https://fcm.googleapis.com:8443/fcm/send/abc",
         "https://user@fcm.googleapis.com/fcm/send/abc",
         "https://fcm.googleapis.com.example.nl/",
         "https://example.nl/fcm.googleapis.com",
         "https://evilpush.apple.com/",
         "https://push.apple.com.example.nl/",
         "https://storage.googleapis.com/",
         "https://169.254.169.254/latest/meta-data",
         "https://localhost/",
         "file:///etc/passwd",
         "",
         null,
      ]) {
         assert.throws(() => parsePushTarget({ endpoint, keys }), { status: 400 }, String(endpoint));
      }
      assert.throws(() => parsePushTarget({ endpoint: "https://web.push.apple.com/a", keys: { ...keys, auth: "short" } }), { status: 400 });
      assert.throws(() => parsePushTarget(null), { status: 400 });
   });
   void it("reports a redirect instead of following it", async () => {
      const redirects: unknown[] = [];
      globalThis.fetch = ((_url: string, init: RequestInit) => {
         redirects.push(init.redirect);
         return Promise.resolve(new Response(null, { status: 307, headers: { Location: "http://localhost/" } }));
      }) as typeof fetch;
      assert.equal(await sendPush({ endpoint: "https://web.push.apple.com/a", ...keys }, {}, 60, "https://app.test"), 307);
      assert.deepEqual(redirects, ["manual"]);
   });
});

void it("encrypts like the example in RFC 8291", () => {
   const message = encryptPayload(
      keys,
      Buffer.from("When I grow up, I want to be a watermelon"),
      Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
      Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url")
   );
   assert.equal(
      message.toString("base64url"),
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
   );
});
