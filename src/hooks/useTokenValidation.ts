import { useCallback, useState } from "react";
import { OsirisTokenSettingsError } from "../api/settings";
import { getSessionSnapshot, saveSessionToken } from "../lib/sessionStore";
import { notifyError } from "../lib/notyf";
import type { OsirisTokenValidationStatus } from "../lib/osirisToken";
import type { WeekLoadError } from "../lib/weekLoadError";

type Validation =
   | { phase: "idle" }
   | { phase: "saving" }
   | { phase: "waiting"; revision: number }
   | { phase: "failed"; reason: "rejected" | "unclear" | "osiris-down" | "save-unavailable"; revision: number };

function getSaveFailure(error: unknown) {
   if (!(error instanceof OsirisTokenSettingsError)) return "save-unavailable";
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
   const submit = useCallback(async (token: string) => {
      if (!token.trim()) return;
      setState({ phase: "saving" });
      try {
         await saveSessionToken(token.trim());
         setState({ phase: "waiting", revision: getSessionSnapshot().revision });
      } catch (error) {
         setState({
            phase: "failed",
            revision: getSessionSnapshot().revision,
            reason: getSaveFailure(error),
         });
         const isMalformed = error instanceof OsirisTokenSettingsError && error.status === 400;
         notifyError(isMalformed ? error : "Couldn't save your bearer token.", undefined, true, error);
      }
   }, []);
   const clearFailure = useCallback(() => setState((current) => (current.phase === "failed" ? { phase: "idle" } : current)), []);
   return { status, pending, successfulKey, submit, clearFailure };
}
