import { createHmac } from "node:crypto";
import { parseSchool } from "../../shared/school.js";
import type { OsirisTokenSettings } from "../../shared/weeks.js";
import { getCookieSecret, getDefaultOsirisToken, getDefaultSchool, getOwnHosts, getRosterTimeZone, getRosterUrl } from "./osirisConfig.js";
import { readAccessFromCookie } from "./osirisTokenCookie.js";

export interface Credential {
   token: string | null;
   /** The only host this token may be sent to. */
   school: string;
   /** The user saved this token themselves; otherwise it is the server's shared fallback, or nothing. */
   fromCookie: boolean;
}

export function resolveCredential(cookieHeader: string | undefined): Credential {
   const saved = readAccessFromCookie(cookieHeader, getCookieSecret());
   const defaultSchool = getDefaultSchool();
   if (!saved) return { token: getDefaultOsirisToken(), school: defaultSchool, fromCookie: false };
   const school = saved.school ?? defaultSchool;
   // The server can stop accepting a school, and its tokens must not go anywhere else.
   return parseSchool(school, getOwnHosts()) ? { token: saved.token, school, fromCookie: true } : { token: null, school: defaultSchool, fromCookie: false };
}

/** Opaque namespace, never a bearer credential or an unkeyed token fingerprint. */
export function getCredentialContext({ token, school }: Pick<Credential, "token" | "school">): string | null {
   if (!token) return null;
   return createHmac("sha256", getCookieSecret())
      .update(JSON.stringify(["roster-context-v1", getRosterUrl(school), getRosterTimeZone(), token]))
      .digest("base64url");
}

export function getTokenSettings(credential: Credential): OsirisTokenSettings {
   const { token, school, fromCookie } = credential;
   return {
      hasCustomToken: fromCookie,
      hasBearerToken: token !== null,
      contextId: getCredentialContext(credential),
      school,
      defaultSchool: getDefaultSchool(),
      ownHosts: getOwnHosts(),
   };
}
