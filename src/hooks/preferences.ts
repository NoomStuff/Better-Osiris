import { createContext, useContext, type Dispatch, type SetStateAction } from "react";
import type { AgendaFoldingMode } from "../lib/agendaPolicy";
import type { useDevPreview } from "./useDevPreview";
import type { IsoWeekday } from "../lib/date";
import type { GridHourRange } from "../lib/gridHours";
import type { ThemeId } from "../styles/themes/registry";
import type { ViewMode } from "../types/weeks";

/** Squish nudges the agenda and pops the new week in. Slide carries the agenda off with the finger and slides the new week in. */
export type AgendaSwipeStyle = "squish" | "slide";

export interface Preferences {
   agendaFoldingMode: AgendaFoldingMode;
   agendaSwipeStyle: AgendaSwipeStyle;
   devPreview: ReturnType<typeof useDevPreview>;
   gridHours: GridHourRange;
   setAgendaFoldingMode: Dispatch<SetStateAction<AgendaFoldingMode>>;
   setAgendaSwipeStyle: Dispatch<SetStateAction<AgendaSwipeStyle>>;
   setGridHours: Dispatch<SetStateAction<GridHourRange>>;
   setShownWeekdays: Dispatch<SetStateAction<IsoWeekday[]>>;
   setTheme: Dispatch<SetStateAction<ThemeId>>;
   setViewMode: Dispatch<SetStateAction<ViewMode>>;
   shownWeekdays: IsoWeekday[];
   theme: ThemeId;
   viewMode: ViewMode;
}

export const PreferencesContext = createContext<Preferences | null>(null);

export function usePreferences() {
   const preferences = useContext(PreferencesContext);
   if (!preferences) {
      throw new Error("usePreferences requires PreferencesProvider.");
   }
   return preferences;
}
