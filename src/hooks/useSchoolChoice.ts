import { useState } from "react";
import { getSchoolName, parseSchool } from "../../shared/school";
import { chooseSchool, getTokenSchool } from "../lib/sessionStore";
import { useOsirisTokenSettings } from "./useOsirisTokenSettings";

/** The school the next token is for. With a token saved it stays a draft, because only a new token can switch schools. */
export function useSchoolChoice() {
   const { settings, chosenSchool, weeksResetKey } = useOsirisTokenSettings();
   const current = getTokenSchool({ settings, chosenSchool });
   const [draft, setDraft] = useState<{ text: string; current: string | null; revision: number } | null>(null);
   // Another school or token arrived in the meantime, which answers the draft.
   const typed = draft?.current === current && draft.revision === weeksResetKey ? draft.text : null;
   const ownHosts = settings?.ownHosts ?? [];
   const school = typed === null ? current : parseSchool(typed, ownHosts);

   return {
      school,
      isDefault: school !== null && school === settings?.defaultSchool,
      text: typed ?? (current ? getSchoolName(current) : ""),
      isSwitching: settings?.hasCustomToken === true && school !== null && school !== settings.school,
      change: (text: string) => {
         const host = parseSchool(text, ownHosts);
         const isChosen = host !== null && settings?.hasCustomToken === false;
         if (isChosen) chooseSchool(host);
         setDraft({ text, current: isChosen ? host : current, revision: weeksResetKey });
      },
   };
}
export type SchoolChoice = ReturnType<typeof useSchoolChoice>;
