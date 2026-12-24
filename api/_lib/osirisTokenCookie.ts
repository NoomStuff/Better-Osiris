import crypto from "node:crypto";
import { isProduction } from "./osirisConfig.js";

const COOKIE_NAME = "osiris_bearer";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const TOKEN_PREFIX = "v1";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function buildTokenCookie(token: string, secret: string) {
   return serializeCookie(encryptToken(token, secret), `Max-Age=${COOKIE_MAX_AGE_SECONDS}`);
}

export function buildClearTokenCookie() {
   return serializeCookie("", "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT");
}

function serializeCookie(value: string, ...lifetime: string[]) {
   return [`${COOKIE_NAME}=${value}`, ...lifetime, "Path=/", "SameSite=lax", "HttpOnly", ...(isProduction() ? ["Secure"] : [])].join("; ");
}

export function readOsirisTokenFromCookie(cookieHeader: string | undefined, secret: string): string | null {
   const value = cookieHeader
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${COOKIE_NAME}=`))
      ?.slice(COOKIE_NAME.length + 1);
   return value ? decryptToken(value, secret) : null;
}

function encryptToken(token: string, secret: string) {
   const iv = crypto.randomBytes(IV_LENGTH);
   const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(secret), iv);
   const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
   return [TOKEN_PREFIX, ...[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url"))].join(".");
}

function decryptToken(value: string, secret: string) {
   const [prefix, ivValue, tagValue, encryptedValue] = value.split(".");
   if (prefix !== TOKEN_PREFIX || !ivValue || !tagValue || !encryptedValue) return null;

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
