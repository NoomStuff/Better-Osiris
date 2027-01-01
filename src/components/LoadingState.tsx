import { useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { getSchoolName } from "../../shared/school";
import { useSchoolChoice } from "../hooks/useSchoolChoice";
import { readClipboard } from "../lib/clipboard";
import { getSchoolProblem, OSIRIS_BEARER_TOKEN_HELP_URL, type OsirisTokenValidationStatus } from "../lib/osirisToken";
import { useClock } from "../hooks/useClock";
import "./LoadingState.css";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { SchoolButton, SchoolField } from "./SchoolPicker";
import { TokenField } from "./TokenField";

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
   /** The school of the last attempt, which a pasted request can set. */
   failedSchool: string | null;
   onTokenChange: (token: string) => void;
   onSubmit: (text: string, school: string | null) => void;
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

export function BearerTokenState({ token, status, failedSchool, onTokenChange, onSubmit }: BearerTokenStateProps) {
   const choice = useSchoolChoice();
   const [isSchoolOpen, setIsSchoolOpen] = useState(false);
   const tokenRef = useRef<HTMLInputElement>(null);
   const isChecking = status === "checking";
   const canSave = token.trim().length > 0 && !isChecking;
   const content = {
      required: {
         title: "Bearer token required",
         detail: "Paste your OSIRIS token, or a request copied as cURL.",
      },
      checking: {
         title: "Checking bearer token",
         detail: "Waiting for OSIRIS.",
      },
      rejected: {
         title: "Bearer token rejected",
         detail: "This token doesn't work. Paste a new one.",
      },
      expired: {
         title: "Bearer token expired",
         detail: "Paste a new one to see your timetable.",
      },
      "wrong-school": {
         title: "School not found",
         detail: "Check your school.",
      },
      unclear: {
         title: "Couldn't check bearer token",
         detail: "OSIRIS is down or this token is wrong. Check it, or try again later.",
      },
      unavailable: {
         title: "Couldn't check bearer token",
         detail: "Your token is saved. Your timetable loads once OSIRIS is back.",
      },
      "osiris-down": {
         title: "Couldn't check bearer token",
         detail: "OSIRIS is down. Try again later.",
      },
      "save-unavailable": {
         title: "Couldn't save bearer token",
         detail: "Try again in a moment.",
      },
   }[status];

   const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (canSave) submit(token);
   };
   const submit = (text: string) => onSubmit(text, choice.school);
   const paste = async () => {
      const text = await readClipboard();
      if (text === null) tokenRef.current?.focus();
      else submit(text);
   };
   // Trying the same token again is pointless, so the button takes the next one.
   const isDraftRejected = failedSchool !== null && (status === "rejected" || status === "expired");
   const schoolName = failedSchool ?? (choice.school ? getSchoolName(choice.school) : "");

   return (
      <WeekOverlayState
         title={content.title}
         detail={getSchoolProblem(status, schoolName, choice.isDefault) ?? content.detail}
         icon={isChecking ? undefined : status === "required" ? "fa-solid fa-key" : "fa-solid fa-triangle-exclamation"}
         spinning={isChecking}
         role={isChecking ? "status" : status === "required" ? undefined : "alert"}
      >
         <form className="roster-overlay-state__form" onSubmit={handleSubmit}>
            <div className="roster-overlay-state__links">
               <a className="link" href={OSIRIS_BEARER_TOKEN_HELP_URL} target="_blank" rel="noreferrer">
                  How to get your token
               </a>
               {choice.school ? (
                  <a className="link" href={`https://${choice.school}`} target="_blank" rel="noreferrer">
                     Open OSIRIS
                  </a>
               ) : null}
            </div>
            <div className="roster-overlay-state__token-row">
               <TokenField
                  ref={tokenRef}
                  value={token}
                  aria-label="Bearer token"
                  placeholder="Bearer XXXXXXXXXXXXXXXXXXXXXXXXXXX"
                  disabled={isChecking}
                  onChange={onTokenChange}
                  onSubmit={submit}
               />
               {token.trim() && !isDraftRejected ? (
                  <IconButton icon="fa-solid fa-arrow-right" label="Load timetable" type="submit" variant="primary" disabled={!canSave} />
               ) : (
                  <IconButton icon="fa-solid fa-paste" label="Paste token" variant="primary" disabled={isChecking} onClick={() => void paste()} />
               )}
            </div>
            {isSchoolOpen ? (
               <SchoolField choice={choice} disabled={isChecking} canShare={false} onEdit={() => onTokenChange(token)} />
            ) : (
               <SchoolButton school={choice.school} isOpen={false} disabled={isChecking} onToggle={() => setIsSchoolOpen(true)} />
            )}
         </form>
      </WeekOverlayState>
   );
}
