import type { IncomingMessage, ServerResponse } from "node:http";
import { ApiError, toApiError } from "./errors.js";
import { observeApiRequest } from "./observability.js";
import { buildClearTokenCookie } from "./osirisTokenCookie.js";
import { applyPrivateResponseHeaders } from "./security.js";

const MAX_JSON_BODY_BYTES = 8 * 1024;

type ApiMethod = "GET" | "PUT" | "DELETE";

interface ApiResult {
   payload: unknown;
   setCookie?: string;
}

/** One endpoint for both hosts: Vercel runs it as a function, server.ts mounts it in Express. */
export function createApiHandler(
   route: string,
   fallbackMessage: string,
   methods: Partial<Record<ApiMethod, (req: IncomingMessage) => ApiResult | Promise<ApiResult>>>
) {
   return async function handler(req: IncomingMessage, res: ServerResponse) {
      observeApiRequest(req, res, route);
      try {
         const run = methods[req.method as ApiMethod];
         if (!run) {
            res.setHeader("Allow", Object.keys(methods).join(", "));
            throw new ApiError("Method not allowed.", { code: "INVALID_REQUEST", status: 405 });
         }
         const { payload, setCookie } = await run(req);
         if (setCookie) res.setHeader("Set-Cookie", setCookie);
         sendJson(res, 200, payload);
      } catch (error) {
         sendError(res, toApiError(error, fallbackMessage));
      }
   };
}

export function handleUnknownApiRoute(req: IncomingMessage, res: ServerResponse) {
   observeApiRequest(req, res, "/api/unknown");
   sendError(res, new ApiError("API route not found.", { code: "INVALID_REQUEST", status: 404 }));
}

function sendError(res: ServerResponse, error: ApiError) {
   if (error.retryAfterMs > 0) res.setHeader("Retry-After", String(Math.ceil(error.retryAfterMs / 1000)));
   if (error.clearCredential) res.setHeader("Set-Cookie", buildClearTokenCookie());
   sendJson(res, error.status, { error: error.message, code: error.code, retryable: error.retryable });
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
   res.statusCode = status;
   applyPrivateResponseHeaders(res);
   res.setHeader("Content-Type", "application/json");
   res.end(JSON.stringify(payload));
}

export async function readJsonBody(req: IncomingMessage): Promise<unknown> {
   const chunks: Buffer[] = [];
   let byteLength = 0;

   for await (const chunk of req as AsyncIterable<Buffer>) {
      byteLength += chunk.byteLength;
      if (byteLength > MAX_JSON_BODY_BYTES) {
         throw new ApiError("The request body is too large.", { code: "PAYLOAD_TOO_LARGE", status: 413 });
      }
      chunks.push(chunk);
   }

   try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
   } catch {
      throw new ApiError("The request body must be valid JSON.", { code: "INVALID_REQUEST", status: 400 });
   }
}
