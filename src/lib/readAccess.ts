import { readHandoverHash } from "../../shared/handoverLink";
import { parseSchool, readHost } from "../../shared/school";
import { isOtherPage } from "../../shared/timetableRequest";
import { readTokenClaims } from "../../shared/tokenClaims";
import type { OsirisAccess } from "../../shared/weeks";

type AccessReading =
   /** The school is null when nothing in the text names it. */
   | {
        kind: "access";
        token: string;
        school: OsirisAccess["school"] | null;
        /** It was copied from a request of OSIRIS that isn't for the timetable, so it may not open that. */
        isFromOtherPage?: true;
     }
   /** Shortened with an ellipsis, split over lines or never closed, so sending it would only look like a wrong token. */
   | { kind: "incomplete" }
   /** A request to a site that isn't a known school, so its token is none of our business. */
   | { kind: "unknown-host"; host: string }
   /** A link from a device that already has the timetable. Only the server can open its code. */
   | { kind: "handover"; code: string }
   | { kind: "none" };

/** Short enough for any real token, long enough to skip "bearer" in ordinary text. */
const MIN_TOKEN_LENGTH = 16;
const JWT = /^["']?(eyJ[\w-]+\.[\w-]+\.[\w-]*)["']?$/;
const ELLIPSIS = /…|\.{3}/;
/** In reading order: headers that name a page, the address of a request, and where a token starts. */
const REQUEST_PARTS =
   /\b(?:origin|referer)["']?\s*[:=]\s*["']?https?:\S+|(https?:\/\/[^\s"'^\\<>]+)|^host:\s*(\S+)|(\^"|\\"|\$'|=\s*"(?=Bearer)|["'`])?(?:authorization:\s*)?\bBearer(\s+)/gim;

interface Quoting {
   /** Matches up to and including the closing quote, which only counts when nothing is glued to it. */
   value: RegExp;
   unescape: (value: string) => string;
}

const CLOSED = String.raw`(?=[\s,;)}\]]|\\\s|$)`;
const keep = (value: string) => value;
/** JSON, JavaScript and bash's $'...'. Escaped letters are control characters, which no token holds, so a space stands in for them. */
const unescapeBackslashes = (value: string) =>
   value.replace(/\\(?:u([\da-f]{4})|x([\da-f]{2})|([0-7]{1,3})|(.))/gi, (_, unicode?: string, hex?: string, octal?: string, character?: string) =>
      character ? character.replace(/[a-z]/i, " ") : String.fromCharCode(octal ? parseInt(octal, 8) : parseInt(unicode ?? hex ?? "", 16))
   );

const QUOTINGS: Partial<Record<string, Quoting>> = {
   // cmd, where browsers escape for curl first and for cmd after that.
   '^"': {
      value: new RegExp(String.raw`((?:\^\\\^["\\]|\^[^"\\\s]|[^\s^"])+)\^"${CLOSED}`, "y"),
      unescape: (value) => value.replace(/\^(.)/g, "$1").replace(/\\(["\\])/g, "$1"),
   },
   // PowerShell
   '="': { value: new RegExp(String.raw`((?:\x60.|[^\s\x60"])+)"${CLOSED}`, "y"), unescape: (value) => value.replace(/`(.)/g, "$1") },
   // The older cURL (cmd) writes % as "%".
   '"': { value: new RegExp(String.raw`((?:\\.|"%"|[^\s\\"])+)"${CLOSED}`, "y"), unescape: (value) => unescapeBackslashes(value.replaceAll('"%"', "%")) },
   "$'": { value: new RegExp(String.raw`((?:\\.|[^\s\\'])+)'${CLOSED}`, "y"), unescape: unescapeBackslashes },
   "'": { value: new RegExp(String.raw`((?:'\\''|[^\s'])+)'${CLOSED}`, "y"), unescape: (value) => value.replaceAll(String.raw`'\''`, "'") },
   "`": { value: new RegExp(String.raw`([^\s\x60\\]+)\x60${CLOSED}`, "y"), unescape: keep },
   // JSON inside a JSON string
   '\\"': { value: new RegExp(String.raw`([^\s\\"]+)\\"${CLOSED}`, "y"), unescape: keep },
};
/** Without an opening quote a closing one can still follow, when only the end of a line was copied. */
const UNQUOTED = new RegExp(String.raw`([^\s"'\x60]\S*?)(?:(\^"|\\"|["'\x60])${CLOSED}|(?=\s|$))`, "y");
/** A next line that is one word, and neither the name of a header nor a link. */
const WRAPPED = /[^\S\n]*\n[^\S\n]*(?!https?:|:?(?:[A-Z]*[a-z]+\d{0,2}|[A-Z]+\d?)(?:-(?:[A-Z]*[a-z]+\d{0,2}|[A-Z]+\d?))*:?[^\S\n]*$)(?=\S*\w)\S+[^\S\n]*$/my;

/**
 * Finds the token, and the school it belongs to, in whatever was copied: a header, a bare token, or one or more requests
 * from the browser's network tab. Anything else stays on the device, because a clipboard can just as well hold a password.
 */
export function readAccess(text: string, ownHosts: readonly string[]): AccessReading {
   const bare = text.trim();
   const code = URL.canParse(bare) ? readHandoverHash(new URL(bare).hash) : null;
   if (code) return { kind: "handover", code };
   const jwt = JWT.exec(bare)?.[1];
   if (jwt) return toReading(jwt, readIssuer(jwt, ownHosts));
   if (/^["']?eyJ[\w.…\s-]+["']?$/.test(bare) && (ELLIPSIS.test(bare) || bare.includes("\n"))) return { kind: "incomplete" };

   let requestAddress: string | null = null;
   let unknownHost: string | null = null;
   let latest: AccessReading | null = null;
   let latestElsewhere: AccessReading | null = null;
   const parts = new RegExp(REQUEST_PARTS);
   for (let part = parts.exec(text); part; part = parts.exec(text)) {
      const [, address, host, quote, gap] = part;
      requestAddress = address ?? host ?? requestAddress;
      if (!gap) continue;
      const { token, end } = readToken(text, parts.lastIndex, quote, gap);
      parts.lastIndex = end;
      if (token === null) continue;
      if (requestAddress === null) return toReading(token, token && readIssuer(token, ownHosts));
      const school = parseSchool(requestAddress, ownHosts);
      // Requests are copied oldest first, and only the newest token is sure to still work.
      if (school) {
         const reading = toReading(token, school);
         if (!isOtherPage(toUrl(requestAddress))) latest = reading;
         else latestElsewhere = reading.kind === "access" ? { ...reading, isFromOtherPage: true } : reading;
      } else unknownHost ??= readHost(requestAddress) ?? requestAddress;
   }
   return latest ?? latestElsewhere ?? (unknownHost ? { kind: "unknown-host", host: unknownHost } : { kind: "none" });
}

/** Takes the address of a request or only its host. */
function toUrl(address: string) {
   return new URL(/^https?:/i.test(address) ? address : `https://${address}`);
}

/** The whole token at `start`, undefined when part of it is missing, or null when this is ordinary text. */
function readToken(text: string, start: number, quote: string | undefined, gap: string): { token: string | undefined | null; end: number } {
   const quoting = quote ? QUOTINGS[quote.replace(/^=\s+/, "=")] : undefined;
   const pattern = new RegExp(quoting?.value ?? UNQUOTED);
   pattern.lastIndex = start;
   const match = pattern.exec(text);
   const raw = match?.[1] ?? /^\S*/.exec(text.slice(start))?.[0] ?? "";
   if (/^https?:\/\//i.test(raw) || (raw.length < MIN_TOKEN_LENGTH && !ELLIPSIS.test(raw))) return { token: null, end: start };
   if (!match) return { token: undefined, end: start };

   const end = pattern.lastIndex;
   const closing = quoting ?? QUOTINGS[match[2] ?? ""];
   const token = closing ? closing.unescape(raw) : raw;
   const wrapped = new RegExp(WRAPPED);
   wrapped.lastIndex = end;
   // PowerShell writes what isn't ASCII, like the ellipsis, as $([char]8230).
   const isBroken = gap.includes("\n") || ELLIPSIS.test(token) || /[^\x21-\x7e]|\$\(\[char\]/.test(token) || (!closing && wrapped.test(text));
   return { token: isBroken ? undefined : token, end };
}

function toReading(token: string | undefined, school: OsirisAccess["school"] | null | undefined): AccessReading {
   return token ? { kind: "access", token: `Bearer ${token}`, school: school ?? null } : { kind: "incomplete" };
}

/** What can be logged about a token that didn't work, without any part of the token itself. */
export function describeToken(authorization: string) {
   const token = authorization.replace(/^Bearer /, "");
   const claims = readTokenClaims(token);
   if (!claims) return { length: token.length, isJwt: false };
   const { iss, exp } = claims;
   return {
      length: token.length,
      isJwt: true,
      issuerHost: typeof iss === "string" ? readHost(iss) : null,
      hasExpired: typeof exp === "number" ? exp * 1000 <= Date.now() : null,
   };
}

/** The shortest text that reads back as the same token and school. */
export function formatAccess({ token, school }: { token: string; school: string | null }) {
   const text = /["'`\\^]/.test(token) ? JSON.stringify(token) : token;
   return school ? `https://${school} ${text}` : text;
}

function readIssuer(token: string, ownHosts: readonly string[]) {
   const issuer = readTokenClaims(token)?.["iss"];
   // An issuer like "osiris" is a label, which would read as a short school name.
   return typeof issuer === "string" && readHost(issuer) ? parseSchool(issuer, ownHosts) : null;
}
