import { retrySessionSettings } from "../lib/sessionStore";
import { getEmptyWeekMessage } from "../lib/flavor";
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
   failedSchool: string | null;
   onTokenSubmit: (text: string, school: string | null) => void;
   loading: boolean;
   error: WeekLoadError | null;
   errorDetail: string;
   retryAt: number;
   retrying: boolean;
   refresh: () => void;
   weekNotReturned: boolean;
   displayedData: Week | null;
}

function EmptyWeekState({ week }: { week: WeekMeta }) {
   const message = getEmptyWeekMessage(week.start);

   return <WeekOverlayState icon={message.icon} title={message.title} detail={message.detail} />;
}

export function WeekContentState({
   rosterTimeZone,
   isTokenSettingsLoading,
   tokenSettingsLoadError,
   shouldShowTokenEntry,
   tokenValidationStatus,
   bearerTokenInput,
   onTokenChange,
   failedSchool,
   onTokenSubmit,
   loading,
   error,
   errorDetail,
   retryAt,
   retrying,
   refresh,
   weekNotReturned,
   displayedData,
}: WeekContentStateProps) {
   const hasDisplayedData = displayedData !== null;
   if (!rosterTimeZone.isKnown) {
      if (rosterTimeZone.isInitialLoading) {
         return <LoadingState message="Checking the time zone." />;
      }
      return (
         <ErrorState
            title="Couldn't load your timetable"
            detail="The server didn't send its time zone, so the times could be wrong."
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
               detail="Couldn't check your bearer token. Still trying."
               log={tokenSettingsLoadError}
               isRetrying={false}
               canRetry={false}
               onRetry={retrySessionSettings}
            />
         );
      }
      return <LoadingState message="Checking your token." />;
   }
   if (shouldShowTokenEntry) {
      const tokenStatus = tokenValidationStatus === "ready" ? "required" : tokenValidationStatus;
      return (
         <BearerTokenState token={bearerTokenInput} status={tokenStatus} failedSchool={failedSchool} onTokenChange={onTokenChange} onSubmit={onTokenSubmit} />
      );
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
         <WeekOverlayState title="Week missing" detail="OSIRIS didn't send this week." icon="fa-solid fa-triangle-exclamation" role="status">
            <Button onClick={refresh}>Try again</Button>
         </WeekOverlayState>
      );
   }
   if (displayedData?.classes.length === 0 && displayedData.unreadable) {
      return (
         <WeekOverlayState title="Classes missing" detail="OSIRIS sent classes this app can't read." icon="fa-solid fa-triangle-exclamation" role="status">
            <Button onClick={refresh}>Try again</Button>
         </WeekOverlayState>
      );
   }
   if (displayedData?.classes.length === 0) {
      return <EmptyWeekState week={displayedData.week} />;
   }
   return null;
}
