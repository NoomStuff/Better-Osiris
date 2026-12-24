import { createApiHandler } from "../_lib/http.js";
import { getRosterTimeZone } from "../_lib/osirisConfig.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import type { RosterConfig } from "../../shared/weeks.js";

export default createApiHandler("/api/roster/config", "The roster configuration could not be loaded.", {
   GET: (req) => {
      enforceRateLimit(req, "roster-config", 3000, 60_000);
      return { payload: { timeZone: getRosterTimeZone() } satisfies RosterConfig };
   },
});
