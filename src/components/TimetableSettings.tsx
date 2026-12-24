import { useCallback } from "react";
import { usePreferences, type PhoneGridDays } from "../hooks/preferences";
import type { AgendaFoldingMode } from "../lib/agendaPolicy";
import type { IsoWeekday } from "../lib/date";
import { DEFAULT_GRID_HOURS, formatGridHour, GRID_HOUR_MAX, GRID_HOUR_MIN, type GridHourRange } from "../lib/gridHours";
import { DEFAULT_SHOWN_WEEKDAYS, ISO_WEEKDAYS } from "../lib/weekLayout";
import { ActionButtons, ActionSelector, type ActionOption } from "./ActionGroup";
import { Button } from "./Button";
import { RangeSlider } from "./RangeSlider";
import { SettingsCard, SettingsItem } from "./SettingsCard";
import "./TimetableSettings.css";

interface TimetableSettingsProps {
   isSmartDaysReady: boolean;
   onOpenShortcuts: () => void;
   smartGridHours: GridHourRange;
   smartWeekdays: IsoWeekday[];
}

const AGENDA_FOLDING_OPTIONS: readonly ActionOption<AgendaFoldingMode>[] = [
   { id: "single", label: "Single", tooltip: "Open only the day of your next class" },
   { id: "smart", label: "Smart", tooltip: "Open today and days with classes, and close days that have passed" },
   { id: "all", label: "All", tooltip: "Open every day" },
];

const PHONE_GRID_DAYS_OPTIONS: readonly ActionOption<PhoneGridDays>[] = [
   { id: "squish", label: "Squish", tooltip: "Fit every shown day on screen" },
   { id: "slide", label: "Slide", tooltip: "Show three days and swipe through the rest" },
];

// January 1st 2024 is a Monday, so ISO weekday N is that month's Nth day. The names are
// timezone-independent and must not touch the roster zone: the dialog can mount before the
// server has declared it.
const WEEKDAY_LABEL_FORMAT = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const WEEKDAY_LABELS: readonly string[] = ISO_WEEKDAYS.map((weekday) => WEEKDAY_LABEL_FORMAT.format(new Date(Date.UTC(2024, 0, weekday))));

const hasKeyboard = () => window.matchMedia("(pointer: fine)").matches;

/** The grid only pages its days at phone width, so the choice only appears there. */
const isPhone = () => window.matchMedia("(max-width: 480px)").matches;

export function TimetableSettings({ isSmartDaysReady, onOpenShortcuts, smartGridHours, smartWeekdays }: TimetableSettingsProps) {
   const { agendaFoldingMode, gridHours, phoneGridDays, setAgendaFoldingMode, setGridHours, setPhoneGridDays, setShownWeekdays, shownWeekdays } =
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
                        title={isLastShownDay ? "At least one day must stay shown" : undefined}
                        pressed={isShown}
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

         {isPhone() && shownWeekdays.length > 3 ? (
            <SettingsItem
               title="Days on a phone"
               detail="Fit every day, or slide through three at a time."
               control={<ActionSelector label="Days on a phone" options={PHONE_GRID_DAYS_OPTIONS} value={phoneGridDays} onChange={setPhoneGridDays} />}
            />
         ) : null}

         {hasKeyboard() ? (
            <SettingsItem title="Keyboard shortcuts" detail="Press ? anywhere." control={<Button onClick={onOpenShortcuts}>Show</Button>} />
         ) : null}
      </SettingsCard>
   );
}
