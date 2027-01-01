import { TIMETABLE_PAGE } from "../../shared/timetableRequest";
import { readClipboard } from "../lib/clipboard";
import { Button } from "./Button";

export interface TokenRenewalProps {
   school: string;
   isSaving: boolean;
   onPaste: (text: string) => Promise<void>;
   /** The browser kept the clipboard to itself, so the user pastes into the field instead. */
   onPasteByHand: () => void;
}

/** Renewing happens on top of the timetable, which stays readable the whole time. */
export function TokenRenewal({ school, isSaving, onPaste, onPasteByHand }: TokenRenewalProps) {
   const paste = async () => {
      const text = await readClipboard();
      if (text === null) onPasteByHand();
      else await onPaste(text);
   };

   return (
      <>
         <Button onClick={() => window.open(`https://${school}${TIMETABLE_PAGE}`, "_blank", "noopener,noreferrer")}>Open OSIRIS</Button>
         <Button variant="warning" disabled={isSaving} onClick={() => void paste()}>
            {isSaving ? "Checking..." : "Paste token"}
         </Button>
      </>
   );
}
