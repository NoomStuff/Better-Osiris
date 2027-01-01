import type { ReactNode } from "react";
import { monthDayLabel, timeLabel } from "../lib/date";
import { formatGridHour, type GridHourRange } from "../lib/gridHours";
import { getUnreadableClasses, getUnreadableClassLabels } from "../lib/unreadableClasses";
import type { Week } from "../types/weeks";
import { Button } from "./Button";
import { TokenRenewal, type TokenRenewalProps } from "./TokenRenewal";
import "./WarningBanner.css";

interface WarningBannerProps {
   children: ReactNode;
   action?: { label: string; onClick: () => void } | undefined;
   /** For more than the single action. */
   controls?: ReactNode;
   icon?: string;
}

export function WarningBanner({ children, action, controls, icon = "fa-solid fa-triangle-exclamation" }: WarningBannerProps) {
   return (
      <aside className="warning-banner" role="status">
         <i className={icon} aria-hidden="true" />
         <p>{children}</p>
         {action ? (
            <Button variant="warning" onClick={action.onClick}>
               {action.label}
            </Button>
         ) : null}
         {controls ? <div className="warning-banner__controls">{controls}</div> : null}
      </aside>
   );
}

interface SyncWarningProps {
   fetchedAt: number;
   isOnline: boolean;
   /** Null when the roster itself loaded and only a supporting request failed. */
   errorDetail: string | null;
   /** Set once OSIRIS rejected the token. */
   renewal: TokenRenewalProps | null;
   onRetry: () => void;
}

/** Cached data stays visible whenever syncing fails; this says how old it is and what went wrong. */
export function SyncWarning({ fetchedAt, isOnline, errorDetail, renewal, onRetry }: SyncWarningProps) {
   const canRenew = isOnline && renewal !== null;
   const action = isOnline && !canRenew ? { label: "Try again", onClick: onRetry } : undefined;
   // Non-breaking spaces keep the date on one line.
   const savedAt = `${monthDayLabel.format(new Date(fetchedAt))}, ${timeLabel.format(new Date(fetchedAt))}`.replaceAll(" ", "\u00a0");
   const age = fetchedAt ? `This timetable is from ${savedAt}.` : "This is your saved timetable.";
   const reason = !isOnline ? "You're offline." : (errorDetail ?? "Can't check for updates.");

   return (
      <WarningBanner
         icon={canRenew ? "fa-solid fa-key" : "fa-solid fa-cloud-arrow-down"}
         action={action}
         controls={canRenew ? <TokenRenewal {...renewal} /> : undefined}
      >
         {reason} {age}
      </WarningBanner>
   );
}

function joinLabels(labels: readonly string[]) {
   const last = labels.at(-1);
   return labels.length <= 1 || last === undefined ? labels.join(", ") : `${labels.slice(0, -1).join(", ")} and ${last}`;
}

/** `labels` are long weekday names, e.g. ["Saturday", "Sunday"]. */
export function HiddenDaysWarning({ labels, onShow }: { labels: readonly string[]; onShow: () => void }) {
   const dayList = joinLabels(labels);
   const verbs = labels.length === 1 ? "has classes but is" : "have classes but are";

   return (
      <WarningBanner action={{ label: `Show ${dayList}`, onClick: onShow }}>
         <strong>{dayList}</strong> {verbs} hidden.
      </WarningBanner>
   );
}

export function HiddenGridHoursWarning({ count, targetRange, onShow }: { count: number; targetRange: GridHourRange; onShow: () => void }) {
   const classWord = count === 1 ? "class falls" : "classes fall";
   const rangeLabel = `${formatGridHour(targetRange[0])}–${formatGridHour(targetRange[1])}`;

   return (
      <WarningBanner action={{ label: `Show ${rangeLabel}`, onClick: onShow }}>
         <strong>{count}</strong> {classWord} outside the grid's hours.
      </WarningBanner>
   );
}

export function UnreadableClassesWarning({ week }: { week: Week }) {
   const { missing, uncertain } = getUnreadableClasses(week);

   return (
      <WarningBanner>
         {missing.length > 0 ? (
            <>
               Can't show <strong>{joinLabels(getUnreadableClassLabels(missing))}</strong>.{" "}
            </>
         ) : null}
         {uncertain.length > 0 ? (
            <>
               <strong>{joinLabels(getUnreadableClassLabels(uncertain))}</strong> may have changed or been cancelled.{" "}
            </>
         ) : null}
         Check OSIRIS.
      </WarningBanner>
   );
}
