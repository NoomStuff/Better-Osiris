import { MAX_WEEK_LIMIT, type Handover, type OsirisAccess, type OsirisTokenSettings, type OsirisTokenSaveResult } from "../../shared/weeks";
import { parseApiErrorPayload, parseHandover, parseOsirisTokenSettings, parseWeekBatch } from "../../shared/rosterValidation";
import { fetchWithTimeout, readJsonResponse } from "./fetch";

export type { OsirisTokenSettings } from "../../shared/weeks";

export async function fetchOsirisTokenSettings(): Promise<OsirisTokenSettings> {
   const response = await fetchWithTimeout("/api/settings/osiris-token");
   return parseSettingsResponse(response);
}

export async function saveOsirisToken(access: OsirisAccess): Promise<OsirisTokenSaveResult> {
   const result = await parseSaveResponse(await sendJson("/api/settings/osiris-token", access));
   if (result.school !== access.school) throw new Error("The token was saved for another school.");
   return result;
}

/** Seals the timetable of this device in a link for another one. */
export async function createHandover(): Promise<Handover> {
   return parseHandover(await readSettingsPayload(await fetchWithTimeout("/api/settings/handover", { method: "POST" })));
}

/** Opens a link from another device, which saves its timetable on this one. */
export async function redeemHandover(code: string): Promise<OsirisTokenSaveResult> {
   return parseSaveResponse(await sendJson("/api/settings/handover", { code }));
}

async function sendJson(path: string, body: unknown) {
   try {
      return await fetchWithTimeout(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
   } catch (error) {
      throw new OsirisTokenSettingsError(error instanceof Error ? error.message : "The request failed.", 0, "NO_CONNECTION", true);
   }
}

async function parseSaveResponse(response: Response): Promise<OsirisTokenSaveResult> {
   const payload = await readSettingsPayload(response);
   const settings = parseOsirisTokenSettings(payload);
   const verifiedBatch = parseWeekBatch((payload as Record<string, unknown>)["verifiedBatch"]);
   if (verifiedBatch.contextId !== settings.contextId || verifiedBatch.offset !== 0 || verifiedBatch.limit !== MAX_WEEK_LIMIT) {
      throw new Error("The verified timetable does not match the saved token.");
   }
   return { ...settings, verifiedBatch };
}

export async function clearOsirisToken(): Promise<OsirisTokenSettings> {
   const response = await fetchWithTimeout("/api/settings/osiris-token", {
      method: "DELETE",
   });

   return parseSettingsResponse(response);
}

async function parseSettingsResponse(response: Response): Promise<OsirisTokenSettings> {
   return parseOsirisTokenSettings(await readSettingsPayload(response));
}

async function readSettingsPayload(response: Response): Promise<unknown> {
   const payload = await readJsonResponse(response, "Settings API");

   if (!response.ok) {
      const errorPayload = parseApiErrorPayload(payload);
      throw new OsirisTokenSettingsError(
         errorPayload?.error ?? `Settings request failed with HTTP ${response.status}.`,
         response.status,
         errorPayload?.code ?? null,
         errorPayload?.retryable ?? false
      );
   }

   return payload;
}

export class OsirisTokenSettingsError extends Error {
   readonly status: number;
   readonly code: string | null;
   readonly retryable: boolean;

   constructor(message: string, status: number, code: string | null, retryable: boolean) {
      super(message);
      this.name = "OsirisTokenSettingsError";
      this.status = status;
      this.code = code;
      this.retryable = retryable;
   }

   get isSchoolUnknown() {
      return this.code === "SCHOOL_NOT_ALLOWED" || this.code === "UPSTREAM_NOT_FOUND";
   }

   get isTokenRejected() {
      return (this.status === 400 && !this.isSchoolUnknown) || this.status === 401 || this.code === "AUTH_REQUIRED";
   }
}
