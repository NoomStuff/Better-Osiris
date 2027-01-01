import { useEffect } from "react";
import { getSchoolName, parseSchool } from "../../shared/school";
import type { OsirisTokenSettings } from "../../shared/weeks";
import { notifyError, notifyWarning } from "../lib/notyf";
import { chooseSchool } from "../lib/sessionStore";

const SCHOOL_PARAM = "school";

export function getSchoolLink(school: string) {
   return `${window.location.origin}/?${SCHOOL_PARAM}=${getSchoolName(school)}`;
}

/** Opens the app for the school a shared link names. It waits for the settings, because a saved token keeps its own school. */
export function useSchoolLink(settings: OsirisTokenSettings | null) {
   useEffect(() => {
      const url = new URL(window.location.href);
      const linked = url.searchParams.get(SCHOOL_PARAM);
      if (!settings || linked === null) return;
      url.searchParams.delete(SCHOOL_PARAM);
      history.replaceState(history.state, "", url);

      const school = parseSchool(linked, settings.ownHosts);
      if (!school) notifyError(null, "The school in this link isn't supported.", false);
      else if (!settings.hasCustomToken) chooseSchool(school);
      else if (school !== settings.school) {
         notifyWarning(`This link is for ${getSchoolName(school)}, but your token is for ${getSchoolName(settings.school)}. Switch schools under Access.`);
      }
   }, [settings]);
}
