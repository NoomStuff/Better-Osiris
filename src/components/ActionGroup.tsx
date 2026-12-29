import { useRef, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { haptic } from "../lib/haptics";
import { useControlTooltip } from "../hooks/useControlTooltip";
import { TooltipContent } from "./Tooltip";
import "./ActionGroup.css";

interface ActionItemOptions {
   label: string;
   tooltip: string;
   shortcut?: string;
   disabled?: boolean;
   activationId?: string;
}

export interface ActionOption<T extends string> extends ActionItemOptions {
   id: T;
}

export interface ActionCommand extends ActionItemOptions {
   id: string;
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
   item: ActionItemOptions;
   onPress: () => void;
   /** Set for one choice of a selector, left out for a plain button. */
   radio?: { id: string; selected: boolean };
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
            <ActionItem key={option.id} item={option} radio={{ id: option.id, selected: option.id === value }} onPress={() => onChange(option.id)} />
         ))}
      </div>
   );
}

export function ActionButtons({ label, actions }: ActionButtonsProps) {
   const style: ActionGroupCountStyle = { "--action-count": actions.length };

   return (
      <div className="action-group action-group--buttons" role="group" aria-label={label} style={style}>
         {actions.map((action) => (
            <ActionItem key={action.id} item={action} onPress={action.onPress} />
         ))}
      </div>
   );
}

function ActionItem({ item, radio, onPress }: ActionItemProps) {
   const { control, tooltip, hideTooltip } = useControlTooltip(item);

   return (
      <button
         {...control}
         className="pressable action-group__item"
         type="button"
         role={radio && "radio"}
         aria-checked={radio?.selected}
         tabIndex={radio && !radio.selected ? -1 : undefined}
         data-option-id={radio?.id}
         data-selected={radio?.selected ? "true" : undefined}
         disabled={item.disabled}
         onClick={() => {
            hideTooltip();
            onPress();
         }}
      >
         {item.label}
         <TooltipContent {...tooltip} placement="bottom" label={item.tooltip} shortcut={item.shortcut} />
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
