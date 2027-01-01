import type { IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import { ApiError } from "./errors.js";
import { getCredentialContext, type Credential } from "./credentials.js";
import { getEnvValue } from "./osirisConfig.js";

interface RateLimitEntry {
   count: number;
   resetAt: number;
}

const MAX_TRACKED_CLIENTS = 2_000;
const entries = new Map<string, RateLimitEntry>();

export function enforceRateLimit(req: IncomingMessage, bucket: string, limit: number, windowMs: number, identity?: string) {
   const now = Date.now();
   const key = `${bucket}:${identity ?? getClientAddress(req)}`;
   const current = entries.get(key);

   if (!current || current.resetAt <= now) {
      entries.delete(key);
      entries.set(key, { count: 1, resetAt: now + windowMs });
      trimEntries(now);
      return;
   }

   current.count += 1;
   if (current.count > limit) {
      throw new ApiError("Too many requests. Try again later.", {
         code: "INVALID_REQUEST",
         status: 429,
         retryable: true,
         retryAfterMs: current.resetAt - now,
      });
   }
}

export function clearRateLimitEntries() {
   entries.clear();
}

function getClientAddress(req: IncomingMessage) {
   // Vercel takes the socket away once the body has been read.
   const remoteAddress = (req.socket as Socket | null | undefined)?.remoteAddress;

   if (!trustsForwardedAddresses()) {
      return remoteAddress ?? "unknown";
   }

   const forwarded = req.headers["x-forwarded-for"];
   const forwardedValues = (Array.isArray(forwarded) ? forwarded : [forwarded])
      .flatMap((value) => value?.split(",") ?? [])
      .map((value) => value.trim())
      .filter(Boolean);

   // Read from the proxy end of the chain so caller-supplied leftmost values
   // cannot rotate the key when one trusted reverse proxy appends the client IP.
   return forwardedValues.at(-1) ?? remoteAddress ?? "unknown";
}

function trustsForwardedAddresses() {
   const isVercel = getEnvValue("VERCEL") === "1" || Boolean(getEnvValue("VERCEL_ENV"));
   return isVercel || getEnvValue("TRUST_PROXY") === "true";
}

function trimEntries(now: number) {
   entries.forEach((entry, key) => {
      if (entry.resetAt <= now) {
         entries.delete(key);
      }
   });

   while (entries.size > MAX_TRACKED_CLIENTS) {
      const oldestKey = entries.keys().next().value;
      if (!oldestKey) {
         break;
      }
      entries.delete(oldestKey);
   }
}

/** A shared school address gets an abuse ceiling; each credential has its own normal allowance. */
export function enforceRosterRateLimit(req: IncomingMessage, credential: Credential) {
   enforceRateLimit(req, "roster-ip", 6000, 60_000);
   const context = getCredentialContext(credential);
   if (context) enforceRateLimit(req, "roster-session", 120, 60_000, context);
}

export function enforceTokenRateLimit(req: IncomingMessage, credential: Pick<Credential, "token" | "school">) {
   enforceRateLimit(req, "token-mutation-ip", 1000, 15 * 60_000);
   const context = getCredentialContext(credential);
   // Anonymous callers have no per-credential bucket, and every mutation validates their token
   // against live OSIRIS; without a tighter bucket the shared address cap is the only brake.
   if (context) enforceRateLimit(req, "token-mutation-session", 20, 15 * 60_000, context);
   else enforceRateLimit(req, "token-mutation-anonymous", 20, 15 * 60_000);
}

/** Codes are checked before OSIRIS hears about them, so guesses only need an abuse ceiling. */
export function enforceHandoverRateLimit(req: IncomingMessage) {
   enforceRateLimit(req, "handover-ip", 300, 15 * 60_000);
}
