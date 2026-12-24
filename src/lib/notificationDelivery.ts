import { readBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { notifyWarning } from "./notyf";

export const DELIVERY_LEDGER_KEY = "roster-notification-deliveries-v1";
const LEDGER_MAX_AGE_MS = 7 * 86400_000;
const LEDGER_MAX_ENTRIES = 200;
/** Other tabs see a localStorage write slightly later, even when they already hold the lock. */
const LEDGER_SYNC_MS = 250;

export const OPEN_CLASS_EVENT = "openalertedclass";

export function openAlertedClass(classId: string) {
   window.dispatchEvent(new CustomEvent(OPEN_CLASS_EVENT, { detail: classId }));
}

export interface NotificationDeliveryLedger {
   isDelivered(key: string): boolean;
   markDelivered(key: string, state?: string): void;
   getState(key: string, since: number): string | undefined;
}

/** One kind of alert: the setting that turns it on and the tag its notifications start with. */
export interface AlertKind {
   storageKey: string;
   tagPrefix: string;
   failureMessage: string;
}
export const CLASS_CHANGE_ALERTS: AlertKind = {
   storageKey: "roster-class-notifications",
   tagPrefix: "class-change:",
   failureMessage: "This browser could not deliver a class-change notification.",
};
export const CLASS_REMINDER_ALERTS: AlertKind = {
   storageKey: "roster-class-reminders",
   tagPrefix: "class-reminder:",
   failureMessage: "This browser could not deliver a class reminder.",
};

export const isAlertKindEnabled = (kind: AlertKind) => readBrowserStorage("localStorage", kind.storageKey) === "true";

type AlertPermission = NotificationPermission | "unsupported";

export function getAlertPermission(): AlertPermission {
   return !("Notification" in window) ? "unsupported" : window.Notification.permission;
}

let permissionRequest: Promise<NotificationPermission> | null = null;

export async function requestAlertPermission(): Promise<AlertPermission> {
   const permission = getAlertPermission();
   if (permission !== "default") {
      return permission;
   }

   permissionRequest ??= window.Notification.requestPermission().catch(() => "default");
   try {
      return await permissionRequest;
   } finally {
      permissionRequest = null;
   }
}

const failedKinds = new Set<AlertKind>();

/** Runs one kind of alert through the shared queue. A browser that keeps failing is reported once, not on every check. */
export async function deliverAlerts(kind: AlertKind, plan: (ledger: NotificationDeliveryLedger) => Promise<void>) {
   try {
      await runNotificationQueue(plan);
   } catch {
      if (!failedKinds.has(kind)) notifyWarning(kind.failureMessage);
      failedKinds.add(kind);
   }
}

/**
 * All alert kinds share a lock because they write the same delivery ledger.
 * Without Web Locks, serialize within this tab; cross-tab deduplication is best effort.
 */
let localQueue = Promise.resolve();

export async function runNotificationQueue(plan: (ledger: NotificationDeliveryLedger) => Promise<void>): Promise<void> {
   const send = async () => {
      const entries = readDeliveryLedger();
      await plan({
         isDelivered: (key) => Boolean(entries[key]),
         getState: (key, since) => {
            const entry = entries[key];
            return entry && entry.at >= since ? entry.state : undefined;
         },
         markDelivered: (key, state) => {
            Reflect.deleteProperty(entries, key);
            entries[key] = { at: Date.now(), ...(state === undefined ? {} : { state }) };
            writeBrowserStorage("localStorage", DELIVERY_LEDGER_KEY, JSON.stringify(Object.fromEntries(Object.entries(entries).slice(-LEDGER_MAX_ENTRIES))));
         },
      });
   };
   if ("locks" in navigator) {
      await navigator.locks.request("roster-notifications", async () => {
         const before = readBrowserStorage("localStorage", DELIVERY_LEDGER_KEY);
         await send();
         if (readBrowserStorage("localStorage", DELIVERY_LEDGER_KEY) !== before) await new Promise((resolve) => setTimeout(resolve, LEDGER_SYNC_MS));
      });
   } else {
      const pending = localQueue.then(send);
      localQueue = pending.catch(() => {
         // A failed delivery must not block later work.
      });
      await pending;
   }
}

/** Prefer persistent notifications so clicking an alert works after its tab closes. A click opens the class in `classId`. */
export async function deliverNotification(body: string, tag: string, isCurrent: () => boolean, expiresAt?: number, classId?: string): Promise<boolean> {
   const current = () => isCurrent() && (expiresAt === undefined || expiresAt > Date.now());
   if (!current()) return false;
   const options: NotificationOptions = { body, tag, requireInteraction: false, data: { expiresAt, classId }, icon: "/favicon.svg" };
   if ("serviceWorker" in navigator) {
      try {
         const registration = await getWorkerRegistration();
         if (!current()) return false;
         await registration.showNotification("Better Osiris", options);
         if (!current()) await closeNotifications((notification) => notification.tag === tag);
         return true;
      } catch {
         // Some desktop browsers support constructor notifications even when workers fail.
      }
   }
   if (!current()) return false;
   const notification = new window.Notification("Better Osiris", options);
   notification.onclick = () => {
      notification.close();
      window.focus();
      if (classId) openAlertedClass(classId);
   };
   directNotifications.add(notification);
   notification.onclose = () => directNotifications.delete(notification);
   return true;
}

const directNotifications = new Set<Notification>();

/** Called on the clock and on resume. Browsers cannot guarantee cleanup while suspended. */
export async function closeNotifications(shouldClose: (notification: Notification) => boolean) {
   for (const notification of directNotifications) {
      if (shouldClose(notification)) {
         // The entry must stop being tracked even when a Notification shim lacks close().
         directNotifications.delete(notification);
         (notification as Partial<Notification>).close?.();
      }
   }
   if (!("serviceWorker" in navigator)) return;
   try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return;
      for (const notification of await registration.getNotifications()) {
         if (shouldClose(notification)) notification.close();
      }
   } catch {
      // Cleanup is best effort when permission was revoked or the worker is unavailable.
   }
}

