import { useCallback, useState } from "react";
import { OsirisTokenSettingsError } from "../api/settings";
import { getSchoolName } from "../../shared/school";
import { chooseSchool, getSessionSnapshot, getTokenSchool, redeemSessionHandover, saveSessionAccess } from "../lib/sessionStore";
import { offerAccess, type IncomingAccess } from "../lib/incomingAccess";
import { describeToken, readAccess } from "../lib/readAccess";
import { notifyDiagnosis, notifyError } from "../lib/notyf";
import { TOKEN_DETAILS, type OsirisTokenValidationStatus, type TokenSaveFailure } from "../lib/osirisToken";
import type { OsirisAccess } from "../../shared/weeks";
import type { WeekLoadError } from "../lib/weekLoadError";

type Validation =
   | { phase: "idle" }
   | { phase: "saving" }
   | { phase: "waiting"; revision: number }
   | {
        phase: "failed";
        school: string;
        reason: TokenSaveFailure;
        revision: number;
     };

const READING_PROBLEMS = {
   none: 'That isn\'t a bearer token. It has to start with "Bearer ".',
   incomplete: "This token is shortened or split over lines. Copy the whole token on one line.",
};

const SAVE_FAILURES: Partial<Record<string, TokenSaveFailure>> = {
   NO_CONNECTION: "no-connection",
   UPSTREAM_REFUSED: "unclear",
   UPSTREAM_UNAVAILABLE: "osiris-down",
   UPSTREAM_INVALID_RESPONSE: "osiris-failed",
   UPSTREAM_REQUEST_FAILED: "osiris-failed",
};

function getSaveFailure(error: unknown, hasExpired = false, isFromOtherPage = false): TokenSaveFailure {
   if (!(error instanceof OsirisTokenSettingsError)) return "save-unavailable";
   if (error.isSchoolUnknown) return "wrong-school";
   if (isFromOtherPage && (error.isTokenRejected || error.code === "UPSTREAM_REFUSED")) return "wrong-page";
   // OSIRIS may accept a token past its expiry, so that only explains a rejection.
   if (error.status === 401 && hasExpired) return "expired";
   if (error.isTokenRejected) return "rejected";
   return SAVE_FAILURES[error.code ?? ""] ?? "save-unavailable";
}

/** Names a failure that has no plain explanation, so it can be passed on. No error here quotes a token or a class. */
function diagnose(error: unknown) {
   if (error instanceof OsirisTokenSettingsError) return `The server failed (${error.status}${error.code ? ` ${error.code}` : ""}).`;
   return `This device couldn't use the answer: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`;
}

/** `retry` means the same link can still work later. */
type HandoverResult = "saved" | "retry" | "failed";

/** A null message means that the failure has no plain explanation. */
function getHandoverFailure(error: unknown): { result: HandoverResult; message: string | null } {
   if (error instanceof OsirisTokenSettingsError) {
      if (error.code === "HANDOVER_INVALID") return { result: "failed", message: "This link doesn't work anymore. Get a new one on your other device." };
      if (error.status === 429) return { result: "retry", message: error.message };
   }
   const reason = getSaveFailure(error);
   if (reason === "rejected") return { result: "failed", message: "OSIRIS doesn't accept this token anymore. Your other device needs a new one first." };
   return { result: "retry", message: reason === "save-unavailable" ? null : TOKEN_DETAILS[reason] };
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
   const saveToken = useCallback(async ({ token, school }: OsirisAccess, isFromOtherPage = false) => {
      const session = getSessionSnapshot();
      if (!session.settings?.hasCustomToken && school !== getTokenSchool(session)) chooseSchool(school);
      setState({ phase: "saving" });
      try {
         await saveSessionAccess({ token, school });
         setState({ phase: "waiting", revision: getSessionSnapshot().revision });
         return true;
      } catch (error) {
         const details = describeToken(token);
         const reason = getSaveFailure(error, details.hasExpired === true, isFromOtherPage);
         setState({ phase: "failed", school, revision: getSessionSnapshot().revision, reason });
         const isExplained = error instanceof OsirisTokenSettingsError && (error.status === 429 || (error.status === 400 && !error.isSchoolUnknown));
         if (reason === "save-unavailable" && !isExplained) notifyDiagnosis(diagnose(error), error, details);
         else notifyError(isExplained ? error : "Couldn't save your bearer token.", undefined, true, error, details);
         return false;
      }
   }, []);
   const openHandover = useCallback(async (code: string): Promise<HandoverResult> => {
      setState({ phase: "saving" });
      try {
         await redeemSessionHandover(code);
         setState({ phase: "waiting", revision: getSessionSnapshot().revision });
         return "saved";
      } catch (error) {
         // Nothing that can be typed here fixes a link, so the failure doesn't stick to the token field.
         setState({ phase: "idle" });
         const { result, message } = getHandoverFailure(error);
         if (message === null) notifyDiagnosis(diagnose(error), error);
         else notifyError(message, undefined, true, error);
         return result;
      }
   }, []);
   const saveIncoming = useCallback(
      async (incoming: IncomingAccess): Promise<HandoverResult> => {
         if (incoming.kind === "handover") return openHandover(incoming.code);
         return (await saveToken(incoming.access)) ? "saved" : "retry";
      },
      [openHandover, saveToken]
   );
   /** Takes anything that holds a token. `fallbackSchool` is for a token that doesn't come with its own. Answers whether the save failed. */
   const submit = useCallback(
      async (text: string, fallbackSchool: string | null) => {
         const { settings } = getSessionSnapshot();
         const reading = readAccess(text, settings?.ownHosts ?? []);
         if (reading.kind === "handover") {
            if (settings?.hasCustomToken) offerAccess(reading);
            else await openHandover(reading.code);
            return false;
         }
         if (reading.kind !== "access") {
            notifyError(null, reading.kind === "unknown-host" ? `${reading.host} isn't a supported school.` : READING_PROBLEMS[reading.kind], false);
            return false;
         }
         const school = reading.school ?? fallbackSchool;
         if (!school) {
            notifyError(null, "Pick your school first.", false);
            return false;
         }
         return !(await saveToken({ token: reading.token, school }, reading.isFromOtherPage));
      },
      [openHandover, saveToken]
   );
   const clearFailure = useCallback(() => setState((current) => (current.phase === "failed" ? { phase: "idle" } : current)), []);
   const failedSchool = state.phase === "failed" && state.revision === currentRevision ? getSchoolName(state.school) : null;
   return { status, failedSchool, pending, successfulKey, submit, saveIncoming, clearFailure };
}
