import { MAX_LEAD_MINUTES, type ClassAlertRequest, type ClassAlertResponse, type ClassAlertSettings } from "../../shared/alerts.js";
import { MAX_WEEK_LIMIT, type Week } from "../../shared/weeks.js";
import { describeClassAlert, getTimedClasses, hasClassAhead, planClassAlerts } from "../_lib/classAlerts.js";
import { resolveCredential, type Credential } from "../_lib/credentials.js";
import { ApiError } from "../_lib/errors.js";
import { createApiHandler, readJsonBody } from "../_lib/http.js";
import { isSchedulerConfigured } from "../_lib/qstash.js";
import { enforceRateLimit, enforceRosterRateLimit } from "../_lib/rateLimit.js";
import { requireSameOrigin } from "../_lib/security.js";
import { cancelWakeUps, planWakeUps } from "../_lib/wakeUps.js";
import { loadWeekBatch } from "../_lib/weeksService.js";
import { getServerKeys, parsePushTarget } from "../_lib/webPush.js";

type AlertRequest = Partial<Record<keyof ClassAlertRequest, unknown>> | null;

export default createApiHandler("/api/alerts", "The class alert could not be made.", {
   GET: (req) => {
      enforceRateLimit(req, "alerts-read", 300, 60_000);
      return { payload: { publicKey: isSchedulerConfigured() ? getServerKeys().publicKey : null } satisfies ClassAlertSettings };
   },
   /** A device asks with its own cookie what to show, and gets its next wake-ups planned. */
   POST: async (req) => {
      const origin = requireSameOrigin(req);
      const credential = resolveCredential(req.headers.cookie);
      enforceRosterRateLimit(req, credential);
      const body = (await readJsonBody(req)) as AlertRequest;
      const target = parsePushTarget(body?.subscription);
      const leadMinutes = parseNumber(body?.leadMinutes, 1, MAX_LEAD_MINUTES);
      const start = parseNumber(body?.start ?? 0, 0, Number.MAX_SAFE_INTEGER);

      const { weeks, timeZone } = await loadWeeksAhead(credential).catch(async (error: unknown) => {
         // One notification about a dead token is enough. Saving a new one plans the wake-ups again.
         if (error instanceof ApiError && error.status === 401 && isSchedulerConfigured()) await cancelWakeUps(target).catch(() => undefined);
         throw error;
      });
      const now = Date.now();
      const planned = planClassAlerts(getTimedClasses(weeks, timeZone), leadMinutes * 60_000, now, start);
      // A known room has to be shown, whatever happens to the plan. The wake-ups from before are still there then.
      const isPlanned =
         isSchedulerConfigured() &&
         (await planWakeUps(target, leadMinutes, planned, origin).then(
            () => true,
            () => false
         ));
      return { payload: { alert: describeClassAlert(weeks, timeZone, now, start), isPlanned } satisfies ClassAlertResponse };
   },
   DELETE: async (req) => {
      requireSameOrigin(req);
      enforceRateLimit(req, "alerts-delete", 60, 60_000);
      const target = parsePushTarget(((await readJsonBody(req)) as AlertRequest)?.subscription);
      if (isSchedulerConfigured()) await cancelWakeUps(target);
      return { payload: { ok: true } };
   },
});

/** Looks past a vacation that is longer than one batch. */
async function loadWeeksAhead(credential: Credential): Promise<{ weeks: Week[]; timeZone: string }> {
   const { weeks, timeZone } = await loadWeekBatch(0, MAX_WEEK_LIMIT, credential);
   if (hasClassAhead(getTimedClasses(weeks, timeZone), Date.now())) return { weeks, timeZone };
   const later = await loadWeekBatch(MAX_WEEK_LIMIT, MAX_WEEK_LIMIT, credential).catch(() => null);
   return { weeks: [...weeks, ...(later?.weeks ?? [])], timeZone };
}

function parseNumber(value: unknown, min: number, max: number) {
   if (typeof value === "number" && Number.isInteger(value) && value >= min && value <= max) return value;
   throw new ApiError("The alert settings are outside the supported range.", { code: "INVALID_REQUEST", status: 400 });
}
