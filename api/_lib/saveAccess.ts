import { MAX_WEEK_LIMIT, type OsirisAccess, type OsirisTokenSaveResult } from "../../shared/weeks.js";
import { getTokenSettings } from "./credentials.js";
import type { ApiResult } from "./http.js";
import { getCookieSecret } from "./osirisConfig.js";
import { buildAccessCookie } from "./osirisTokenCookie.js";
import { loadWeekBatch } from "./weeksService.js";

/** Saves a token in the browser that sent the request, once OSIRIS has accepted it. */
export async function saveAccess(access: OsirisAccess): Promise<ApiResult> {
   const verifiedBatch = await loadWeekBatch(0, MAX_WEEK_LIMIT, access);
   return {
      payload: { ...getTokenSettings({ ...access, fromCookie: true }), verifiedBatch } satisfies OsirisTokenSaveResult,
      setCookie: buildAccessCookie(access, getCookieSecret()),
   };
}
