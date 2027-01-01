import React from "react";
import { flushSync } from "react-dom";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PreferencesProvider } from "./hooks/PreferencesProvider";
import { hideUpdateReload } from "./lib/appUpdates";
import { watchHandoverLinks } from "./lib/incomingAccess";
import { isAppScriptError } from "./lib/errorSource";
import { attachHoverSupport } from "./lib/hoverSupport";
import { attachKeyboardFocus } from "./lib/keyboardFocus";
import { notifyError } from "./lib/notyf";
import { discardStaleOverlayHistoryEntry } from "./lib/overlayHistory";
import { attachOverlayScrollbar } from "./lib/overlayScrollbar";
import { attachSystemBarColors } from "./lib/systemBarColors";
import { applyTheme, getStoredTheme } from "./lib/theme";
import "@fontsource-variable/quicksand/index.css";
import "virtual:app-icons.css";
import "./styles/global.css";
import "./styles/themes/index.css";

window.addEventListener("error", (event) => {
   if (!isAppScriptError(event.filename, window.location.origin, window.location.href)) {
      return;
   }

   notifyError(event.error ?? event.message, "Unexpected app error.");
});

window.addEventListener("unhandledrejection", (event) => {
   notifyError(event.reason, "Unexpected async error.");
});

const rootElement = document.getElementById("app");

if (!rootElement) {
   throw new Error("Root element #app not found.");
}

watchHandoverLinks();
applyTheme(getStoredTheme());
hideUpdateReload();
attachKeyboardFocus();
attachHoverSupport();
attachSystemBarColors();
attachOverlayScrollbar(document.body);
discardStaleOverlayHistoryEntry();

// The page paints once this script is done, so its first frame already holds the timetable.
flushSync(() =>
   ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
         <ErrorBoundary>
            <PreferencesProvider>
               <App />
            </PreferencesProvider>
         </ErrorBoundary>
      </React.StrictMode>
   )
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
   window.addEventListener(
      "load",
      () => {
         void navigator.serviceWorker.register("/notifications-sw.js").catch(() => {
            // Offline launch is optional when this browser cannot install the public app shell.
         });
      },
      { once: true }
   );
}
