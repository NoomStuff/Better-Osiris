import { MAX_LEAD_MINUTES } from "../../shared/alerts";
import { readBrowserStorage } from "./browserStorage";

export const REMINDER_MINUTES_KEY = "roster-reminder-minutes";

export function getReminderMinutes() {
   const value = Number(readBrowserStorage("localStorage", REMINDER_MINUTES_KEY) ?? 5);
   return Number.isInteger(value) && value >= 1 && value <= MAX_LEAD_MINUTES ? value : 5;
}
