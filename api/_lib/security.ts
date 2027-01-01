import type { IncomingMessage, ServerResponse } from "node:http";
import { ApiError } from "./errors.js";

export const PRIVATE_RESPONSE_HEADERS = {
   "Cache-Control": "private, no-store, max-age=0",
   Pragma: "no-cache",
   Vary: "Cookie",
} as const;

/** vercel.json sends the same headers on Vercel, and security.test.ts keeps the two equal. */
export const SECURITY_HEADERS = {
   "Content-Security-Policy": [
      "default-src 'self'",
      "base-uri 'self'",
      "connect-src 'self'",
      "font-src 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data:",
      "object-src 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
   ].join("; "),
   "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
   "Referrer-Policy": "no-referrer",
   "X-Content-Type-Options": "nosniff",
} as const;

export const HTTPS_ONLY_HEADERS = { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } as const;

export function applyPrivateResponseHeaders(res: ServerResponse) {
   Object.entries(PRIVATE_RESPONSE_HEADERS).forEach(([name, value]) => res.setHeader(name, value));
}

/** Lets requests without an origin through, which is how scripts outside a browser call the API. */
export function assertSameOrigin(req: IncomingMessage) {
   if (req.headers.origin) requireSameOrigin(req);
}

/** The address this request was sent to. */
export function getRequestOrigin(req: IncomingMessage) {
   const address = `${getFirstHeaderValue(req.headers["x-forwarded-proto"]) ?? "http"}://${req.headers.host ?? ""}`;
   if (!URL.canParse(address)) throw invalidOriginError();
   return new URL(address).origin;
}

/** Returns the address the app was opened on. */
export function requireSameOrigin(req: IncomingMessage) {
   const { origin } = req.headers;
   if (!origin) {
      throw invalidOriginError();
   }

   const expectedOrigin = getRequestOrigin(req);
   try {
      if (new URL(origin).origin === expectedOrigin) {
         return expectedOrigin;
      }
   } catch {
      // Invalid origins are rejected below.
   }

   throw invalidOriginError();
}

function getFirstHeaderValue(value: string | string[] | undefined) {
   const firstValue = Array.isArray(value) ? value[0] : value;
   return firstValue?.split(",")[0]?.trim();
}

function invalidOriginError() {
   return new ApiError("The request origin is not allowed.", {
      code: "INVALID_REQUEST",
      status: 403,
   });
}
