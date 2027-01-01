import type { ClassAlertRequest, ClassAlertResponse, ClassAlertSettings } from "../../shared/alerts";
import { fetchWithTimeout, readJsonResponse } from "../api/fetch";
import { readBrowserStorage, removeBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { CLASS_REMINDER_ALERTS, closeNotifications, getAlertPermission, getWorkerRegistration, isAlertKindEnabled } from "./notificationDelivery";
import { getReminderMinutes } from "./reminderMinutes";
import { getSessionSnapshot } from "./sessionStore";

/** Set while the server has wake-ups planned for this device. Without it an open page sends the alerts on its own. */
const ACTIVE_KEY = "roster-class-push";
export const CLASS_PUSH_EVENT = "classpushchange";
const PUSH_TAG_PREFIX = "class-push:";

export const isClassPushActive = () => readBrowserStorage("localStorage", ACTIVE_KEY) === "true";

let running = Promise.resolve();
let next: Promise<void> | null = null;

/** Makes the server's wake-ups match the settings and the token of this device. Calls that wait for the same run share it. */
export function syncClassPush() {
   next ??= running.then(() => {
      next = null;
      running = sync().catch(() => setActive(false));
      return running;
   });
   return next;
}

async function sync() {
   const { settings } = getSessionSnapshot();
   if (!settings || !("PushManager" in window) || !("serviceWorker" in navigator)) return;
   const isWanted = settings.hasBearerToken && isAlertKindEnabled(CLASS_REMINDER_ALERTS) && getAlertPermission() === "granted";
   if (!isWanted) return stop();

   const publicKey = await fetchPublicKey();
   const registration = publicKey ? await getWorkerRegistration() : null;
   const subscription = publicKey && registration ? await subscribe(registration, publicKey) : null;
   setActive(subscription !== null && (await planAlerts(subscription)));
}

async function stop() {
   setActive(false);
   const registration = await navigator.serviceWorker.getRegistration();
   const subscription = await registration?.pushManager.getSubscription();
   if (!subscription) return;
   await closeNotifications(({ tag }) => tag.startsWith(PUSH_TAG_PREFIX));
   const target = subscription.toJSON();
   // The push service refuses a subscription that is gone, which also ends any wake-up the server couldn't cancel.
   await subscription.unsubscribe();
   await send("DELETE", { subscription: target });
}

async function fetchPublicKey() {
   const response = await fetchWithTimeout("/api/alerts");
   return response.ok ? ((await response.json()) as ClassAlertSettings).publicKey : null;
}

async function subscribe({ pushManager, waiting }: ServiceWorkerRegistration, publicKey: string) {
   const existing = await pushManager.getSubscription();
   if (existing && hasKey(existing, publicKey)) return existing;
   // The worker that still runs may be from before alerts could be pushed. The next start of the app runs the new one.
   if (waiting) return null;
   await existing?.unsubscribe();
   return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
}

/** The key changes with the server's COOKIE_SECRET, and a subscription only takes pushes signed with the one it was made with. */
function hasKey({ options }: PushSubscription, publicKey: string) {
   const key = options.applicationServerKey;
   if (!key) return true;
   const text = btoa(String.fromCharCode(...new Uint8Array(key)));
   return text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "") === publicKey;
}

async function planAlerts(subscription: PushSubscription) {
   const response = await send("POST", { subscription, leadMinutes: getReminderMinutes() });
   return response.ok && ((await readJsonResponse(response, "Alerts API")) as ClassAlertResponse).isPlanned;
}

function send(method: "POST" | "DELETE", body: Partial<ClassAlertRequest>) {
   return fetchWithTimeout("/api/alerts", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

function setActive(active: boolean) {
   if (active === isClassPushActive()) return;
   if (active) writeBrowserStorage("localStorage", ACTIVE_KEY, "true");
   else removeBrowserStorage("localStorage", ACTIVE_KEY);
   window.dispatchEvent(new Event(CLASS_PUSH_EVENT));
}

/** The worker and an open page each note the class they alerted for, so the second one stays quiet. */
const openAlertNotes = () => caches.open("osiris-alerts");

export async function readPushedStart() {
   try {
      return Number(await (await (await openAlertNotes()).match("/pushed"))?.text()) || 0;
   } catch {
      return 0;
   }
}

export async function notePageAlert(start: number) {
   try {
      await (await openAlertNotes()).put("/page", new Response(String(start)));
   } catch {
      // Without the note, a push that comes late makes a second sound.
   }
}
