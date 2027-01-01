import crypto from "node:crypto";
import type { OsirisAccess } from "../../shared/weeks.js";
import { isProduction } from "./osirisConfig.js";

const COOKIE_NAME = "osiris_bearer";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
/** Holds only a token, from before a school could be chosen. Those belong to the default school. */
const TOKEN_PREFIX = "v1";
const ACCESS_PREFIX = "v2";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function buildAccessCookie({ token, school }: OsirisAccess, secret: string) {
   return serializeCookie(`${ACCESS_PREFIX}.${encrypt(JSON.stringify({ token, school }), secret)}`, `Max-Age=${COOKIE_MAX_AGE_SECONDS}`);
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
   const [prefix, ...parts] = value?.split(".") ?? [];
   if (prefix !== TOKEN_PREFIX && prefix !== ACCESS_PREFIX) return null;
   const content = decrypt(parts, secret);
   if (content === null) return null;
   return prefix === TOKEN_PREFIX ? { token: content, school: null } : (JSON.parse(content) as OsirisAccess);
}

function encrypt(content: string, secret: string) {
   const iv = crypto.randomBytes(IV_LENGTH);
   const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(secret), iv);
   const encrypted = Buffer.concat([cipher.update(content, "utf8"), cipher.final()]);
   return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

function decrypt([ivValue, tagValue, encryptedValue]: string[], secret: string) {
   if (!ivValue || !tagValue || !encryptedValue) return null;

   const iv = Buffer.from(ivValue, "base64url");
   const tag = Buffer.from(tagValue, "base64url");
   if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) return null;

   try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(secret), iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(Buffer.from(encryptedValue, "base64url")), decipher.final()]).toString("utf8");
   } catch {
      return null;
   }
}

function getEncryptionKey(secret: string): Buffer {
   return crypto.createHash("sha256").update(secret).digest();
}
