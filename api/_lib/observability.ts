import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiErrorCode } from "./errors.js";

const errorCodes = new WeakMap<ServerResponse, ApiErrorCode>();

export function noteErrorCode(res: ServerResponse, code: ApiErrorCode) {
   errorCodes.set(res, code);
}

/** Deliberately excludes query strings, headers, request bodies, payloads and error messages. */
export function observeApiRequest(req: IncomingMessage, res: ServerResponse, route: string) {
   const requestId = randomUUID();
   const started = performance.now();
   res.setHeader("X-Request-ID", requestId);
   res.once("finish", () => {
      if (res.statusCode < 400) return;
      const code = errorCodes.get(res);
      const durationMs = Math.round(performance.now() - started);
      console.warn(JSON.stringify({ requestId, route, method: req.method, status: res.statusCode, code, durationMs }));
   });
}
