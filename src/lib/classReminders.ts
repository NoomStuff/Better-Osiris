import type { Class } from "../types/weeks";
import { parseLocalDateTime } from "./date";
import { isClassPushActive, notePageAlert, readPushedStart } from "./classPush";
import {
   CLASS_REMINDER_ALERTS,
   closeNotifications,
   deliverAlerts,
   deliverNotification,
   getAlertPermission,
   isAlertKindEnabled,
   isNotificationExpired,
} from "./notificationDelivery";
import { getReminderMinutes } from "./reminderMinutes";
import { getSessionEpoch } from "./sessionStore";

const PUSH_GRACE_MINUTES = 1;

/** How long before class this page alerts. When the server sends the alert, the page only steps in for one that is late. */
export function getPageReminderMinutes() {
   const minutes = getReminderMinutes();
   return isClassPushActive() ? minutes - Math.min(PUSH_GRACE_MINUTES, minutes / 2) : minutes;
}

export function isClassReminderDue(item: Class, minutes: number, now: number) {
   const start = parseLocalDateTime(item.start).getTime();
   return item.status !== "cancelled" && start > now && start - minutes * 60_000 <= now;
}

/**
 * Time in ms until the next scheduler obligation (a reminder becoming due, or a reminder
 * expiring), or null when nothing is pending and events must wake the scheduler instead.
 */
export function getNextReminderCheckDelay(classes: Class[], leadMs: number, now: number): number | null {
   let next: number | null = null;
   for (const item of classes) {
      if (item.status === "cancelled") continue;
      for (const moment of [parseLocalDateTime(item.start).getTime() - leadMs, parseLocalDateTime(item.end).getTime()]) {
         const delay = moment - now;
         if (delay <= 0) continue;
         next = next === null ? delay : Math.min(next, delay);
      }
   }
   return next;
}

/** Simultaneous classes keep their reminders; only a later start replaces them. */
export function getClassReminderExpiry(item: Class, classes: Class[], minutes: number) {
   const start = parseLocalDateTime(item.start).getTime();
   return classes.reduce((expiry, next) => {
      const nextStart = parseLocalDateTime(next.start).getTime();
      return next.status !== "cancelled" && nextStart > start ? Math.min(expiry, nextStart - minutes * 60_000) : expiry;
   }, parseLocalDateTime(item.end).getTime());
}

export function getClassReminderBody(item: Pick<Class, "title" | "room" | "start">, now: number) {
   const minutes = Math.max(1, Math.ceil((parseLocalDateTime(item.start).getTime() - now) / 60_000));
   const room = item.room.trim();
   return `${item.title} starts in ${minutes} minute${minutes === 1 ? "" : "s"}${room ? ` in room ${room}` : ""}`;
}

export async function notifyUpcomingClasses(classes: Class[], contextId: string, isActive: () => boolean) {
   if (!isActive()) return;
   const epoch = getSessionEpoch();
   const current = () => isActive() && epoch === getSessionEpoch() && isAlertKindEnabled(CLASS_REMINDER_ALERTS) && getAlertPermission() === "granted";
   const getKey = (item: Class) => JSON.stringify([contextId, item.id, item.start]);
   const getExpiry = (item: Class) => getClassReminderExpiry(item, classes, getReminderMinutes());
   await closeNotifications((notification) => {
      if (!isActive()) return false;
      if (isNotificationExpired(notification)) return true;
      if (!notification.tag.startsWith(CLASS_REMINDER_ALERTS.tagPrefix)) return false;
      const item = classes.find((candidate) => notification.tag === `${CLASS_REMINDER_ALERTS.tagPrefix}${getKey(candidate)}`);
      return !current() || !item || item.status === "cancelled" || getExpiry(item) <= Date.now();
   });
   if (!current()) return;
   await deliverAlerts(CLASS_REMINDER_ALERTS, async (ledger) => {
      const due = (item: Class) => current() && isClassReminderDue(item, getPageReminderMinutes(), Date.now());
      const waiting = classes.filter((item) => !ledger.isDelivered(getKey(item)) && due(item));
      if (waiting.length === 0) return;
      const pushedStart = await readPushedStart();
      for (const item of waiting) {
         const key = getKey(item);
         const start = parseLocalDateTime(item.start).getTime();
         if (start === pushedStart) continue;
         const body = getClassReminderBody(item, Date.now());
         const isDelivered = await deliverNotification(body, `${CLASS_REMINDER_ALERTS.tagPrefix}${key}`, () => due(item), getExpiry(item), item.id);
         if (!isDelivered) continue;
         ledger.markDelivered(key);
         await notePageAlert(start);
      }
   });
}
