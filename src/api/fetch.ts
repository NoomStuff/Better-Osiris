import { isDummyDataEnabled } from "../lib/devDummyData";

const DEFAULT_TIMEOUT_MS = 20_000;

export async function fetchWithTimeout(path: string, init: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
   // The flag has to be spelled out next to the import, or the bundler ships the dummy data to production.
   if (import.meta.env.VITE_DEV_TOOLS && isDummyDataEnabled) {
      const { dummyFetch } = await import("./dummyApi");
      return dummyFetch(path, init.method);
   }

   const controller = new AbortController();
   const callerSignal = init.signal;
   const abortForCaller = () => controller.abort(callerSignal?.reason);
   if (callerSignal?.aborted) abortForCaller();
   callerSignal?.addEventListener("abort", abortForCaller);
   const timeoutId = window.setTimeout(() => controller.abort(new DOMException("The request timed out.", "TimeoutError")), timeoutMs);

   try {
      return await fetch(path, { ...init, signal: controller.signal });
   } finally {
      window.clearTimeout(timeoutId);
      callerSignal?.removeEventListener("abort", abortForCaller);
   }
}

/** Deliberately lenient: error-handling paths may get an empty body or a proxy's HTML error page, and that must not mask the HTTP status. */
export async function tryReadJson(response: Response): Promise<unknown> {
   try {
      const body = await response.text();
      return body.trim() ? (JSON.parse(body) as unknown) : null;
   } catch {
      return null;
   }
}

export async function readJsonResponse(response: Response, requestLabel: string): Promise<unknown> {
   const body = await response.text();
   if (!body.trim()) {
      throw new Error(`${requestLabel} returned an empty response (HTTP ${response.status}). The API server may be unavailable.`);
   }

   try {
      return JSON.parse(body) as unknown;
   } catch (error) {
      throw new Error(`${requestLabel} returned invalid JSON (HTTP ${response.status}).`, { cause: error });
   }
}
