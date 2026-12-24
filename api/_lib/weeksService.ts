import { MAX_WEEK_LIMIT, MAX_WEEK_OFFSET, MIN_OSIRIS_WEEK_OFFSET, type WeekBatch } from "../../shared/weeks.js";
import { parseWeekBatch, ResponseValidationError } from "../../shared/rosterValidation.js";
import { getCredentialContext, type Credential } from "./credentials.js";
import { ApiError } from "./errors.js";
import { fetchOsirisRosterWeeks } from "./osirisClient.js";
import { getRosterTimeZone } from "./osirisConfig.js";
import { normalizeWeeksResponse } from "./osirisRosterNormalizer.js";

export function parseWeeksRange(params: URLSearchParams) {
   const offset = parseBoundedInt(params.get("offset"), MIN_OSIRIS_WEEK_OFFSET, MIN_OSIRIS_WEEK_OFFSET, MAX_WEEK_OFFSET);
   const limit = parseBoundedInt(params.get("limit"), MAX_WEEK_LIMIT, 1, MAX_WEEK_LIMIT);
   return { offset, limit: Math.min(limit, MAX_WEEK_OFFSET - offset + 1) };
}

export async function loadWeekBatch(offset: number, limit: number, { token, fromCookie }: Credential): Promise<WeekBatch> {
   try {
      const { roster, fetchedAt } = await fetchOsirisRosterWeeks(offset, limit, token);
      return parseWeekBatch({
         weeks: normalizeWeeksResponse(roster, offset, limit),
         offset,
         limit,
         timeZone: getRosterTimeZone(),
         contextId: getCredentialContext(token),
         fetchedAt,
      });
   } catch (error) {
      if (error instanceof ResponseValidationError) {
         throw new ApiError("OSIRIS returned an inconsistent timetable.", { code: "UPSTREAM_INVALID_RESPONSE", status: 502, cause: error });
      }
      // A credential the browser stored no longer works: clear it so the client stops retrying with it.
      if (fromCookie && error instanceof ApiError && error.code === "UPSTREAM_AUTH_FAILED") {
         throw new ApiError(error.message, { code: error.code, status: error.status, cause: error, clearCredential: true });
      }
      throw error;
   }
}

function parseBoundedInt(value: string | null, fallback: number, min: number, max: number) {
   if (value === null) return fallback;

   const parsed = /^\d+$/.test(value) ? Number(value) : NaN;
   if (!(parsed >= min && parsed <= max)) {
      throw new ApiError("Roster offset or limit is outside the supported range.", { code: "INVALID_REQUEST", status: 400 });
   }
   return parsed;
}
