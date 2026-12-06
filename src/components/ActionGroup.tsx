import { useId, useRef, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { haptic } from "../lib/haptics";
import { useDelayedTooltip } from "../hooks/useDelayedTooltip";
import { useShortcutActivation } from "../hooks/useShortcutActivation";
import { TooltipContent, type TooltipPlacement } from "./Tooltip";
import { getTooltipAnchorName } from "../lib/tooltipAnchor";
import "./ActionGroup.css";

export interface ActionOption<T extends string> {
   id: T;
   label: string;
   tooltip: string;
   shortcut?: string;
   disabled?: boolean;
   activationId?: string;
}

export interface ActionCommand {
   id: string;
   label: string;
   tooltip: string;
   shortcut?: string;
   disabled?: boolean;
   activationId?: string;
   onPress: () => void;
}

interface ActionSelectorProps<T extends string> {
   label: string;
   options: readonly ActionOption<T>[];
   value: T;
   onChange: (value: T) => void;
}

interface ActionButtonsProps {
   label: string;
   actions: readonly ActionCommand[];
}

interface ActionItemProps {
   label: string;
   tooltip: string;
   shortcut?: string | undefined;
   selected?: boolean;
   disabled?: boolean | undefined;
   activationId?: string | undefined;
   role?: "button" | "radio";
   tabIndex?: number;
   optionId?: string;
   tooltipPlacement: TooltipPlacement;
   onPress: () => void;
}

type ActionGroupCountStyle = CSSProperties & {
   "--action-count": number;
};

type ActionSelectorStyle = ActionGroupCountStyle & {
   "--action-index": number;
};

export function ActionSelector<T extends string>({ label, options, value, onChange }: ActionSelectorProps<T>) {
   const selectedIndex = Math.max(
      0,
      options.findIndex((option) => option.id === value)
   );
   const style: ActionSelectorStyle = {
      "--action-count": options.length,
      "--action-index": selectedIndex,
   };

   const selectorDrag = useSelectorDrag(options, value, onChange);

   const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
         return;
      }

      const enabledOptions = options.filter((option) => !option.disabled);
      if (enabledOptions.length === 0) {
         return;
      }

      const currentIndex = Math.max(
         0,
         enabledOptions.findIndex((option) => option.id === value)
      );
      const nextIndex = getNextSelectorIndex(event.key, currentIndex, enabledOptions.length);
      const nextOption = enabledOptions[nextIndex];
      if (!nextOption) {
         return;
      }

      event.preventDefault();
      event.stopPropagation();
      onChange(nextOption.id);
      event.currentTarget.querySelector<HTMLButtonElement>(`[data-option-id="${CSS.escape(nextOption.id)}"]`)?.focus();
   };

   return (
      <div className="action-group action-group--selector" role="radiogroup" aria-label={label} style={style} onKeyDown={handleKeyDown} {...selectorDrag}>
         {options.map((option) => (
            <ActionItem
               key={option.id}
               label={option.label}
               tooltip={option.tooltip}
               shortcut={option.shortcut}
               activationId={option.activationId}
               selected={option.id === value}
               disabled={option.disabled}
               role="radio"
               tabIndex={option.id === value ? 0 : -1}
               optionId={option.id}
               tooltipPlacement="bottom"
               onPress={() => onChange(option.id)}
            />
         ))}
      </div>
   );
}

export function ActionButtons({ label, actions }: ActionButtonsProps) {
   const style: ActionGroupCountStyle = { "--action-count": actions.length };

   return (
      <div className="action-group action-group--buttons" role="group" aria-label={label} style={style}>
         {actions.map((action) => (
            <ActionItem
               key={action.id}
               label={action.label}
               tooltip={action.tooltip}
               shortcut={action.shortcut}
               activationId={action.activationId}
               disabled={action.disabled}
               tooltipPlacement="bottom"
               onPress={action.onPress}
            />
         ))}
      </div>
   );
}

