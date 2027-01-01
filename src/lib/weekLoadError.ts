import { WeekRequestError } from "../api/weeks";

export interface WeekLoadError {
   title: string;
   detail: string;
   log: string;
   isAuthRelated: boolean;
   retryable: boolean;
   retryAfterMs?: number;
   /** OSIRIS rejected a token that had already loaded successfully, so it likely expired rather than was mistyped. */
   savedTokenExpired?: boolean;
   /** OSIRIS refused the request in a way that an outage and an expired token share. */
   isRefusalUnclear?: boolean;
}

const DETAILS: Partial<Record<string, string>> = {
   UPSTREAM_UNAVAILABLE: "OSIRIS is down.",
   UPSTREAM_NOT_FOUND: "Couldn't find your school's OSIRIS.",
   UPSTREAM_REFUSED: "OSIRIS is down or your token expired. You can replace the token in settings.",
};

export function toWeekLoadError(error: unknown, options: { hadSuccessfulLoad?: boolean } = {}): WeekLoadError {
   if (error instanceof WeekRequestError) {
      return {
         title: "Couldn't load your timetable",
         detail: DETAILS[error.code ?? ""] ?? "OSIRIS didn't hand over the goods.",
         log: error.message,
         isAuthRelated: error.isAuthRelated,
         retryable: error.retryable,
         retryAfterMs: error.retryAfterMs,
         savedTokenExpired: error.code === "UPSTREAM_AUTH_FAILED" && options.hadSuccessfulLoad === true,
         isRefusalUnclear: error.code === "UPSTREAM_REFUSED",
      };
   }

   return {
      title: "Couldn't load your timetable",
      detail: "The request failed.",
      log: error instanceof Error ? error.message : "Unknown timetable fetch error.",
      isAuthRelated: false,
      retryable: error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError"),
   };
}