export function isNotificationExpired(notification: Pick<Notification, "data">, now = Date.now()) {
   const data: unknown = notification.data;
   return typeof data === "object" && data !== null && "expiresAt" in data && typeof data.expiresAt === "number" && data.expiresAt <= now;
}

let workerRegistration: Promise<ServiceWorkerRegistration> | undefined;

function getWorkerRegistration() {
   workerRegistration ??= (async () => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
         return await Promise.race([
            navigator.serviceWorker.register("/notifications-sw.js").then(async () => navigator.serviceWorker.ready),
            new Promise<never>((_, reject) => {
               timeout = setTimeout(() => reject(new Error("Notification worker did not activate")), 10_000);
            }),
         ]);
      } finally {
         clearTimeout(timeout);
      }
   })().catch((error: unknown) => {
      workerRegistration = undefined;
      throw error;
   });
   return workerRegistration;
}

interface DeliveryEntry {
   at: number;
   state?: string;
}

function readDeliveryLedger(): Record<string, DeliveryEntry> {
   try {
      const parsed: unknown = JSON.parse(readBrowserStorage("localStorage", DELIVERY_LEDGER_KEY) ?? "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
         return Object.fromEntries(
            Object.entries(parsed).filter((entry): entry is [string, DeliveryEntry] => {
               const value: unknown = entry[1];
               return (
                  typeof value === "object" &&
                  value !== null &&
                  "at" in value &&
                  typeof value.at === "number" &&
                  value.at > Date.now() - LEDGER_MAX_AGE_MS &&
                  (!("state" in value) || typeof value.state === "string")
               );
            })
         );
      }
   } catch {
      /* Corrupt delivery history must not prevent alerts. */
   }
   return {};
}
