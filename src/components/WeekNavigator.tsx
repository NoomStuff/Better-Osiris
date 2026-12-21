import { memo } from "react";
import { useControlTooltip } from "../hooks/useControlTooltip";
import { useHoldRepeat } from "../hooks/useHoldRepeat";
import { APP_SHORTCUT_LABELS } from "../lib/appShortcuts";
import { formatWeekLabel } from "../lib/weekPolicy";
import { TooltipContent } from "./Tooltip";
import { IconButton } from "./IconButton";
import "./WeekNavigator.css";

interface WeekNavigatorProps {
   title: string;
   weekOffset: number;
   homeWeekOffset: number | null;
   onPreviousWeek: () => void;
   onNextWeek: () => void;
   onCurrentWeek: () => void;
   canGoPrevious: boolean;
   canGoNext: boolean;
   onChooseWeek: () => void;
   canChooseWeek: boolean;
}

export const WeekNavigator = memo(function WeekNavigator({
   title,
   weekOffset,
   homeWeekOffset,
   onPreviousWeek,
   onNextWeek,
   onCurrentWeek,
   canGoPrevious,
   canGoNext,
   onChooseWeek,
   canChooseWeek,
}: WeekNavigatorProps) {
   const label = formatWeekLabel(weekOffset);
   const resetDistance = weekOffset - (homeWeekOffset ?? 0);
   const isHomeWeek = resetDistance === 0;
   const weekPosition = resetDistance < 0 ? "past" : resetDistance > 0 ? "future" : "current";
   const previousHoldProps = useHoldRepeat(onPreviousWeek);
   const nextHoldProps = useHoldRepeat(onNextWeek);
   const { control, tooltip, hideTooltip } = useControlTooltip({ activationId: "current-week" });
   const weekTooltip = weekOffset === homeWeekOffset ? "Reset the week view" : "Return to the default week";

   const handleCurrentWeek = () => {
      hideTooltip();
      onCurrentWeek();
   };

   return (
      <section className="weekbar">
         <IconButton
            {...previousHoldProps}
            className="weekbar__step"
            icon="fa-solid fa-chevron-left"
            label="Previous week"
            shortcut={APP_SHORTCUT_LABELS.previousWeek}
            activationId="previous-week"
            tooltipPlacement="bottom"
            variant="ghost"
            hoverEffect="nudge-left"
            disabled={!canGoPrevious}
         />

         <h2 className="weekbar__heading">
            <button
               {...control}
               className="weekbar__content"
               type="button"
               data-current={isHomeWeek}
               data-week-position={weekPosition}
               onClick={handleCurrentWeek}
            >
               <span className="weekbar__label">{label}</span>
               <span className="weekbar__title">{title}</span>
               <TooltipContent {...tooltip} placement="bottom" label={weekTooltip} shortcut={APP_SHORTCUT_LABELS.currentWeek} />
            </button>
         </h2>

         {/* Hidden while the week chooser is being revised. It may return if it earns its place. */}
         <div hidden data-week-chooser-entry>
            <IconButton
               icon="fa-regular fa-calendar"
               label="Choose week"
               tooltipPlacement="bottom"
               variant="ghost"
               onClick={onChooseWeek}
               disabled={!canChooseWeek}
            />
         </div>
         <IconButton
            {...nextHoldProps}
            className="weekbar__step"
            icon="fa-solid fa-chevron-right"
            label="Next week"
            shortcut={APP_SHORTCUT_LABELS.nextWeek}
            activationId="next-week"
            tooltipPlacement="bottom"
            variant="ghost"
            hoverEffect="nudge-right"
            disabled={!canGoNext}
         />
      </section>
   );
});
