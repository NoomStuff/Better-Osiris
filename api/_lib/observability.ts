import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiError } from "./errors.js";

const OWN_FRAME = /^\s+at .*?\/((?:api|shared)\/[\w./-]+\.[jt]s:\d+):\d+\)?$/;
const MAX_FRAMES = 4;
const errors = new WeakMap<ServerResponse, ApiError>();

export function noteError(res: ServerResponse, error: ApiError) {
   errors.set(res, error);
}

/** Names an unexpected error and where in our own code it came from. Its message can hold private data, so that stays out. */
export function describeUnexpectedError(error: unknown) {
   if (!(error instanceof Error)) return { name: typeof error, at: [] };
   const { code } = error as NodeJS.ErrnoException;
   const frames = (error.stack ?? "").split(error.message).join("").split("\n");
   return {
      name: error.constructor.name,
      // Node's own constants, such as ERR_INVALID_CHAR.
      ...(typeof code === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(code) ? { reason: code } : {}),
      at: frames.flatMap((frame) => OWN_FRAME.exec(frame)?.[1] ?? []).slice(0, MAX_FRAMES),
   };
}

/** Deliberately excludes query strings, headers, request bodies, payloads and error messages. */
export function observeApiRequest(req: IncomingMessage, res: ServerResponse, route: string) {
   const requestId = randomUUID();
   const started = performance.now();
   res.setHeader("X-Request-ID", requestId);
   res.once("finish", () => {
      if (res.statusCode < 400) return;
      const error = errors.get(res);
      const durationMs = Math.round(performance.now() - started);
      const unexpected = error?.code === "INTERNAL_ERROR" ? describeUnexpectedError(error.cause) : undefined;
      console.warn(JSON.stringify({ requestId, route, method: req.method, status: res.statusCode, code: error?.code, durationMs, unexpected }));
   });
}
