import { createHmac } from "node:crypto";
import type { OsirisTokenSettings } from "../../shared/weeks.js";
import { getCookieSecret, getDefaultOsirisToken, getOsirisRosterUrl, getRosterTimeZone } from "./osirisConfig.js";
import { readOsirisTokenFromCookie } from "./osirisTokenCookie.js";

export interface Credential {
   token: string | null;
   /** The user saved this token themselves; otherwise it is the server's shared fallback, or nothing. */
   fromCookie: boolean;
}

export function resolveCredential(cookieHeader: string | undefined): Credential {
   const cookieToken = readOsirisTokenFromCookie(cookieHeader, getCookieSecret());
   return cookieToken ? { token: cookieToken, fromCookie: true } : { token: getDefaultOsirisToken(), fromCookie: false };
}

/** Opaque namespace, never a bearer credential or an unkeyed token fingerprint. */
export function getCredentialContext(token: string | null): string | null {
   if (!token) return null;
   return createHmac("sha256", getCookieSecret())
      .update(JSON.stringify(["roster-context-v1", getOsirisRosterUrl(), getRosterTimeZone(), token]))
      .digest("base64url");
}

export function getTokenSettings({ token, fromCookie }: Credential): OsirisTokenSettings {
   return { hasCustomToken: fromCookie, hasBearerToken: token !== null, contextId: getCredentialContext(token) };
}
