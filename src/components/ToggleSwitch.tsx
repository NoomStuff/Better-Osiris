import { useRef, type ButtonHTMLAttributes, type PointerEvent } from "react";
import { haptic } from "../lib/haptics";
import "./ToggleSwitch.css";

interface ToggleSwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> {
   checked: boolean;
   label: string;
   onCheckedChange: (checked: boolean) => void;
}

const DRAG_SLOP_PX = 6;

export function ToggleSwitch({ checked, label, onCheckedChange, className, disabled, type = "button", ...buttonProps }: ToggleSwitchProps) {
   const classes = ["toggle-switch", className ?? ""].filter(Boolean).join(" ");
   const dragRef = useRef<{ pointerId: number; x: number; dragged: boolean } | null>(null);
   const suppressClickRef = useRef(false);

   // Sliding the thumb sideways sets the switch to that side, like iOS. A drag ends without a click.
   const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (drag?.pointerId !== event.pointerId || disabled) return;
      const deltaX = event.clientX - drag.x;
      if (Math.abs(deltaX) < DRAG_SLOP_PX) return;
      if (!drag.dragged) event.currentTarget.setPointerCapture(event.pointerId);
      drag.dragged = true;
      const next = deltaX > 0;
      if (next !== checked) {
         haptic();
         onCheckedChange(next);
      }
   };

   return (
      <button
         {...buttonProps}
         className={classes}
         type={type}
         role="switch"
         aria-label={label}
         aria-checked={checked}
         data-checked={checked}
         disabled={disabled}
         onPointerDown={(event) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            dragRef.current = { pointerId: event.pointerId, x: event.clientX, dragged: false };
         }}
         onPointerMove={handlePointerMove}
         onPointerUp={() => {
            suppressClickRef.current = dragRef.current?.dragged ?? false;
            dragRef.current = null;
         }}
         onPointerCancel={() => {
            dragRef.current = null;
         }}
         onClick={() => {
            if (suppressClickRef.current) {
               suppressClickRef.current = false;
               return;
            }
            onCheckedChange(!checked);
         }}
      >
         <span className="toggle-switch__track" aria-hidden="true">
            <span className="toggle-switch__thumb">
               <span className="toggle-switch__mark" />
            </span>
         </span>
      </button>
   );
}
