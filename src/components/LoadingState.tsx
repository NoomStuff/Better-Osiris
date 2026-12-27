import type { ReactNode, SyntheticEvent } from "react";
import { OSIRIS_BEARER_TOKEN_HELP_URL, type OsirisTokenValidationStatus } from "../lib/osirisToken";
import { useClock } from "../hooks/useClock";
import "./LoadingState.css";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { TextField } from "./TextField";

interface WeekOverlayStateProps {
   title: string;
   detail: string;
   icon?: string | undefined;
   spinning?: boolean;
   role?: "alert" | "status" | undefined;
   children?: ReactNode;
}

interface LoadingStateProps {
   message: string;
}

interface ErrorStateProps {
   title: string;
   detail: string;
   log: string;
   /** When the next automatic attempt starts, or 0 when none is planned. */
   retryAt?: number;
   isRetrying: boolean;
   canRetry: boolean;
   onRetry?: () => void;
}

interface BearerTokenStateProps {
   token: string;
   status: Exclude<OsirisTokenValidationStatus, "ready">;
   onTokenChange: (token: string) => void;
   onSubmit: () => void;
}

export function WeekOverlayState({ title, detail, icon, spinning = false, role, children }: WeekOverlayStateProps) {
   return (
      <div className="roster-overlay-state" role={role}>
         {spinning ? <span className="spinner" /> : null}
         {icon ? <i className={icon} aria-hidden="true" /> : null}
         <h3>{title}</h3>
         <p>{detail}</p>
         {children}
      </div>
   );
}

export function LoadingState({ message }: LoadingStateProps) {
   return <WeekOverlayState title="Loading your timetable" detail={message} spinning role="status" />;
}

export function ErrorState({ title, detail, log, retryAt = 0, isRetrying, canRetry, onRetry }: ErrorStateProps) {
   const now = useClock(1_000);
   const secondsUntilRetry = Math.ceil(Math.max(0, retryAt - now.getTime()) / 1_000);
   const retryText = isRetrying ? "Trying again now..." : secondsUntilRetry > 0 ? `Trying again in ${secondsUntilRetry}s.` : "Trying again soon.";

   return (
      <WeekOverlayState title={title} detail={detail} icon="fa-solid fa-triangle-exclamation" role="alert">
         {canRetry ? <strong className="roster-overlay-state__retry">{retryText}</strong> : null}
         {onRetry ? (
            <Button onClick={onRetry} disabled={isRetrying}>
               Try again
            </Button>
         ) : null}
         <ErrorLog>{log}</ErrorLog>
      </WeekOverlayState>
   );
}

export function ErrorLog({ children }: { children: string }) {
   return (
      <details className="roster-overlay-state__log">
         <summary>Error log</summary>
         <p>{children}</p>
      </details>
   );
}

export function BearerTokenState({ token, status, onTokenChange, onSubmit }: BearerTokenStateProps) {
   const isChecking = status === "checking";
   const canSave = token.trim().length > 0 && !isChecking;
   const content = {
      required: {
         title: "Bearer token required",
         detail: "Paste your OSIRIS bearer token to see your timetable. You can change it later in settings.",
      },
      checking: {
         title: "Checking bearer token",
         detail: "Waiting for OSIRIS to send your timetable.",
      },
      rejected: {
         title: "Bearer token rejected",
         detail: "OSIRIS didn't accept this token. Paste a fresh one and try again.",
      },
      expired: {
         title: "Bearer token expired",
         detail: "OSIRIS no longer accepts your saved token. Paste a fresh one to continue.",
      },
      unclear: {
         title: "Couldn't check bearer token",
         detail: "OSIRIS is down or this token is wrong. It didn't say which. Check the token, or try it again later.",
      },
      unavailable: {
         title: "Couldn't check bearer token",
         detail: "OSIRIS is unavailable right now. Your token is saved, and your timetable loads once it's back.",
      },
      "osiris-down": {
         title: "Couldn't check bearer token",
         detail: "OSIRIS is down. Try again later with the same token.",
      },
      "save-unavailable": {
         title: "Couldn't save bearer token",
         detail: "The server is unavailable right now. Try again with the same token.",
      },
   }[status];

   const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!canSave) {
         return;
      }

      onSubmit();
   };

   return (
      <WeekOverlayState
         title={content.title}
         detail={content.detail}
         icon={isChecking ? undefined : status === "required" ? "fa-solid fa-key" : "fa-solid fa-triangle-exclamation"}
         spinning={isChecking}
         role={isChecking ? "status" : status === "required" ? undefined : "alert"}
      >
         <form className="roster-overlay-state__form" onSubmit={handleSubmit}>
            <a className="link" href={OSIRIS_BEARER_TOKEN_HELP_URL} target="_blank" rel="noreferrer">
               Learn how to get your bearer token
            </a>
            <div className="roster-overlay-state__token-row">
               <TextField
                  type="password"
                  value={token}
                  aria-label="Bearer token"
                  placeholder="Bearer XXXXXXXXXXXXXXXXXXXXXXXXXXX"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isChecking}
                  onChange={(event) => onTokenChange(event.target.value)}
               />
               <IconButton icon="fa-solid fa-arrow-right" label="Load timetable" type="submit" variant="primary" disabled={!canSave} />
            </div>
         </form>
      </WeekOverlayState>
   );
}
