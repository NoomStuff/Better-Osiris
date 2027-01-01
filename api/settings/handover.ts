import encodeQR from "qr";
import { getHandoverLink } from "../../shared/handoverLink.js";
import type { Handover } from "../../shared/weeks.js";
import { resolveCredential } from "../_lib/credentials.js";
import { ApiError } from "../_lib/errors.js";
import { createHandoverCode, HANDOVER_LIFETIME_MS, openHandoverCode } from "../_lib/handover.js";
import { createApiHandler, readJsonBody } from "../_lib/http.js";
import { getCookieSecret, resolveSchool } from "../_lib/osirisConfig.js";
import { enforceHandoverRateLimit, enforceTokenRateLimit } from "../_lib/rateLimit.js";
import { saveAccess } from "../_lib/saveAccess.js";
import { requireSameOrigin } from "../_lib/security.js";

/** POST seals the timetable of this device in a link, and PUT opens such a link on another device. Neither shows the token. */
export default createApiHandler("/api/settings/handover", "The timetable could not be moved.", {
   POST: (req) => {
      const origin = requireSameOrigin(req);
      const { token, school, fromCookie } = resolveCredential(req.headers.cookie);
      enforceTokenRateLimit(req, { token, school });
      // The shared fallback token isn't the user's to pass on.
      if (!token || !fromCookie) throw new ApiError("There is no saved token to move.", { code: "AUTH_REQUIRED", status: 401 });
      const link = getHandoverLink(origin, createHandoverCode({ token, school }, getCookieSecret()));
      return { payload: { link, image: encodeQR(link, "svg", { ecc: "low", border: 4 }), expiresInMs: HANDOVER_LIFETIME_MS } satisfies Handover };
   },
   PUT: async (req) => {
      requireSameOrigin(req);
      enforceHandoverRateLimit(req);
      const body = (await readJsonBody(req)) as { code?: unknown } | null;
      const { token, school } = openHandoverCode(body?.code, getCookieSecret());
      const access = { token, school: resolveSchool(school) };
      enforceTokenRateLimit(req, access);
      return saveAccess(access);
   },
});
