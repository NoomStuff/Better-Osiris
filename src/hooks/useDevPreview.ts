import { useCallback } from "react";
import { DEV_CLASS_STATUS_PREVIEW_MODES, type DevClassStatusPreviewMode } from "../lib/devStatusPreview";
import { booleanCodec, enumCodec, usePersistentState, type StorageCodec } from "./usePersistentState";

const statusPreviewCodec = enumCodec<DevClassStatusPreviewMode>(
   DEV_CLASS_STATUS_PREVIEW_MODES.map((mode) => mode.id),
   "none"
);
const timeOverrideCodec: StorageCodec<Date | null> = {
   read: (stored) => {
      const date = new Date(stored ?? "");
      return Number.isNaN(date.getTime()) ? null : date;
   },
   write: (date) => date?.toISOString() ?? "",
};

export function useDevPreview() {
   const [isSwitchedOn, setIsSwitchedOn] = usePersistentState("roster-devtools-enabled", booleanCodec);
   const [timeOverride, changeTimeOverride] = usePersistentState("roster-devtools-time-override", timeOverrideCodec);
   const [statusPreviewMode, setStatusPreviewMode] = usePersistentState("roster-devtools-status-preview", statusPreviewCodec);
   const isEnabled = import.meta.env.VITE_DEV_TOOLS && isSwitchedOn;

   const toggle = useCallback(
      (enabled: boolean) => {
         setIsSwitchedOn(enabled);
         if (!enabled) changeTimeOverride(null);
      },
      [changeTimeOverride, setIsSwitchedOn]
   );

   return {
      isEnabled,
      statusPreviewMode: isEnabled ? statusPreviewMode : "none",
      timeOverride: isEnabled ? timeOverride : null,
      toggle,
      changeTimeOverride,
      setStatusPreviewMode,
   };
}
