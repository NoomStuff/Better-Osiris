export type ApiErrorCode =
   | "AUTH_REQUIRED"
   | "CONFIGURATION_ERROR"
   | "INVALID_REQUEST"
   | "PAYLOAD_TOO_LARGE"
   | "UPSTREAM_AUTH_FAILED"
   | "UPSTREAM_INVALID_RESPONSE"
   | "UPSTREAM_REQUEST_FAILED"
   | "UPSTREAM_TIMEOUT";

export class ApiError extends Error {
   readonly code: ApiErrorCode;
   readonly status: number;
   readonly retryable: boolean;
   readonly retryAfterMs: number;
   /** Upstream rejected the credential from the browser cookie: the response should clear it. */
   readonly clearCredential: boolean;

   constructor(
      message: string,
      options: { code: ApiErrorCode; status: number; retryable?: boolean; retryAfterMs?: number; cause?: unknown; clearCredential?: boolean }
   ) {
      super(message, options.cause === undefined ? undefined : { cause: options.cause });
      this.name = "ApiError";
      this.code = options.code;
      this.status = options.status;
      this.retryable = options.retryable ?? false;
      this.retryAfterMs = options.retryAfterMs ?? 0;
      this.clearCredential = options.clearCredential ?? false;
   }
}

export function toApiError(error: unknown, fallbackMessage: string) {
   if (error instanceof ApiError) {
      return error;
   }

   return new ApiError(fallbackMessage, {
      code: "UPSTREAM_REQUEST_FAILED",
      status: 500,
      cause: error,
   });
}
