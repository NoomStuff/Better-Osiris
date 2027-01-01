import crypto from "node:crypto";
import { formatClassTime, type PlannedWakeUp } from "./classAlerts.js";
import { decrypt, encrypt, IV_LENGTH, TAG_LENGTH } from "./encryption.js";
import { ApiError } from "./errors.js";
import { getCookieSecret, getRosterTimeZone } from "./osirisConfig.js";
import { cancelMessages, publishMessages, replaceMessages, type ScheduledMessage } from "./qstash.js";
import { sendPush, type PushTarget } from "./webPush.js";

const DAY_MS = 86_400_000;
/** QStash's free plan holds a message for 7 days. One that is due later gets passed on along the way. */
const MAX_DELAY_MS = 6 * DAY_MS;
const EARLY_MS = 60_000;

/** Everything QStash holds for a device, sealed. Never a token, a room, a class name or a school. */
interface WakeUp extends PlannedWakeUp {
   target: PushTarget;
   leadMinutes: number;
}

export function planWakeUps(target: PushTarget, leadMinutes: number, planned: readonly PlannedWakeUp[], origin: string) {
   return replaceMessages(
      getDeviceLabel(target),
      planned.map((wakeUp) => toMessage({ ...wakeUp, target, leadMinutes }, origin))
   );
}

export const cancelWakeUps = (target: PushTarget) => cancelMessages(getDeviceLabel(target));

/**
 * Handles a wake-up that QStash sends back. Its seal proves that this server planned it and binds it to a time, which is
 * all that QStash's own signature would add.
 */
export async function deliverWakeUp(sealed: unknown, origin: string, now = Date.now()) {
   const wakeUp = openWakeUp(sealed);
   const { target, at, start, leadMinutes } = wakeUp;
   // After this a class has started, so a wake-up that is sent again can't keep a phone buzzing.
   const expiresAt = start || at + DAY_MS;
   if (expiresAt <= now) throw new ApiError("This wake-up has expired.", { code: "INVALID_REQUEST", status: 410 });

   const passOn = (next: WakeUp) => publishMessages([{ ...toMessage(next, origin, now), deduplicationId: hash(String(sealed)) }]);
   if (at - now > EARLY_MS) {
      await passOn(wakeUp);
      return;
   }
   // A device that is off or can't reach OSIRIS plans nothing, so the check-in comes back until it does.
   if (!start) await passOn({ ...wakeUp, at: at + DAY_MS });

   const status = await sendPush(target, createPayload(start, leadMinutes, origin), Math.ceil((expiresAt - now) / 1000), origin);
   if (status === 404 || status === 410) return cancelWakeUps(target);
   if (status < 200 || status >= 300) {
      console.warn(JSON.stringify({ event: "push-refused", status }));
      throw new ApiError("The push service refused the wake-up.", { code: "UPSTREAM_REQUEST_FAILED", status: 502, retryable: true });
   }
}

/** Safari shows this text when the service worker can't, and the others when OSIRIS can't be reached. It never names a room. */
function createPayload(start: number, leadMinutes: number, origin: string) {
   const notification = {
      title: start ? `Class at ${formatClassTime(start, getRosterTimeZone())}` : "Class alerts",
      body: start ? "Couldn't check the room." : "Couldn't check your timetable.",
      navigate: `${origin}/`,
      data: { start, leadMinutes },
   };
   return { web_push: 8030, mutable: true, notification };
}

function toMessage(wakeUp: WakeUp, origin: string, now = Date.now()): ScheduledMessage {
   return {
      url: `${origin}/api/alerts/send`,
      notBefore: Math.min(wakeUp.at, now + MAX_DELAY_MS),
      label: getDeviceLabel(wakeUp.target),
      body: { wakeUp: sealWakeUp(wakeUp) },
   };
}

export function sealWakeUp(wakeUp: WakeUp) {
   return Buffer.concat(encrypt(JSON.stringify(wakeUp), getWakeUpKey())).toString("base64url");
}

function openWakeUp(value: unknown): WakeUp {
   const sealed = Buffer.from(typeof value === "string" ? value : "", "base64url");
   const dataStart = IV_LENGTH + TAG_LENGTH;
   const content = decrypt(sealed.subarray(0, IV_LENGTH), sealed.subarray(IV_LENGTH, dataStart), sealed.subarray(dataStart), getWakeUpKey());
   if (!content) throw new ApiError("This wake-up was not planned by this server.", { code: "INVALID_REQUEST", status: 400 });
   return JSON.parse(content.toString()) as WakeUp;
}

/** Its own key, so a wake-up can never pass for a cookie or a handover code. */
const getWakeUpKey = () => Buffer.from(crypto.hkdfSync("sha256", getCookieSecret(), "", "better-osiris-wake-up-v1", 32));

/** Covers the keys of the subscription too, so knowing an address isn't enough to cancel its alerts. */
const getDeviceLabel = ({ endpoint, p256dh, auth }: PushTarget) => hash(JSON.stringify([endpoint, p256dh, auth]));

const hash = (text: string) => crypto.createHmac("sha256", getWakeUpKey()).update(text).digest("hex").slice(0, 32);
