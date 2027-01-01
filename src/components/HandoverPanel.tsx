import { useCallback, useEffect, useRef, useState } from "react";
import type { Handover } from "../../shared/weeks";
import { createHandover } from "../api/settings";
import { useClock } from "../hooks/useClock";
import { usePanelClose } from "../hooks/usePanelClose";
import { copyLink } from "../lib/clipboard";
import { canDragToBookmarks } from "../lib/device";
import { notifyError } from "../lib/notyf";
import { Button } from "./Button";
import { OverlayPanel } from "./OverlayPanel";
import "./HandoverPanel.css";

interface ActiveHandover extends Handover {
   expiresAt: number;
}

/** Shows a code that opens this timetable on another device of the same user. */
export function HandoverPanel({ onClose }: { onClose: () => void }) {
   const { isClosing, close } = usePanelClose(true, onClose);
   const [handover, setHandover] = useState<ActiveHandover | null>(null);
   const [hasFailed, setHasFailed] = useState(false);
   const isMounted = useRef(true);
   const now = useClock(1_000);
   // The clock ticks once a second, so right after loading it can still be behind the moment the code arrived.
   const msLeft = handover ? Math.min(handover.expiresInMs, handover.expiresAt - now.getTime()) : 0;
   const secondsLeft = Math.max(0, Math.ceil(msLeft / 1_000));
   const isUsable = handover !== null && secondsLeft > 0;

   const load = useCallback(async () => {
      try {
         const created = await createHandover();
         if (!isMounted.current) return;
         setHandover({ ...created, expiresAt: Date.now() + created.expiresInMs });
         setHasFailed(false);
      } catch (error) {
         if (!isMounted.current) return;
         setHasFailed(true);
         notifyError("Couldn't make a code. Try again in a moment.", undefined, true, error);
      }
   }, []);
   useEffect(() => {
      isMounted.current = true;
      const timer = window.setTimeout(() => void load(), 0);
      return () => {
         isMounted.current = false;
         window.clearTimeout(timer);
      };
   }, [load]);

   return (
      <OverlayPanel
         className="handover-panel"
         closeLabel="Close the code"
         showCloseButton
         closeOnSwipeDown
         labelledBy="handover-title"
         isClosing={isClosing}
         onClose={close}
      >
         <header className="overlay-panel__header">
            <h2 id="handover-title">Add your own device</h2>
         </header>
         <div className="handover-panel__body">
            <p>{canDragToBookmarks() ? "Scan this with your phone's camera." : "Copy the link and open it on your other device, or scan the code with it."}</p>
            <div className="handover-panel__code" data-usable={isUsable}>
               {handover ? <img src={`data:image/svg+xml,${encodeURIComponent(handover.image)}`} alt="QR code with the link" /> : null}
               {isUsable ? null : handover || hasFailed ? (
                  <Button variant="primary" onClick={() => void load()}>
                     New code
                  </Button>
               ) : (
                  <span className="spinner" />
               )}
            </div>
            <div className="handover-panel__actions">
               <span>{isUsable ? `Works for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}` : handover ? "Expired" : null}</span>
               <Button disabled={!isUsable} onClick={() => handover && void copyLink(handover.link, "Copied. Open it on your own device.")}>
                  Copy link for myself
               </Button>
            </div>
            <p>
               <strong>Only for you.</strong> A friend who opens this keeps your timetable for good. The link for friends is under School.
            </p>
         </div>
      </OverlayPanel>
   );
}
