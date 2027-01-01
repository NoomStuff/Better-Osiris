import { createApiHandler, readJsonBody } from "../_lib/http.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { getRequestOrigin } from "../_lib/security.js";
import { deliverWakeUp } from "../_lib/wakeUps.js";

/** QStash calls this at the planned times. It only takes what this server sealed. */
export default createApiHandler("/api/alerts/send", "The wake-up could not be sent.", {
   POST: async (req) => {
      enforceRateLimit(req, "alerts-send", 600, 60_000);
      const body = (await readJsonBody(req)) as { wakeUp?: unknown } | null;
      await deliverWakeUp(body?.wakeUp, getRequestOrigin(req));
      return { payload: { ok: true } };
   },
});
