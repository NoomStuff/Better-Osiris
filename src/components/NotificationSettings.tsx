import { useAlertPreference } from "../hooks/useAlertPreference";
import { CLASS_CHANGE_ALERTS } from "../lib/notificationDelivery";
import { ClassReminderSettings } from "./ClassReminderSettings";
import { SettingsCard, SettingsItem } from "./SettingsCard";
import { ToggleSwitch } from "./ToggleSwitch";

export function NotificationSettings() {
   const notifications = useAlertPreference(CLASS_CHANGE_ALERTS);
   const notificationDetail = !notifications.isSupported
      ? "This browser can't show notifications. On iPhone or iPad, add this app to your Home Screen first."
      : notifications.isBlocked
        ? "Notifications are blocked in your browser settings."
        : "Only works while the app is open. In the background, alerts can be late or missing.";

   return (
      <>
         <SettingsCard>
            <SettingsItem
               title="Class changes"
               detail="New, changed and cancelled classes"
               detailId="class-changes-detail"
               control={
                  <ToggleSwitch
                     checked={notifications.enabled}
                     label="Notify me about class changes"
                     aria-describedby="notification-settings-detail class-changes-detail"
                     aria-busy={notifications.isUpdating}
                     disabled={!notifications.isSupported || notifications.isBlocked || notifications.isUpdating}
                     onCheckedChange={(enabled) => void notifications.setEnabled(enabled)}
                  />
               }
            />
            <ClassReminderSettings />
         </SettingsCard>
         <p id="notification-settings-detail" className="settings-card__footnote">
            {notificationDetail}
         </p>
      </>
   );
}
