import { createApiHandler } from "../_lib/http.js";
import { enforceRosterRateLimit } from "../_lib/rateLimit.js";
import { loadWeekBatch, parseWeeksRange } from "../_lib/weeksService.js";
import { resolveCredential } from "../_lib/credentials.js";

export default createApiHandler("/api/roster/weeks", "The roster could not be loaded.", {
   GET: async (req) => {
      const credential = resolveCredential(req.headers.cookie);
      enforceRosterRateLimit(req, credential);
      const { offset, limit } = parseWeeksRange(new URL(req.url ?? "/", "http://localhost").searchParams);
      return { payload: await loadWeekBatch(offset, limit, credential.token) };
   },
});
