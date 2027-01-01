import { useSyncExternalStore } from "react";
import { CLASS_PUSH_EVENT, isClassPushActive } from "../lib/classPush";

const EVENTS = [CLASS_PUSH_EVENT, "storage"];

function subscribe(onChange: () => void) {
   EVENTS.forEach((name) => window.addEventListener(name, onChange));
   return () => EVENTS.forEach((name) => window.removeEventListener(name, onChange));
}

export const useClassPushActive = () => useSyncExternalStore(subscribe, isClassPushActive);
