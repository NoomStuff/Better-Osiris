import { parseSchool, readHost } from "../../shared/school";
import { readTokenClaims } from "../../shared/tokenClaims";
import type { OsirisAccess } from "../../shared/weeks";

type AccessReading =
   /** The school is null when nothing in the text names it. */
   | { kind: "access"; token: string; school: OsirisAccess["school"] | null }
   /** A request to a site that isn't a known school, so its token is none of our business. */
   | { kind: "unknown-host"; host: string }
   | { kind: "none" };

/** Short enough for any real token, long enough to skip "bearer" in ordinary text. */
const TOKEN = String.raw`[\w.~+/-]{16,}=*`;
const JWT = /^["']?(eyJ[\w-]+\.[\w-]+\.[\w-]*)["']?$/;
/** In reading order: headers that name a page, the address of a request, and a token. */
const REQUEST_PARTS = new RegExp(
   String.raw`\b(?:origin|referer)["']?\s*[:=]\s*["']?https?:\S+|(https?:\/\/[^\s"'^\\<>]+)|^host:\s*(\S+)|\bBearer\s+(${TOKEN})`,
   "gim"
);

/**
 * Finds the token, and the school it belongs to, in whatever was copied: a header, a bare token, or one or more requests
 * from the browser's network tab. Anything else stays on the device, because a clipboard can just as well hold a password.
 */
export function readAccess(text: string, ownHosts: readonly string[]): AccessReading {
   let requestAddress: string | null = null;
   let unknownHost: string | null = null;
   let looseToken = JWT.exec(text.trim())?.[1] ?? null;
   for (const [, address, host, token] of text.matchAll(REQUEST_PARTS)) {
      requestAddress = address ?? host ?? requestAddress;
      if (!token) continue;
      if (requestAddress === null) {
         looseToken = token;
         break;
      }
      const school = parseSchool(requestAddress, ownHosts);
      if (school) return { kind: "access", token: `Bearer ${token}`, school };
      unknownHost ??= readHost(requestAddress) ?? requestAddress;
   }
   if (looseToken) return { kind: "access", token: `Bearer ${looseToken}`, school: readIssuer(looseToken, ownHosts) };
   return unknownHost ? { kind: "unknown-host", host: unknownHost } : { kind: "none" };
}

/** The shortest text that reads back as the same token and school. */
export function formatAccess({ token, school }: { token: string; school: string | null }) {
   return school ? `https://${school} ${token}` : token;
}

function readIssuer(token: string, ownHosts: readonly string[]) {
   const issuer = readTokenClaims(token)?.["iss"];
   // An issuer like "osiris" is a label, which would read as a short school name.
   return typeof issuer === "string" && readHost(issuer) ? parseSchool(issuer, ownHosts) : null;
}
