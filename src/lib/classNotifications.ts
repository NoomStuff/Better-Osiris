import { toClassSnapshot } from "./classSnapshot";
import type { ClassSnapshot } from "../types/weeks";
import { dayLabel, parseLocalDateTime, timeLabel } from "./date";
import type { SessionClassDiff } from "./classDiffs";
import { randomId } from "./randomId";
import { CLASS_CHANGE_ALERTS, deliverAlerts, deliverNotification, getAlertPermission, isAlertKindEnabled } from "./notificationDelivery";
import { getSessionEpoch } from "./sessionStore";

interface PendingChange {
   scope: string;
   diff: SessionClassDiff;
   before: ClassSnapshot | null;
}
const pendingChanges = new Map<string, PendingChange>();
const notificationState = (item: ClassSnapshot | null) => JSON.stringify(item?.status === "cancelled" ? null : item);

/** Compare with the last delivered state, and combine edits still waiting for delivery. */
export async function notifyClassDiffs(diffs: SessionClassDiff[], contextId: string) {
   if (!isAlertKindEnabled(CLASS_CHANGE_ALERTS) || getAlertPermission() !== "granted" || !diffs.length) return;
   const epoch = getSessionEpoch();
   const isCurrent = () => epoch === getSessionEpoch() && isAlertKindEnabled(CLASS_CHANGE_ALERTS);
   const scope = JSON.stringify([epoch, contextId]);
   diffs.forEach((diff) => {
      const key = JSON.stringify(["class-change", epoch, contextId, diff.schoolClass.id]);
      const previous = pendingChanges.get(key);
      pendingChanges.set(key, { scope, diff, before: previous ? previous.before : diff.previousClass ? toClassSnapshot(diff.previousClass) : null });
   });
   await deliverAlerts(CLASS_CHANGE_ALERTS, async (ledger) => {
      const keys = [...pendingChanges].filter(([, pending]) => pending.scope === scope).map(([key]) => key);
      if (!isCurrent()) {
         keys.forEach((key) => pendingChanges.delete(key));
         return;
      }
      const keyed = keys.flatMap((key) => {
         const pending = pendingChanges.get(key);
         if (!pending) return [];
         const expiresAt = parseLocalDateTime(pending.diff.schoolClass.end).getTime();
         if (!(expiresAt > Date.now())) {
            pendingChanges.delete(key);
            return [];
         }
         const state = notificationState(toClassSnapshot(pending.diff.schoolClass));
         // Later changes may have passed silently since an alert sent before this page opened.
         const openedAt = Date.now() - performance.now();
         if (state === (ledger.getState(key, openedAt) ?? notificationState(pending.before))) {
            pendingChanges.delete(key);
            return [];
         }
         const diff: SessionClassDiff = {
            ...pending.diff,
            status: pending.diff.status === "added" && pending.before ? "changed" : pending.diff.status,
            ...(pending.before ? { previousClass: pending.before } : {}),
         };
         return [{ key, pending, state, diff, expiresAt }];
      });
      for (const status of ["added", "changed", "cancelled"] as const) {
         const group = keyed.filter((item) => item.diff.status === status && item.expiresAt > Date.now());
         if (!group.length) continue;
         const body = formatDiffGroup(group.map((item) => item.diff));
         const current = () => isCurrent() && group.every((item) => pendingChanges.get(item.key) === item.pending);
         if (!current()) continue;
         const expiresAt = Math.min(...group.map((item) => item.expiresAt));
         const classId = group.length === 1 ? group[0]?.diff.schoolClass.id : undefined;
         if (!(await deliverNotification(body, `${CLASS_CHANGE_ALERTS.tagPrefix}${randomId()}`, current, expiresAt, classId))) continue;
         group.forEach((item) => {
            ledger.markDelivered(item.key, item.state);
            const latest = pendingChanges.get(item.key);
            if (latest === item.pending) pendingChanges.delete(item.key);
            else if (latest) latest.before = toClassSnapshot(item.diff.schoolClass);
         });
      }
   });
}

/** Describes changes that share one status. */
export function formatDiffGroup(diffs: SessionClassDiff[]) {
   const [first] = diffs;
   if (!first) throw new Error("A notification needs at least one change.");
   return diffs.length === 1 ? formatSingleDiff(first) : `${diffs.length} classes were ${first.status}`;
}

function formatSingleDiff(diff: SessionClassDiff) {
   const schoolClass = diff.schoolClass;
   const previous = diff.previousClass;

   if (diff.status !== "changed") {
      const start = parseLocalDateTime(schoolClass.start);
      return `${schoolClass.title} was ${diff.status}: ${dayLabel.format(start)} ${timeLabel.format(start)}`;
   }

   if (!previous) {
      return `${schoolClass.title} was changed`;
   }

   const detailChange =
      getTextChange(previous.room, schoolClass.room) ??
      getTimeChange(previous.start, previous.end, schoolClass.start, schoolClass.end) ??
      getTextChange(previous.location, schoolClass.location) ??
      getTextChange(previous.teacher, schoolClass.teacher) ??
      getTextChange(previous.title, schoolClass.title) ??
      getTextChange(previous.subject, schoolClass.subject) ??
      getTextChange(previous.description, schoolClass.description);

   return detailChange ? `${schoolClass.title} changed: ${detailChange}` : `${schoolClass.title} was changed`;
}

function getTextChange(previous: string, next: string) {
   return previous === next ? null : `${previous || "Not set"} → ${next || "Not set"}`;
}

function getTimeChange(previousStart: string, previousEnd: string, nextStart: string, nextEnd: string) {
   if (previousStart === nextStart && previousEnd === nextEnd) {
      return null;
   }

   const formatRange = (startValue: string, endValue: string) => {
      const start = parseLocalDateTime(startValue);
      const end = parseLocalDateTime(endValue);
      return `${dayLabel.format(start)} ${timeLabel.format(start)}–${timeLabel.format(end)}`;
   };

   return `${formatRange(previousStart, previousEnd)} → ${formatRange(nextStart, nextEnd)}`;
}
