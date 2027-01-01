import crypto from "node:crypto";
import { readRetryAfter } from "../../shared/retryAfter.js";
import { ApiError } from "./errors.js";
import { parseOsirisRosterResponse, type OsirisRosterResponse } from "./osirisSchema.js";

const WEEK_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 100;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

interface FetchedRoster {
   roster: OsirisRosterResponse;
   /** When OSIRIS answered, which a cache hit must keep reporting. */
   fetchedAt: number;
}

const weekCache = new Map<string, FetchedRoster>();
const inFlightRequests = new Map<string, Promise<FetchedRoster>>();

export function clearOsirisRosterCache() {
   weekCache.clear();
   inFlightRequests.clear();
}

export async function fetchOsirisRosterWeeks(rosterUrl: string, offset: number, limit: number, token: string | null): Promise<FetchedRoster> {
   if (!token) {
      throw new ApiError("No bearer token is set.", {
         code: "AUTH_REQUIRED",
         status: 401,
      });
   }

   const cacheKey = `${rosterUrl}:${hashToken(token)}:${offset}:${limit}`;
   const cached = weekCache.get(cacheKey);
   if (cached && !isExpired(cached)) return cached;

   const inFlight = inFlightRequests.get(cacheKey);
   if (inFlight) return inFlight;

   const request = requestRoster(rosterUrl, offset, limit, token)
      .then((roster) => {
         const fetched = { roster, fetchedAt: Date.now() };
         // A cleared cache must stay empty even if an older request finishes later.
         if (inFlightRequests.get(cacheKey) === request) {
            weekCache.delete(cacheKey);
            weekCache.set(cacheKey, fetched);
            trimWeekCache();
         }
         return fetched;
      })
      .finally(() => {
         if (inFlightRequests.get(cacheKey) === request) inFlightRequests.delete(cacheKey);
      });

   inFlightRequests.set(cacheKey, request);
   return request;
}

async function requestRoster(rosterUrl: string, offset: number, limit: number, token: string): Promise<OsirisRosterResponse> {
   const searchParams = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
   });

   const { response, redirected } = await fetchFromHost(`${rosterUrl}?${searchParams.toString()}`, token).catch((error: unknown) => {
      if (error instanceof Error && (error.cause as { code?: unknown } | undefined)?.code === "ENOTFOUND") {
         throw new ApiError("There is no OSIRIS at this address.", { code: "UPSTREAM_NOT_FOUND", status: 502, retryable: true, cause: error });
      }
      const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new ApiError(isTimeout ? "OSIRIS took too long to respond." : "OSIRIS could not be reached.", {
         code: "UPSTREAM_UNAVAILABLE",
         status: 502,
         retryable: true,
         cause: error,
      });
   });

   if (!response.ok || !isJson(response)) throw toResponseError(response, redirected, await readErrorCode(response));
   return parseOsirisRosterResponse(await readLimitedJson(response));
}

/**
 * Follows redirects by hand, so the token never reaches another host. One that leaves the host is returned as it is.
 * A host like Vercel freezes the server between requests, and a connection that died meanwhile fails the next one, so none is kept.
 */
async function fetchFromHost(address: string, token: string) {
   const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
   const headers = { Authorization: token, Accept: "application/json", Connection: "close" };
   const { origin } = new URL(address);
   for (let url = address, redirects = 0; ; redirects += 1) {
      const response = await fetch(url, { headers, redirect: "manual", signal });
      const location = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
      const target = location !== null && URL.canParse(location, url) ? new URL(location, url) : null;
      if (target?.origin !== origin || redirects === MAX_REDIRECTS) return { response, redirected: redirects > 0 || location !== null };
      await response.body?.cancel();
      url = target.href;
   }
}

/** OSIRIS's own name for the problem. Anything but a short code could hold private data, so it stays out. */
async function readErrorCode(response: Response) {
   const challenge = /\berror="?([a-z_]{1,32})(?=["\s,]|$)/.exec(response.headers.get("www-authenticate") ?? "")?.[1];
   if (challenge || !isJson(response)) return challenge ?? null;
   const body = (await readLimitedJson(response).catch(() => null)) as { error?: unknown } | null;
   return typeof body?.error === "string" && /^[a-z_]{1,32}$/.test(body.error) ? body.error : null;
}

