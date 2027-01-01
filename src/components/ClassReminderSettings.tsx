import { useEffect, useState } from "react";
import { useAlertPreference } from "../hooks/useAlertPreference";
import { CLASS_REMINDER_ALERTS } from "../lib/notificationDelivery";
import { REMINDER_MINUTES_KEY, getReminderMinutes } from "../lib/reminderMinutes";
import { writeBrowserStorage } from "../lib/browserStorage";
import { ToggleSwitch } from "./ToggleSwitch";
import { NumberField } from "./NumberField";
import { SettingsItem } from "./SettingsCard";

export function ClassReminderSettings() {
   const preference = useAlertPreference(CLASS_REMINDER_ALERTS);
   const [minutes, setMinutes] = useState(getReminderMinutes);
   useEffect(() => {
      const update = () => setMinutes(getReminderMinutes());
      window.addEventListener("storage", update);
      return () => window.removeEventListener("storage", update);
   }, []);
   return (
      <SettingsItem
         title="Class starts"
         detail="A heads-up before class"
         detailId="class-starts-detail"
         control={
            <div className="settings-item__controls">
               <NumberField
                  label="Minutes before class"
                  value={minutes}
                  unit="min"
                  min={1}
                  max={60}
                  onChange={(value) => {
                     writeBrowserStorage("localStorage", REMINDER_MINUTES_KEY, String(value));
                     setMinutes(value);
                     window.dispatchEvent(new Event("notificationpreferenceschange"));
                  }}
               />
               <ToggleSwitch
                  checked={preference.enabled}
                  label="Notify me before class starts"
                  aria-describedby="class-starts-detail"
                  aria-busy={preference.isUpdating}
                  disabled={!preference.isSupported || preference.isBlocked || preference.isUpdating}
                  onCheckedChange={(enabled) => void preference.setEnabled(enabled)}
               />
            </div>
         }
      />
   );
}
