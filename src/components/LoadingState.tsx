import { useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { getSchoolName } from "../../shared/school";
import { TIMETABLE_PAGE } from "../../shared/timetableRequest";
import { useSchoolChoice } from "../hooks/useSchoolChoice";
import { useOsirisTokenSettings } from "../hooks/useOsirisTokenSettings";
import { readClipboard } from "../lib/clipboard";
import { canDragToBookmarks, isAppleHomeScreenApp } from "../lib/device";
import { getSchoolProblem, needsOtherToken, OSIRIS_BEARER_TOKEN_HELP_URL, TOKEN_DETAILS, type OsirisTokenValidationStatus } from "../lib/osirisToken";
import { useClock } from "../hooks/useClock";
import "./LoadingState.css";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { SchoolButton, SchoolField } from "./SchoolPicker";
import { TokenField } from "./TokenField";
import { TokenSetup } from "./TokenSetup";

interface WeekOverlayStateProps {
   title: string;
   detail?: string | undefined;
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
         {detail ? <p>{detail}</p> : null}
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

/** A phone has no bookmarks bar and no room to dig through OSIRIS, so a computer goes first. */
function getFirstStep() {
   if (canDragToBookmarks()) return undefined;
   const scan = "Add it on your laptop first, then scan the code with this phone. It's there under Settings, Access.";
   return isAppleHomeScreenApp() ? `${scan} In the browser that opens, tap "Copy it for the app" and paste it here.` : scan;
}

export function BearerTokenState({ token, status, failedSchool, onTokenChange, onSubmit }: BearerTokenStateProps) {
   const choice = useSchoolChoice();
   const { settings } = useOsirisTokenSettings();
   const [isSchoolOpen, setIsSchoolOpen] = useState(false);
   const tokenRef = useRef<HTMLInputElement>(null);
   const isChecking = status === "checking";
   const canSave = token.trim().length > 0 && !isChecking;
   const content = {
      required: {
         title: "Add your timetable",
         detail: getFirstStep(),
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
      "wrong-page": {
         title: "Wrong page in OSIRIS",
         detail: "That token doesn't open your timetable. Copy it from a request on the Rooster page.",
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
         detail: TOKEN_DETAILS["osiris-down"],
      },
      "osiris-failed": {
         title: "Couldn't check bearer token",
         detail: TOKEN_DETAILS["osiris-failed"],
      },
      "no-connection": {
         title: "Couldn't save bearer token",
         detail: TOKEN_DETAILS["no-connection"],
      },
      "save-unavailable": {
         title: "Couldn't save bearer token",
         detail: TOKEN_DETAILS["save-unavailable"],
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
   // The button takes the next token.
   const isDraftRejected = failedSchool !== null && needsOtherToken(status);
   const schoolName = failedSchool ?? (choice.school ? getSchoolName(choice.school) : "");

   const needsNewToken = status === "required" || status === "wrong-school" || needsOtherToken(status);
   const hasBookmark = needsNewToken && settings !== null && canDragToBookmarks();
   const schoolButton = (
      <SchoolButton school={choice.school} isOpen={isSchoolOpen} disabled={isChecking} onToggle={() => setIsSchoolOpen((wasOpen) => !wasOpen)} />
   );
   const schoolField = isSchoolOpen ? <SchoolField choice={choice} disabled={isChecking} canShare={false} onEdit={() => onTokenChange(token)} /> : null;

   return (
      <WeekOverlayState
         title={content.title}
         detail={getSchoolProblem(status, schoolName, choice.isDefault) ?? content.detail}
         icon={isChecking ? undefined : status === "required" ? "fa-solid fa-key" : "fa-solid fa-triangle-exclamation"}
         spinning={isChecking}
         role={isChecking ? "status" : status === "required" ? undefined : "alert"}
      >
         <form className="roster-overlay-state__form" onSubmit={handleSubmit}>
            {hasBookmark ? <TokenSetup school={choice.school} ownHosts={settings.ownHosts} schoolButton={schoolButton} /> : null}
            {hasBookmark ? schoolField : null}
            <div className="roster-overlay-state__links">
               {hasBookmark ? <span>Or paste your token from the Rooster page.</span> : null}
               <a className="link" href={OSIRIS_BEARER_TOKEN_HELP_URL} target="_blank" rel="noreferrer">
                  How to get your token
               </a>
               {choice.school && !hasBookmark ? (
                  <a className="link" href={`https://${choice.school}${TIMETABLE_PAGE}`} target="_blank" rel="noreferrer">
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
            {hasBookmark ? null : (schoolField ?? schoolButton)}
         </form>
      </WeekOverlayState>
   );
}
