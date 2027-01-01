import { useCallback, useState } from "react";
import { getHandoverLink } from "../../shared/handoverLink";
import { getSchoolName } from "../../shared/school";
import type { AccessArrival } from "../hooks/useAccessArrival";
import { copyLink } from "../lib/clipboard";
import { isBrowserBesideHomeScreen } from "../lib/device";
import type { IncomingAccess } from "../lib/incomingAccess";
import { ConfirmDialog } from "./ConfirmDialog";
import { HandoverPanel } from "./HandoverPanel";

function getQuestion(offer: IncomingAccess, savedSchool: string | null) {
   if (offer.kind === "token") {
      const school = getSchoolName(offer.access.school);
      const isSameSchool = offer.access.school === savedSchool;
      return {
         title: "Replace your saved token?",
         detail: isSameSchool ? `OSIRIS sent a new one for ${school}.` : `You have one for ${getSchoolName(savedSchool ?? "")}. The new one is for ${school}.`,
         confirmLabel: "Replace",
      };
   }
   return savedSchool
      ? {
           title: "Replace the timetable on this device?",
           detail: `It now shows the one from ${getSchoolName(savedSchool)}. Only continue if you made this link yourself.`,
           confirmLabel: "Replace",
        }
      : {
           title: "Is this your own timetable?",
           detail: "This link comes from a device that already has it. Got it from a friend? Then it opens their timetable, not yours.",
           confirmLabel: "Yes, open it",
        };
}

/** Asks before a timetable from elsewhere is saved, and points at the next device once the first one works. */
export function AccessArrivalDialogs({ arrival }: { arrival: AccessArrival }) {
   const { offer, savedSchool, nextDevice, accept, dismissOffer, dismissNextDevice } = arrival;
   const [isAccepting, setIsAccepting] = useState(false);
   const [isCodeOpen, setIsCodeOpen] = useState(false);
   const closeCode = useCallback(() => setIsCodeOpen(false), []);
   const question = offer && getQuestion(offer, savedSchool);

   const confirm = async () => {
      if (!offer) return;
      setIsAccepting(true);
      await accept(offer);
      setIsAccepting(false);
   };

   return (
      <>
         {offer && question ? (
            <ConfirmDialog isOpen {...question} cancelLabel="No" isConfirming={isAccepting} onCancel={dismissOffer} onConfirm={() => void confirm()}>
               {offer.kind === "handover" && isBrowserBesideHomeScreen() ? (
                  <p>
                     Already have the app on your home screen?{" "}
                     <button
                        type="button"
                        className="link"
                        onClick={() => void copyLink(getHandoverLink(window.location.origin, offer.code), "Copied. Open the app and paste it there.")}
                     >
                        Copy it for the app
                     </button>
                  </p>
               ) : null}
            </ConfirmDialog>
         ) : null}
         <ConfirmDialog
            isOpen={nextDevice === "home-screen"}
            title="Now make it an app"
            detail="Open the Share menu and pick Add to Home Screen. Your timetable comes along."
            cancelLabel="Got it"
            onCancel={dismissNextDevice}
         />
         <ConfirmDialog
            isOpen={nextDevice === "phone"}
            title="Your timetable is in"
            detail="Want it on your phone too? All it has to do is scan a code."
            cancelLabel="Not now"
            confirmLabel="Show the code"
            onCancel={dismissNextDevice}
            onConfirm={() => {
               dismissNextDevice();
               setIsCodeOpen(true);
            }}
         />
         {isCodeOpen ? <HandoverPanel onClose={closeCode} /> : null}
      </>
   );
}
