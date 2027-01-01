import crypto from "node:crypto";
import { ApiError } from "./errors.js";
import { getCookieSecret } from "./osirisConfig.js";

export interface PushTarget {
   endpoint: string;
   p256dh: string;
   auth: string;
}

/** The address comes from the client, so only the push services of Apple, Google, Mozilla and Microsoft are called. */
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const RECORD_SIZE = 4096;
const JWT_LIFETIME_SECONDS = 12 * 3600;

export function parsePushTarget(value: unknown): PushTarget {
   const { endpoint, keys } = (value ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
   const p256dh = keys?.p256dh;
   const auth = keys?.auth;
   if (typeof endpoint !== "string" || !isPushService(endpoint) || typeof p256dh !== "string" || typeof auth !== "string") throw invalidTarget();
   if (Buffer.from(p256dh, "base64url").length !== 65 || Buffer.from(auth, "base64url").length !== 16) throw invalidTarget();
   return { endpoint, p256dh, auth };
}

function isPushService(endpoint: string) {
   if (!URL.canParse(endpoint)) return false;
   const { protocol, username, password, port, hostname } = new URL(endpoint);
   return protocol === "https:" && !username && !password && !port && PUSH_HOSTS.some((host) => host.test(hostname));
}

/** Sends one encrypted message and returns the status. The push service drops it after `ttlSeconds`. */
export async function sendPush({ endpoint, p256dh, auth }: PushTarget, payload: unknown, ttlSeconds: number, contact: string) {
   const { publicKey, privateKey } = getServerKeys();
   const response = await fetch(endpoint, {
      method: "POST",
      headers: {
         Authorization: `vapid t=${createJwt(new URL(endpoint).origin, contact, privateKey)}, k=${publicKey}`,
         "Content-Encoding": "aes128gcm",
         "Content-Type": "application/octet-stream",
         TTL: String(ttlSeconds),
         Urgency: "high",
      },
      body: encryptPayload({ p256dh, auth }, Buffer.from(JSON.stringify(payload))),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
   });
   await response.body?.cancel();
   return response.status;
}

/** Derived from the cookie secret, so push needs no key of its own. A new secret ends every subscription, as it ends every login. */
export function getServerKeys() {
   const d = Buffer.from(crypto.hkdfSync("sha256", getCookieSecret(), "", "better-osiris-vapid-v1", 32));
   const ecdh = crypto.createECDH("prime256v1");
   ecdh.setPrivateKey(d);
   const point = ecdh.getPublicKey();
   const key = { kty: "EC", crv: "P-256", d: d.toString("base64url"), x: point.toString("base64url", 1, 33), y: point.toString("base64url", 33) };
   return { publicKey: point.toString("base64url"), privateKey: crypto.createPrivateKey({ key, format: "jwk" }) };
}

function createJwt(audience: string, contact: string, key: crypto.KeyObject) {
   const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
   const claims = { aud: audience, exp: Math.floor(Date.now() / 1000) + JWT_LIFETIME_SECONDS, sub: contact };
   const unsigned = `${encode({ typ: "JWT", alg: "ES256" })}.${encode(claims)}`;
   return `${unsigned}.${crypto.sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

/** RFC 8291. Only the test for the RFC's own example passes a sender key and salt. */
export function encryptPayload(
   { p256dh, auth }: Pick<PushTarget, "p256dh" | "auth">,
   plaintext: Buffer,
   senderKey?: Buffer,
   salt: Buffer = crypto.randomBytes(16)
) {
   const receiver = Buffer.from(p256dh, "base64url");
   const sender = crypto.createECDH("prime256v1");
   if (senderKey) sender.setPrivateKey(senderKey);
   else sender.generateKeys();
   const senderPublic = sender.getPublicKey();
   const derive = (key: Buffer, saltValue: Buffer, info: string | Buffer, length: number) =>
      Buffer.from(crypto.hkdfSync("sha256", key, saltValue, info, length));

   const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), receiver, senderPublic]);
   const inputKey = derive(sender.computeSecret(receiver), Buffer.from(auth, "base64url"), keyInfo, 32);
   const cipher = crypto.createCipheriv(
      "aes-128-gcm",
      derive(inputKey, salt, "Content-Encoding: aes128gcm\0", 16),
      derive(inputKey, salt, "Content-Encoding: nonce\0", 12)
   );
   const recordSize = Buffer.alloc(4);
   recordSize.writeUInt32BE(RECORD_SIZE);
   return Buffer.concat([
      salt,
      recordSize,
      Buffer.from([senderPublic.length]),
      senderPublic,
      cipher.update(Buffer.concat([plaintext, Buffer.from([2])])),
      cipher.final(),
      cipher.getAuthTag(),
   ]);
}

function invalidTarget() {
   return new ApiError("This push subscription is not supported.", { code: "INVALID_REQUEST", status: 400 });
}
