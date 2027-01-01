import { MAX_WEEK_LIMIT, MAX_WEEK_OFFSET, MIN_OSIRIS_WEEK_OFFSET, type WeekBatch } from "../../shared/weeks.js";
import { parseWeekBatch, ResponseValidationError } from "../../shared/rosterValidation.js";
import { getCredentialContext, type Credential } from "./credentials.js";
import { ApiError } from "./errors.js";
import { fetchOsirisRosterWeeks } from "./osirisClient.js";
import { getRosterTimeZone, getRosterUrl } from "./osirisConfig.js";
import { normalizeWeeksResponse } from "./osirisRosterNormalizer.js";

export function parseWeeksRange(params: URLSearchParams) {
   const offset = parseBoundedInt(params.get("offset"), MIN_OSIRIS_WEEK_OFFSET, MIN_OSIRIS_WEEK_OFFSET, MAX_WEEK_OFFSET);
   const limit = parseBoundedInt(params.get("limit"), MAX_WEEK_LIMIT, 1, MAX_WEEK_LIMIT);
   return { offset, limit: Math.min(limit, MAX_WEEK_OFFSET - offset + 1) };
}

export async function loadWeekBatch(offset: number, limit: number, { token, school }: Pick<Credential, "token" | "school">): Promise<WeekBatch> {
   try {
      const { roster, fetchedAt } = await fetchOsirisRosterWeeks(getRosterUrl(school), offset, limit, token);
      return parseWeekBatch({
         weeks: normalizeWeeksResponse(roster, offset, limit),
         offset,
         limit,
         timeZone: getRosterTimeZone(),
         contextId: getCredentialContext({ token, school }),
         fetchedAt,
      });
   } catch (error) {
      if (error instanceof ResponseValidationError) {
         throw new ApiError("OSIRIS returned an inconsistent timetable.", { code: "UPSTREAM_INVALID_RESPONSE", status: 502, cause: error });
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
