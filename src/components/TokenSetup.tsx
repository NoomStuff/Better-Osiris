import { useCallback, useMemo, type ReactNode } from "react";
import { TIMETABLE_PAGE } from "../../shared/timetableRequest";
import { notifyWarning } from "../lib/notyf";
import { buildTokenBookmark } from "../lib/tokenBookmark";
import "./TokenSetup.css";

interface TokenSetupProps {
   school: string | null;
   ownHosts: readonly string[];
   schoolButton: ReactNode;
}

const BAR_SHORTCUT = navigator.userAgent.includes("Mac") ? "Cmd+Shift+B" : "Ctrl+Shift+B";

/** The way in on a computer: a bookmark that finds the token on the OSIRIS page and hands it over. */
export function TokenSetup({ school, ownHosts, schoolButton }: TokenSetupProps) {
   const bookmark = useMemo(() => buildTokenBookmark(window.location.origin, ownHosts), [ownHosts]);
   // React refuses script addresses in href, and this one only ever runs as a bookmark.
   const setAddress = useCallback((link: HTMLAnchorElement | null) => link?.setAttribute("href", bookmark), [bookmark]);

   return (
      <ol className="token-setup">
         <li>
            <p>
               Drag this to your bookmarks bar.
               <small>No bar? Press {BAR_SHORTCUT}.</small>
            </p>
            <a
               ref={setAddress}
               className="token-setup__bookmark"
               draggable
               onClick={(event) => {
                  event.preventDefault();
                  notifyWarning("Not here! Drag it to your bookmarks bar and click it in OSIRIS.");
               }}
            >
               <i className="fa-solid fa-bookmark" aria-hidden="true" />
               Send to Better Osiris
            </a>
         </li>
         <li>
            <p>
               {school ? (
                  <a className="link" href={`https://${school}${TIMETABLE_PAGE}`} target="_blank" rel="noreferrer">
                     Open OSIRIS
                  </a>
               ) : (
                  "Open OSIRIS"
               )}
               , log in and click the bookmark.
            </p>
            {schoolButton}
         </li>
      </ol>
   );
}