/**
 * Gateways also answer 401 and 403, or redirect to a login page, while OSIRIS is down.
 * Only a 401 from the API itself counts as a rejected token: one in JSON, or one that names the token as invalid.
 */
function toResponseError(response: Response, redirected: boolean, errorCode: string | null) {
   const { status, headers } = response;
   const message = `OSIRIS answered ${status}${isJson(response) ? "" : " without JSON"}${redirected ? " after a redirect" : ""}${errorCode ? ` (${errorCode})` : ""}.`;

   if (status < 500) {
      const namesInvalidToken = headers.get("www-authenticate")?.includes("invalid_token") === true;
      if (status === 401 && !redirected && (isJson(response) || namesInvalidToken)) {
         return new ApiError(message, { code: "UPSTREAM_AUTH_FAILED", status: 401 });
      }
      if (status === 404 && !redirected) return new ApiError(message, { code: "UPSTREAM_NOT_FOUND", status: 502 });
      if (status === 401 || status === 403 || redirected) return new ApiError(message, { code: "UPSTREAM_REFUSED", status: 502 });
   }

   return new ApiError(message, {
      code: status >= 500 || response.ok ? "UPSTREAM_UNAVAILABLE" : "UPSTREAM_REQUEST_FAILED",
      status: 502,
      retryable: status >= 500 || response.ok || status === 408 || status === 429,
      retryAfterMs: readRetryAfter(headers.get("Retry-After")),
   });
}

/** Also covers `application/problem+json`. */
function isJson(response: Response) {
   return /^application\/([\w.-]+\+)?json\b/i.test(response.headers.get("content-type") ?? "");
}

async function readLimitedJson(response: Response) {
   const declaredLength = Number(response.headers.get("content-length"));
   if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
      throw responseTooLargeError();
   }

   const reader = response.body?.getReader();
   if (!reader) {
      throw new ApiError("OSIRIS returned an empty roster response.", {
         code: "UPSTREAM_INVALID_RESPONSE",
         status: 502,
      });
   }

   const chunks: Uint8Array[] = [];
   let byteLength = 0;
   for (;;) {
      let result: Awaited<ReturnType<typeof reader.read>>;
      try {
         result = await reader.read();
      } catch (error) {
         throw new ApiError("OSIRIS disconnected while sending roster data.", {
            code: "UPSTREAM_UNAVAILABLE",
            status: 502,
            retryable: true,
            cause: error,
         });
      }

      const { done, value } = result;
      if (done) {
         break;
      }
      byteLength += value.byteLength;
      if (byteLength > MAX_RESPONSE_BYTES) {
         await reader.cancel();
         throw responseTooLargeError();
      }
      chunks.push(value);
   }

   const body = Buffer.concat(chunks).toString("utf8");
   try {
      return JSON.parse(body) as unknown;
   } catch {
      throw new ApiError("OSIRIS returned malformed JSON.", {
         code: "UPSTREAM_INVALID_RESPONSE",
         status: 502,
      });
   }
}

function responseTooLargeError() {
   return new ApiError("OSIRIS returned an unexpectedly large roster response.", {
      code: "UPSTREAM_INVALID_RESPONSE",
      status: 502,
   });
}

function isExpired({ fetchedAt }: FetchedRoster) {
   return fetchedAt + WEEK_CACHE_TTL_MS <= Date.now();
}

/** Entries sit in fetch order, so the oldest come first. */
function trimWeekCache() {
   for (const [key, entry] of weekCache) {
      if (weekCache.size <= MAX_CACHE_ENTRIES && !isExpired(entry)) break;
      weekCache.delete(key);
   }
}

function hashToken(token: string): string {
   return crypto.createHash("sha256").update(token).digest("base64url").slice(0, 24);
}
