export type ApiErrorCode =
   | "AUTH_REQUIRED"
   | "CONFIGURATION_ERROR"
   | "HANDOVER_INVALID"
   | "INTERNAL_ERROR"
   | "INVALID_REQUEST"
   | "PAYLOAD_TOO_LARGE"
   | "SCHOOL_NOT_ALLOWED"
   | "UPSTREAM_AUTH_FAILED"
   | "UPSTREAM_INVALID_RESPONSE"
   | "UPSTREAM_NOT_FOUND"
   | "UPSTREAM_REFUSED"
   | "UPSTREAM_REQUEST_FAILED"
   | "UPSTREAM_UNAVAILABLE";

export class ApiError extends Error {
   readonly code: ApiErrorCode;
   readonly status: number;
   readonly retryable: boolean;
   readonly retryAfterMs: number;

   constructor(message: string, options: { code: ApiErrorCode; status: number; retryable?: boolean; retryAfterMs?: number; cause?: unknown }) {
      super(message, options.cause === undefined ? undefined : { cause: options.cause });
      this.name = "ApiError";
      this.code = options.code;
      this.status = options.status;
      this.retryable = options.retryable ?? false;
      this.retryAfterMs = options.retryAfterMs ?? 0;
   }
}

export function toApiError(error: unknown, fallbackMessage: string) {
   if (error instanceof ApiError) {
      return error;
   }

   return new ApiError(fallbackMessage, {
      code: "INTERNAL_ERROR",
      status: 500,
      cause: error,
   });
}
