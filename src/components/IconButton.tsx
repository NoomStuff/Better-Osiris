import type { ButtonHTMLAttributes, MouseEvent } from "react";
import { useControlTooltip } from "../hooks/useControlTooltip";
import { iconMotion } from "../lib/iconMotion";
import { TooltipContent, type TooltipPlacement } from "./Tooltip";
import "./IconButton.css";

type IconButtonHoverEffect = "nudge-left" | "nudge-right" | "rotate";

type ReservedButtonProps = "children" | "style" | "onBlur" | "onFocus" | "onMouseEnter" | "onMouseLeave";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, ReservedButtonProps> {
   icon: string;
   label: string;
   shortcut?: string;
   selected?: boolean;
   variant?: "default" | "ghost" | "primary";
   hoverEffect?: IconButtonHoverEffect;
   tooltipPlacement?: TooltipPlacement;
   activationId?: string;
}

export function IconButton({
   icon,
   label,
   shortcut,
   selected = false,
   variant = "default",
   hoverEffect,
   tooltipPlacement = "top",
   activationId,
   className,
   disabled,
   type = "button",
   onClick,
   ...buttonProps
}: IconButtonProps) {
   const { control, tooltip, hideTooltip } = useControlTooltip({ disabled, activationId });
   const classes = ["icon-button", variant !== "default" ? `icon-button--${variant}` : "", selected ? "is-selected" : "", className].filter(Boolean).join(" ");

   const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
      hideTooltip();
      onClick?.(event);
   };

   return (
      <button
         {...buttonProps}
         {...control}
         {...iconMotion}
         className={classes}
         type={type}
         aria-label={label}
         disabled={disabled}
         data-hover-effect={hoverEffect}
         onClick={handleClick}
      >
         <span className="icon-button__surface">
            <i className={icon} aria-hidden="true" />
         </span>
         <TooltipContent {...tooltip} placement={tooltipPlacement} label={label} shortcut={shortcut} />
      </button>
   );
}
