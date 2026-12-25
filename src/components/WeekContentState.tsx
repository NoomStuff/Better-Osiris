import { retrySessionSettings } from "../lib/sessionStore";
import { DETAILS_SEPARATOR, getClassDestination, getClassLabel } from "../lib/classFormat";
import { fullDayLabel, timeLabel } from "../lib/date";
import { getEmptyWeekMessage } from "../lib/flavor";
import type { NextUpEntry } from "../lib/nextUp";
import type { Week, WeekMeta } from "../types/weeks";
import type { WeekLoadError } from "../lib/weekLoadError";
import type { OsirisTokenValidationStatus } from "../lib/osirisToken";
import { BearerTokenState, ErrorState, LoadingState, WeekOverlayState } from "./LoadingState";
import { Button } from "./Button";

interface WeekContentStateProps {
   rosterTimeZone: {
      isKnown: boolean;
      isInitialLoading: boolean;
      configError: string | null;
      retry: () => void;
   };
   isTokenSettingsLoading: boolean;
   tokenSettingsLoadError: string | null;
   shouldShowTokenEntry: boolean;
   tokenValidationStatus: OsirisTokenValidationStatus;
   bearerTokenInput: string;
   onTokenChange: (token: string) => void;
   onTokenSubmit: () => void;
   loading: boolean;
   error: WeekLoadError | null;
   errorDetail: string;
   retryAt: number;
   retrying: boolean;
   refresh: () => void;
   weekNotReturned: boolean;
   displayedData: Week | null;
   /** The class that ends an empty week's gap, or null when it is not loaded. */
   firstClassBack: NextUpEntry | null;
   onGoToFirstClass: () => void;
}

interface EmptyWeekStateProps {
   week: WeekMeta;
   firstClass: NextUpEntry | null;
   onGoToFirstClass: () => void;
}

function EmptyWeekState({ week, firstClass, onGoToFirstClass }: EmptyWeekStateProps) {
   const message = getEmptyWeekMessage(week.start);

   return (
      <WeekOverlayState icon={message.icon} title={message.title} detail={message.detail}>
         {firstClass ? (
            <button className="roster-overlay-state__first-class" type="button" onClick={onGoToFirstClass}>
               <span className="link">
                  Back on {fullDayLabel.format(firstClass.startDate)} at {timeLabel.format(firstClass.startDate)}
               </span>
               <span>{[getClassLabel(firstClass.schoolClass), getClassDestination(firstClass.schoolClass)].filter(Boolean).join(DETAILS_SEPARATOR)}</span>
            </button>
         ) : null}
      </WeekOverlayState>
   );
}

export function WeekContentState({
   rosterTimeZone,
   isTokenSettingsLoading,
   tokenSettingsLoadError,
   shouldShowTokenEntry,
   tokenValidationStatus,
   bearerTokenInput,
   onTokenChange,
   onTokenSubmit,
   loading,
   error,
   errorDetail,
   retryAt,
   retrying,
   refresh,
   weekNotReturned,
   displayedData,
   firstClassBack,
   onGoToFirstClass,
}: WeekContentStateProps) {
   const hasDisplayedData = displayedData !== null;
   if (!rosterTimeZone.isKnown) {
      if (rosterTimeZone.isInitialLoading) {
         return <LoadingState message="Checking your timetable's time zone." />;
      }
      return (
         <ErrorState
            title="Couldn't load your timetable"
            detail="The server didn't say which time zone it uses, so the times could be wrong."
            log={rosterTimeZone.configError ?? "The time zone was not declared."}
            isRetrying={false}
            canRetry={false}
            onRetry={rosterTimeZone.retry}
         />
      );
   }
   if (isTokenSettingsLoading && !hasDisplayedData) {
      if (tokenSettingsLoadError) {
         return (
            <ErrorState
               title="Server unavailable"
               detail="Your bearer token couldn't be checked. The app keeps trying on its own."
               log={tokenSettingsLoadError}
               isRetrying={false}
               canRetry={false}
               onRetry={retrySessionSettings}
            />
         );
      }
      return <LoadingState message="Checking bearer token." />;
   }
   if (shouldShowTokenEntry) {
      const tokenStatus = tokenValidationStatus === "ready" ? "required" : tokenValidationStatus;
      return <BearerTokenState token={bearerTokenInput} status={tokenStatus} onTokenChange={onTokenChange} onSubmit={onTokenSubmit} />;
   }
   if (loading) {
      return <LoadingState message="Fetching this week." />;
   }
   if (error && !hasDisplayedData) {
      return (
         <ErrorState
            title={error.title}
            detail={errorDetail}
            log={error.log}
            retryAt={retryAt}
            isRetrying={retrying}
            canRetry={error.retryable}
            onRetry={refresh}
         />
      );
   }
   if (weekNotReturned && !displayedData) {
      return (
         <WeekOverlayState title="Week missing" detail="OSIRIS left this week out of its last answer." icon="fa-solid fa-triangle-exclamation" role="status">
            <Button onClick={refresh}>Try again</Button>
         </WeekOverlayState>
      );
   }
   if (displayedData?.classes.length === 0) {
      return <EmptyWeekState week={displayedData.week} firstClass={firstClassBack} onGoToFirstClass={onGoToFirstClass} />;
   }
   return null;
}
