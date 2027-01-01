import type { IncomingMessage } from "node:http";
import { getTokenSettings, resolveCredential } from "../_lib/credentials.js";
import { createApiHandler, readJsonBody } from "../_lib/http.js";
import { getCookieSecret, normalizeBearerToken, resolveSchool } from "../_lib/osirisConfig.js";
import { buildAccessCookie, buildClearTokenCookie } from "../_lib/osirisTokenCookie.js";
import { enforceRateLimit, enforceTokenRateLimit } from "../_lib/rateLimit.js";
import { assertSameOrigin } from "../_lib/security.js";
import { loadWeekBatch } from "../_lib/weeksService.js";
import { MAX_WEEK_LIMIT, type OsirisTokenSaveResult } from "../../shared/weeks.js";

export default createApiHandler("/api/settings/osiris-token", "The token settings request could not be completed.", {
   GET: (req) => {
      enforceRateLimit(req, "token-settings-read", 120, 60_000);
      return { payload: getTokenSettings(resolveCredential(req.headers.cookie)) };
   },
   PUT: async (req) => {
      assertTokenMutationAllowed(req);
      const body = (await readJsonBody(req)) as { token?: unknown; school?: unknown } | null;
      const access = { token: normalizeBearerToken(body?.token), school: resolveSchool(body?.school) };
      const verifiedBatch = await loadWeekBatch(0, MAX_WEEK_LIMIT, access);
      return {
         payload: { ...getTokenSettings({ ...access, fromCookie: true }), verifiedBatch } satisfies OsirisTokenSaveResult,
         setCookie: buildAccessCookie(access, getCookieSecret()),
      };
   },
   DELETE: (req) => {
      assertTokenMutationAllowed(req);
      return { payload: getTokenSettings(resolveCredential(undefined)), setCookie: buildClearTokenCookie() };
   },
});

function assertTokenMutationAllowed(req: IncomingMessage) {
   assertSameOrigin(req);
   enforceTokenRateLimit(req, resolveCredential(req.headers.cookie));
}
