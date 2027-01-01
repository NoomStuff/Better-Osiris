import { ApiError } from "./errors.js";
import { getEnvValue } from "./osirisConfig.js";

const EU_URL = "https://qstash-eu-central-1.upstash.io";

export interface ScheduledMessage {
   url: string;
   /** In milliseconds. */
   notBefore: number;
   /** Messages with the same label are replaced and cancelled together. */
   label: string;
   body: unknown;
   /**
    * QStash drops a second message with the same ID for 10 minutes, even when the first one was cancelled.
    * So only a message that is never planned again after a cancel can have one.
    */
   deduplicationId?: string;
}

export const isSchedulerConfigured = () => getEnvValue("QSTASH_TOKEN") !== undefined;

/** Returns when QStash created the first message, on its own clock. */
export async function publishMessages(messages: readonly ScheduledMessage[]) {
   const batch = messages.map(({ url, notBefore, label, body, deduplicationId }) => ({
      destination: url,
      headers: {
         "Content-Type": "application/json",
         "Upstash-Not-Before": String(Math.floor(notBefore / 1000)),
         "Upstash-Label": label,
         "Upstash-Retries": "2",
         "Upstash-Redact-Fields": "body",
         ...(deduplicationId ? { "Upstash-Deduplication-Id": deduplicationId } : {}),
      },
      body: JSON.stringify(body),
   }));
   const published = (await callQstash("POST", "/v2/batch", batch)) as { messageId?: string }[];
   if (published.length !== batch.length || !published.every(({ messageId }) => messageId)) throw schedulerError();
   return published[0]?.messageId ?? "";
}

/** Publishes first and cleans up after, so a failed call can leave a wake-up too many but never none. */
export async function replaceMessages(label: string, messages: readonly ScheduledMessage[]) {
   const firstId = await publishMessages(messages);
   try {
      // By its own creation time the last of two overlapping plans always wins, whichever of them cleans up first.
      const { createdAt } = (await callQstash("GET", `/v2/messages/${firstId}`)) as { createdAt: number };
      await cancelMessages(label, createdAt - 1);
   } catch {
      console.warn(JSON.stringify({ event: "old-wake-ups-kept" }));
   }
}

/** Cancels what was created up to `until`, or everything. */
export async function cancelMessages(label: string, until?: number) {
   const filter = new URLSearchParams({ label, ...(until === undefined ? {} : { toDate: String(until), async: "true" }) });
   await callQstash("DELETE", `/v2/messages?${filter.toString()}`);
}

async function callQstash(method: string, path: string, body?: unknown): Promise<unknown> {
   const token = getEnvValue("QSTASH_TOKEN");
   if (!token) throw new ApiError("QSTASH_TOKEN is not set.", { code: "CONFIGURATION_ERROR", status: 501 });
   const url = (getEnvValue("QSTASH_URL") ?? EU_URL).replace(/\/+$/, "") + path;
   const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
   });
   if (!response.ok) {
      // A token from the other region shows up here as a 401.
      console.warn(JSON.stringify({ event: "qstash-refused", method, status: response.status }));
      throw schedulerError();
   }
   return response.json();
}

function schedulerError() {
   return new ApiError("The class alerts could not be planned.", { code: "UPSTREAM_REQUEST_FAILED", status: 502, retryable: true });
}
