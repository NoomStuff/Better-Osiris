import { useCallback, useEffect, useState } from "react";
import { writeBrowserStorage } from "../lib/browserStorage";
import { closeNotifications, getAlertPermission, isAlertKindEnabled, requestAlertPermission, type AlertKind } from "../lib/notificationDelivery";
import { notifyWarning } from "../lib/notyf";

function readState(kind: AlertKind) {
   const permission = getAlertPermission();
   return { enabled: isAlertKindEnabled(kind) && permission === "granted", permission };
}

export function useAlertPreference(kind: AlertKind) {
   const [{ enabled, permission }, setState] = useState(() => readState(kind));
   const [isUpdating, setIsUpdating] = useState(false);

   useEffect(() => {
      const update = () => setState(readState(kind));
      window.addEventListener("storage", update);
      window.addEventListener("notificationpreferenceschange", update);
      window.addEventListener("focus", update);
      document.addEventListener("visibilitychange", update);
      return () => {
         window.removeEventListener("storage", update);
         window.removeEventListener("notificationpreferenceschange", update);
         window.removeEventListener("focus", update);
         document.removeEventListener("visibilitychange", update);
      };
   }, [kind]);

   const setEnabled = useCallback(
      async (nextEnabled: boolean) => {
         if (!nextEnabled) {
            writeBrowserStorage("localStorage", kind.storageKey, "false");
            void closeNotifications((notification) => notification.tag.startsWith(kind.tagPrefix) && !isAlertKindEnabled(kind));
            window.dispatchEvent(new Event("notificationpreferenceschange"));
            setState((current) => ({ ...current, enabled: false }));
            return;
         }

         setIsUpdating(true);
         try {
            const nextPermission = await requestAlertPermission();
            const isGranted = nextPermission === "granted";
            writeBrowserStorage("localStorage", kind.storageKey, String(isGranted));
            window.dispatchEvent(new Event("notificationpreferenceschange"));
            setState({ enabled: isGranted, permission: nextPermission });

            if (!isGranted) {
               notifyWarning(nextPermission === "denied" ? "Notifications are blocked in your browser settings." : "Notifications were not enabled.");
            }
         } finally {
            setIsUpdating(false);
         }
      },
      [kind]
   );

   return {
      enabled,
      isBlocked: permission === "denied",
      isSupported: permission !== "unsupported",
      isUpdating,
      setEnabled,
   };
}
