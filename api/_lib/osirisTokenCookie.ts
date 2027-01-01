import crypto from "node:crypto";
import type { OsirisAccess } from "../../shared/weeks.js";
import { decrypt, encrypt } from "./encryption.js";
import { isProduction } from "./osirisConfig.js";

const COOKIE_NAME = "osiris_bearer";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
/** Holds only a token, from before a school could be chosen. Those belong to the default school. */
const TOKEN_PREFIX = "v1";
const ACCESS_PREFIX = "v2";

export function buildAccessCookie({ token, school }: OsirisAccess, secret: string) {
   const parts = encrypt(JSON.stringify({ token, school }), getEncryptionKey(secret)).map((part) => part.toString("base64url"));
   return serializeCookie([ACCESS_PREFIX, ...parts].join("."), `Max-Age=${COOKIE_MAX_AGE_SECONDS}`);
}

export function buildClearTokenCookie() {
   return serializeCookie("", "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT");
}

function serializeCookie(value: string, ...lifetime: string[]) {
   return [`${COOKIE_NAME}=${value}`, ...lifetime, "Path=/", "SameSite=lax", "HttpOnly", ...(isProduction() ? ["Secure"] : [])].join("; ");
}

export function readAccessFromCookie(cookieHeader: string | undefined, secret: string): { token: string; school: string | null } | null {
   const value = cookieHeader
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${COOKIE_NAME}=`))
      ?.slice(COOKIE_NAME.length + 1);
   const [prefix, iv, tag, encrypted] = value?.split(".") ?? [];
   if ((prefix !== TOKEN_PREFIX && prefix !== ACCESS_PREFIX) || !iv || !tag || !encrypted) return null;
   const content = decrypt(
      Buffer.from(iv, "base64url"),
      Buffer.from(tag, "base64url"),
      Buffer.from(encrypted, "base64url"),
      getEncryptionKey(secret)
   )?.toString();
   if (content === undefined) return null;
   return prefix === TOKEN_PREFIX ? { token: content, school: null } : (JSON.parse(content) as OsirisAccess);
}

function getEncryptionKey(secret: string): Buffer {
   return crypto.createHash("sha256").update(secret).digest();
}