function ActionItem({
   label,
   tooltip,
   shortcut,
   selected = false,
   disabled = false,
   activationId,
   role = "button",
   tabIndex,
   optionId,
   tooltipPlacement,
   onPress,
}: ActionItemProps) {
   const tooltipId = useId();
   const { hideTooltip, isTooltipEnabled, isTooltipOpen, showTooltip, showTooltipForFocus } = useDelayedTooltip({ disabled });
   const isShortcutActive = useShortcutActivation(activationId);
   const anchorName = getTooltipAnchorName(tooltipId);

   const handleFocus = (event: FocusEvent<HTMLButtonElement>) => {
      showTooltipForFocus(event.currentTarget);
   };

   const handlePress = () => {
      hideTooltip();
      onPress();
   };

   return (
      <button
         className="action-group__item"
         type="button"
         role={role}
         aria-checked={role === "radio" ? selected : undefined}
         aria-describedby={isTooltipEnabled ? tooltipId : undefined}
         data-option-id={optionId}
         disabled={disabled}
         tabIndex={tabIndex}
         data-selected={selected ? "true" : undefined}
         data-tooltip-open={isTooltipOpen ? "true" : undefined}
         data-shortcut-active={isShortcutActive ? "true" : undefined}
         style={{ anchorName }}
         onBlur={hideTooltip}
         onClick={handlePress}
         onFocus={handleFocus}
         onMouseEnter={showTooltip}
         onMouseLeave={hideTooltip}
      >
         {label}
         {isTooltipEnabled ? (
            <TooltipContent id={tooltipId} anchorName={anchorName} open={isTooltipOpen} placement={tooltipPlacement} label={tooltip} shortcut={shortcut} />
         ) : null}
      </button>
   );
}

function getNextSelectorIndex(key: string, currentIndex: number, optionCount: number) {
   if (key === "Home") return 0;
   if (key === "End") return optionCount - 1;
   const direction = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
   return (currentIndex + direction + optionCount) % optionCount;
}

const DRAG_SLOP_PX = 6;

/** Lets a finger or mouse slide the selection across the options, like an iOS segmented control. */
function useSelectorDrag<T extends string>(options: readonly ActionOption<T>[], value: T, onChange: (value: T) => void) {
   const dragRef = useRef<{ pointerId: number; x: number; dragged: boolean } | null>(null);
   const suppressClickRef = useRef(false);

   return {
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
         if (event.pointerType === "mouse" && event.button !== 0) return;
         dragRef.current = { pointerId: event.pointerId, x: event.clientX, dragged: false };
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
         const drag = dragRef.current;
         if (drag?.pointerId !== event.pointerId) return;
         if (!drag.dragged) {
            if (Math.abs(event.clientX - drag.x) < DRAG_SLOP_PX) return;
            drag.dragged = true;
            event.currentTarget.setPointerCapture(event.pointerId);
         }
         const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-option-id]")];
         const under = buttons.reduce<{ button: HTMLButtonElement; distance: number } | null>((closest, button) => {
            const rect = button.getBoundingClientRect();
            const distance = Math.abs(event.clientX - (rect.left + rect.width / 2));
            return !closest || distance < closest.distance ? { button, distance } : closest;
         }, null)?.button;
         const option = options.find((candidate) => candidate.id === under?.dataset["optionId"]);
         if (option && !option.disabled && option.id !== value) {
            haptic();
            onChange(option.id);
         }
      },
      onPointerUp: () => {
         suppressClickRef.current = dragRef.current?.dragged ?? false;
         dragRef.current = null;
      },
      onPointerCancel: () => {
         dragRef.current = null;
      },
      onClickCapture: (event: MouseEvent<HTMLDivElement>) => {
         if (!suppressClickRef.current) return;
         suppressClickRef.current = false;
         event.stopPropagation();
         event.preventDefault();
      },
   };
}
