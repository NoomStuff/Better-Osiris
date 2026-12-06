import { useCallback } from "react";
import { usePreferences, type AgendaSwipeStyle } from "../hooks/preferences";
import type { AgendaFoldingMode } from "../lib/agendaPolicy";
import type { IsoWeekday } from "../lib/date";
import { DEFAULT_GRID_HOURS, formatGridHour, GRID_HOUR_MAX, GRID_HOUR_MIN, type GridHourRange } from "../lib/gridHours";
import { DEFAULT_SHOWN_WEEKDAYS, ISO_WEEKDAYS } from "../lib/weekLayout";
import { ActionButtons, ActionSelector, type ActionOption } from "./ActionGroup";
import { Button } from "./Button";
import { RangeSlider } from "./RangeSlider";
import { SettingsCard, SettingsItem } from "./SettingsCard";

interface TimetableSettingsProps {
   isSmartDaysReady: boolean;
   smartGridHours: GridHourRange;
   smartWeekdays: IsoWeekday[];
}

const AGENDA_FOLDING_OPTIONS: readonly ActionOption<AgendaFoldingMode>[] = [
   { id: "single", label: "Single", tooltip: "Open only the day of your next class across all weeks" },
   { id: "smart", label: "Smart", tooltip: "Open days with classes and today; close past days only in the home week" },
   { id: "all", label: "All", tooltip: "Open every day automatically" },
];

const AGENDA_SWIPE_OPTIONS: readonly ActionOption<AgendaSwipeStyle>[] = [
   { id: "squish", label: "Squish", tooltip: "The agenda gives a little, then the new week pops in" },
   { id: "slide", label: "Slide", tooltip: "The agenda follows your finger off screen and the new week slides in" },
];

// January 1st 2024 is a Monday, so ISO weekday N is that month's Nth day. The names are
// timezone-independent and must not touch the roster zone: the dialog can mount before the
// server has declared it.
const WEEKDAY_LABEL_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const WEEKDAY_LABELS: readonly string[] = ISO_WEEKDAYS.map((weekday) => WEEKDAY_LABEL_FORMAT.format(new Date(Date.UTC(2024, 0, weekday))));

/** Week swipes listen to touch events, so the setting only matters on a touchscreen. */
const HAS_TOUCH = window.matchMedia("(any-pointer: coarse)").matches;

export function TimetableSettings({ isSmartDaysReady, smartGridHours, smartWeekdays }: TimetableSettingsProps) {
   const { agendaFoldingMode, agendaSwipeStyle, gridHours, setAgendaFoldingMode, setAgendaSwipeStyle, setGridHours, setShownWeekdays, shownWeekdays } =
      usePreferences();

   const toggleWeekday = useCallback(
      (weekday: IsoWeekday) => {
         if (shownWeekdays.length === 1 && shownWeekdays.includes(weekday)) {
            return;
         }

         const next = shownWeekdays.includes(weekday) ? shownWeekdays.filter((shown) => shown !== weekday) : [...shownWeekdays, weekday].sort((a, b) => a - b);

         setShownWeekdays(next);
      },
      [setShownWeekdays, shownWeekdays]
   );

   const applySmartWeekdays = useCallback(
      () => setShownWeekdays(smartWeekdays.length > 0 ? smartWeekdays : [...DEFAULT_SHOWN_WEEKDAYS]),
      [setShownWeekdays, smartWeekdays]
   );
   const showMondayToFriday = useCallback(() => setShownWeekdays([...DEFAULT_SHOWN_WEEKDAYS]), [setShownWeekdays]);

   return (
      <SettingsCard>
         <SettingsItem
            title="Shown days"
            control={
               <ActionButtons
                  label="Shown days actions"
                  actions={[
                     { id: "smart", label: "Smart", tooltip: "Only show weekdays with classes", disabled: !isSmartDaysReady, onPress: applySmartWeekdays },
                     { id: "default", label: "Default", tooltip: "Show Monday through Friday", onPress: showMondayToFriday },
                  ]}
               />
            }
         >
            <div className="weekday-picker" role="group" aria-label="Shown weekdays">
               {ISO_WEEKDAYS.map((weekday) => {
                  const isShown = shownWeekdays.includes(weekday);
                  const isLastShownDay = isShown && shownWeekdays.length === 1;

                  return (
                     <Button
                        key={weekday}
                        className="weekday-picker__option"
                        title={isLastShownDay ? "At least one day must stay shown" : undefined}
                        aria-pressed={isShown}
                        data-shown={isShown}
                        disabled={isLastShownDay}
                        onClick={() => toggleWeekday(weekday)}
                     >
                        {WEEKDAY_LABELS[weekday - 1]}
                     </Button>
                  );
               })}
            </div>
         </SettingsItem>

         <SettingsItem
            title="Grid hours"
            control={
               <ActionButtons
                  label="Grid hours actions"
                  actions={[
                     {
                        id: "smart",
                        label: "Smart",
                        tooltip: "Fit the hours to your loaded classes",
                        disabled: !isSmartDaysReady,
                        onPress: () => setGridHours(smartGridHours),
                     },
                     { id: "default", label: "Default", tooltip: "Show 08:00 to 18:00", onPress: () => setGridHours(DEFAULT_GRID_HOURS) },
                  ]}
               />
            }
         >
            <RangeSlider
               label="Shown hours"
               min={GRID_HOUR_MIN}
               max={GRID_HOUR_MAX}
               step={1}
               value={gridHours}
               startLabel="Grid start time"
               endLabel="Grid end time"
               formatValue={formatGridHour}
               onChange={setGridHours}
            />
         </SettingsItem>

         <SettingsItem
            title="Agenda folding"
            detail="Which days start open."
            control={<ActionSelector label="Agenda folding" options={AGENDA_FOLDING_OPTIONS} value={agendaFoldingMode} onChange={setAgendaFoldingMode} />}
         />

         {HAS_TOUCH ? (
            <SettingsItem
               title="Agenda swiping"
               detail="How the agenda moves when you swipe to another week."
               control={<ActionSelector label="Agenda swiping" options={AGENDA_SWIPE_OPTIONS} value={agendaSwipeStyle} onChange={setAgendaSwipeStyle} />}
            />
         ) : null}
      </SettingsCard>
   );
}
