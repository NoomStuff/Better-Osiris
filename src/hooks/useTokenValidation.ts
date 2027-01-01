import { useCallback, useState } from "react";
import { OsirisTokenSettingsError } from "../api/settings";
import { getSchoolName } from "../../shared/school";
import { chooseSchool, getSessionSnapshot, saveSessionAccess } from "../lib/sessionStore";
import { describeToken, readAccess } from "../lib/readAccess";
import { notifyError } from "../lib/notyf";
import type { OsirisTokenValidationStatus } from "../lib/osirisToken";
import type { WeekLoadError } from "../lib/weekLoadError";

type Validation =
   | { phase: "idle" }
   | { phase: "saving" }
   | { phase: "waiting"; revision: number }
   | { phase: "failed"; school: string; reason: "rejected" | "expired" | "wrong-school" | "unclear" | "osiris-down" | "save-unavailable"; revision: number };

const READING_PROBLEMS = {
   none: 'That isn\'t a bearer token. It has to start with "Bearer ".',
   incomplete: "This token is shortened or split over lines. Copy the whole token on one line.",
};

function getSaveFailure(error: unknown, hasExpired: boolean) {
   if (!(error instanceof OsirisTokenSettingsError)) return "save-unavailable";
   if (error.isSchoolUnknown) return "wrong-school";
   // OSIRIS may accept a token past its expiry, so that only explains a rejection.
   if (error.status === 401 && hasExpired) return "expired";
   if (error.isTokenRejected) return "rejected";
   if (error.code === "UPSTREAM_REFUSED") return "unclear";
   return error.code === "UPSTREAM_UNAVAILABLE" ? "osiris-down" : "save-unavailable";
}

export function useTokenValidation(hasToken: boolean, error: WeekLoadError | null, lastSuccessfulRevision: number | null, currentRevision: number) {
   const [state, setState] = useState<Validation>({ phase: "idle" });
   const pending = state.phase === "waiting" && state.revision === currentRevision && state.revision !== lastSuccessfulRevision;
   const successfulKey = state.phase === "waiting" && state.revision === lastSuccessfulRevision ? state.revision : null;
   const status: OsirisTokenValidationStatus =
      state.phase === "saving"
         ? "checking"
         : state.phase === "failed" && state.revision === currentRevision
           ? state.reason
           : error?.savedTokenExpired
             ? "expired"
             : error?.isAuthRelated
               ? "rejected"
               : error?.isRefusalUnclear
                 ? "unclear"
                 : pending
                   ? error
                      ? "unavailable"
                      : "checking"
                   : hasToken
                     ? "ready"
                     : "required";
   /** Takes anything that holds a token. `fallbackSchool` is for a token that doesn't come with its own. Answers whether the save failed. */
   const submit = useCallback(async (text: string, fallbackSchool: string | null) => {
      const { settings } = getSessionSnapshot();
      const reading = readAccess(text, settings?.ownHosts ?? []);
      if (reading.kind !== "access") {
         notifyError(null, reading.kind === "unknown-host" ? `${reading.host} isn't a supported school.` : READING_PROBLEMS[reading.kind], false);
         return false;
      }
      const school = reading.school ?? fallbackSchool;
      if (!school) {
         notifyError(null, "Pick your school first.", false);
         return false;
      }
      if (reading.school && !settings?.hasCustomToken) chooseSchool(reading.school);
      setState({ phase: "saving" });
      try {
         await saveSessionAccess({ token: reading.token, school });
         setState({ phase: "waiting", revision: getSessionSnapshot().revision });
         return false;
      } catch (error) {
         const details = describeToken(reading.token);
         setState({
            phase: "failed",
            school,
            revision: getSessionSnapshot().revision,
            reason: getSaveFailure(error, details.hasExpired === true),
         });
         const isMalformed = error instanceof OsirisTokenSettingsError && error.status === 400 && !error.isSchoolUnknown;
         notifyError(isMalformed ? error : "Couldn't save your bearer token.", undefined, true, error, details);
         return true;
      }
   }, []);
   const clearFailure = useCallback(() => setState((current) => (current.phase === "failed" ? { phase: "idle" } : current)), []);
   const failedSchool = state.phase === "failed" && state.revision === currentRevision ? getSchoolName(state.school) : null;
   return { status, failedSchool, pending, successfulKey, submit, clearFailure };
}
