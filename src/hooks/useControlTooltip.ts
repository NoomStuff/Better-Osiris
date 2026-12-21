import { useId, type FocusEvent } from "react";
import { getTooltipAnchorName } from "../lib/tooltipAnchor";
import { useDelayedTooltip } from "./useDelayedTooltip";
import { useShortcutActivation } from "./useShortcutActivation";

interface ControlTooltipOptions {
   disabled?: boolean | undefined;
   /** The shortcut that briefly shows this control as pressed. */
   activationId?: string | undefined;
}

/** Wires a button to its tooltip. Spread `control` on the button and pass `tooltip` to TooltipContent. */
export function useControlTooltip({ disabled, activationId }: ControlTooltipOptions = {}) {
   const id = useId();
   const anchorName = getTooltipAnchorName(id);
   const { hideTooltip, isTooltipEnabled, isTooltipOpen, showTooltip, showTooltipForFocus } = useDelayedTooltip({ disabled });
   const isShortcutActive = useShortcutActivation(activationId);

   return {
      hideTooltip,
      tooltip: { id, anchorName, enabled: isTooltipEnabled, open: isTooltipOpen },
      control: {
         "aria-describedby": isTooltipEnabled ? id : undefined,
         "data-tooltip-open": isTooltipOpen ? "true" : undefined,
         "data-shortcut-active": isShortcutActive ? "true" : undefined,
         style: { anchorName },
         onBlur: hideTooltip,
         onFocus: (event: FocusEvent<HTMLElement>) => showTooltipForFocus(event.currentTarget),
         onMouseEnter: showTooltip,
         onMouseLeave: hideTooltip,
      },
   };
}
