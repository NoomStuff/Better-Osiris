import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { lockPageScroll } from "../lib/pageScrollLock";
import {
   abandonOverlayHistoryEntry,
   beginOverlayHistoryEntry,
   endOverlayHistoryEntry,
   getTopmostOverlayId,
   pushOverlayId,
   removeOverlayId,
   shouldOverlayCloseOnPopState,
} from "../lib/overlayHistory";
import { createPortal } from "react-dom";
import { useSheetSwipe } from "../hooks/useSheetSwipe";
import { IconButton } from "./IconButton";
import { TooltipPortalProvider } from "./Tooltip";
import "./OverlayPanel.css";

const overlayRoots = new Map<string, HTMLElement>();
const FOCUSABLE_SELECTOR = [
   "a[href]",
   "button:not([disabled])",
   "input:not([disabled])",
   "select:not([disabled])",
   "textarea:not([disabled])",
   '[tabindex]:not([tabindex="-1"])',
].join(",");

interface OverlayPanelBaseProps {
   children: ReactNode;
   className?: string;
   closeLabel: string;
   /** Adds an X in the card's top-right corner, first in tab order. */
   showCloseButton?: boolean;
   /** `bottom` rests on the lower edge of the screen. */
   placement?: "center" | "bottom";
   /** Matches the element the panel opens beside when the screen has room. `placement` applies otherwise. */
   anchorSelector?: string;
   /** Docks the panel to the right on wide screens, with the timetable still in view next to it. */
   dockWhenWide?: boolean;
   isClosing?: boolean;
   closeOnEscape?: boolean;
   /** Makes the panel a bottom sheet on phones that follows the finger down. */
   closeOnSwipeDown?: boolean;
   initialFocusSelector?: string;
   swipeIgnoreSelector?: string;
   onClose: () => void;
   dialogRole?: "dialog" | "alertdialog";
}

type OverlayPanelProps = OverlayPanelBaseProps & ({ labelledBy: string; label?: never } | { label: string; labelledBy?: never });

export function OverlayPanel({
   children,
   className,
   closeLabel,
   showCloseButton = false,
   labelledBy,
   label,
   placement = "center",
   anchorSelector,
   dockWhenWide = false,
   isClosing = false,
   closeOnEscape = true,
   closeOnSwipeDown = false,
   initialFocusSelector,
   swipeIgnoreSelector,
   onClose,
   dialogRole = "dialog",
}: OverlayPanelProps) {
   const overlayId = useId();
   const surfaceRef = useRef<HTMLElement | null>(null);
   const rootRef = useRef<HTMLDivElement | null>(null);
   const [tooltipRoot, setTooltipRoot] = useState<HTMLDivElement | null>(null);
   const returnFocusRef = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
   useSheetSwipe(rootRef, surfaceRef, closeOnSwipeDown, swipeIgnoreSelector, onClose);
   useOverlayLifecycle(overlayId, rootRef, surfaceRef, returnFocusRef, closeOnEscape, onClose, initialFocusSelector);
   useOverlayHistoryEntry(overlayId, onClose);
   useEffect(lockPageScroll, []);
   useAnchoredPosition(rootRef, surfaceRef, anchorSelector);

   const rootClassName = [
      "overlay-panel",
      `overlay-panel--${placement}`,
      closeOnSwipeDown ? "overlay-panel--sheet" : "",
      dockWhenWide ? "overlay-panel--dock" : "",
      className,
   ]
      .filter(Boolean)
      .join(" ");

   return createPortal(
      <TooltipPortalProvider target={tooltipRoot}>
         <div className={rootClassName} data-overlay-id={overlayId} ref={rootRef} role="presentation" data-closing={isClosing ? "true" : undefined}>
            <button className="overlay-panel__backdrop" type="button" aria-label={closeLabel} onClick={onClose} />
            <section
               className="overlay-panel__surface"
               role={dialogRole}
               aria-modal="true"
               aria-labelledby={labelledBy}
               aria-label={label}
               ref={surfaceRef}
               tabIndex={-1}
               onKeyDown={(event) => {
                  if (!event.defaultPrevented && event.key === "Tab") trapTabFocus(event, event.currentTarget);
               }}
            >
               <div className="overlay-panel__card">
                  {showCloseButton ? (
                     <IconButton className="overlay-panel__close" icon="fa-solid fa-xmark" label={closeLabel} tooltipPlacement="bottom" onClick={onClose} />
                  ) : null}
                  {children}
                  {closeOnSwipeDown ? <div className="overlay-panel__grabber" aria-hidden="true" /> : null}
               </div>
            </section>
            <div className="overlay-panel__tooltips" ref={setTooltipRoot} />
            {closeOnSwipeDown ? <div className="home-indicator-color" /> : null}
         </div>
      </TooltipPortalProvider>,
      document.body
   );
}

const ANCHOR_GAP_PX = 10;
const ANCHOR_MARGIN_PX = 16;

/** Prefers the anchor's right side, then its left, and leaves the panel in its normal place when neither fits. */
function useAnchoredPosition(rootRef: RefObject<HTMLDivElement | null>, surfaceRef: RefObject<HTMLElement | null>, selector?: string) {
   useLayoutEffect(() => {
      if (!selector) return;
      const place = () => {
         const root = rootRef.current;
         const surface = surfaceRef.current;
         const anchor = document.querySelector(selector)?.getBoundingClientRect();
         if (!root || !surface) return;
         delete root.dataset["anchored"];
         if (!anchor || window.innerWidth < 900) return;
         root.dataset["anchored"] = "true";
         const { offsetWidth: width, offsetHeight: height } = surface;
         const right = anchor.right + ANCHOR_GAP_PX;
         const left = right + width + ANCHOR_MARGIN_PX <= window.innerWidth ? right : anchor.left - ANCHOR_GAP_PX - width;
         if (left < ANCHOR_MARGIN_PX) {
            delete root.dataset["anchored"];
            return;
         }
         const top = Math.max(ANCHOR_MARGIN_PX, Math.min(anchor.top, window.innerHeight - height - ANCHOR_MARGIN_PX));
         surface.style.setProperty("--anchor-left", `${left}px`);
         surface.style.setProperty("--anchor-top", `${top}px`);
      };
      place();
      // The anchor still moves while a docked panel closes or a week slides in.
      const anchor = document.querySelector(selector);
      const observer = new ResizeObserver(place);
      if (anchor) observer.observe(anchor);
      window.addEventListener("resize", place);
      document.addEventListener("animationend", place);
      return () => {
         observer.disconnect();
         window.removeEventListener("resize", place);
         document.removeEventListener("animationend", place);
      };
   }, [rootRef, selector, surfaceRef]);
}

function useOverlayLifecycle(
   overlayId: string,
   rootRef: RefObject<HTMLDivElement | null>,
   surfaceRef: RefObject<HTMLElement | null>,
   returnFocusRef: RefObject<HTMLElement | null>,
   closeOnEscape: boolean,
   onClose: () => void,
   initialFocusSelector?: string
) {
   const onCloseRef = useRef(onClose);

   useEffect(() => {
      onCloseRef.current = onClose;
   }, [onClose]);

   useEffect(() => {
      const previouslyFocused = returnFocusRef.current;
      pushOverlayId(overlayId);
      const root = rootRef.current;
      if (root) {
         overlayRoots.set(overlayId, root);
      }
      syncOverlayInertness();
      const focusFrame = window.requestAnimationFrame(() => {
         const surface = surfaceRef.current;
         if (surface?.contains(document.activeElement)) return;
         const firstFocusable =
            (initialFocusSelector ? surface?.querySelector<HTMLElement>(initialFocusSelector) : null) ??
            surface?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
         (firstFocusable ?? surface)?.focus({ preventScroll: true });
      });

      const handleKeyDown = (event: KeyboardEvent) => {
         const isTopmost = getTopmostOverlayId() === overlayId;
         if (!isTopmost || !closeOnEscape || event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
            return;
         }

         event.preventDefault();
         event.stopImmediatePropagation();
         onCloseRef.current();
      };

      document.addEventListener("keydown", handleKeyDown);
      return () => {
         window.cancelAnimationFrame(focusFrame);
         document.removeEventListener("keydown", handleKeyDown);
         removeOverlayId(overlayId);
         overlayRoots.delete(overlayId);
         syncOverlayInertness();
         if (previouslyFocused?.isConnected) {
            previouslyFocused.focus({ preventScroll: true });
            if (document.activeElement !== previouslyFocused) {
               window.requestAnimationFrame(() => previouslyFocused.focus({ preventScroll: true }));
            }
         }
      };
   }, [closeOnEscape, initialFocusSelector, overlayId, returnFocusRef, rootRef, surfaceRef]);
}

function useOverlayHistoryEntry(overlayId: string, onClose: () => void) {
   const onCloseRef = useRef(onClose);

   useEffect(() => {
      onCloseRef.current = onClose;
   }, [onClose]);

   useEffect(() => {
      beginOverlayHistoryEntry(overlayId);

      const handlePopState = (event: PopStateEvent) => {
         if (!shouldOverlayCloseOnPopState(overlayId, event)) {
            return;
         }

         abandonOverlayHistoryEntry(overlayId);
         onCloseRef.current();
      };
      window.addEventListener("popstate", handlePopState);

      return () => {
         window.removeEventListener("popstate", handlePopState);
         endOverlayHistoryEntry(overlayId);
      };
   }, [overlayId]);
}

function syncOverlayInertness() {
   const topmostId = getTopmostOverlayId();
   const appRoot = document.getElementById("app");
   if (appRoot) {
      appRoot.inert = Boolean(topmostId);
      appRoot.setAttribute("aria-hidden", topmostId ? "true" : "false");
   }

   overlayRoots.forEach((root, id) => {
      const isBackgroundOverlay = id !== topmostId;
      root.inert = isBackgroundOverlay;
      root.setAttribute("aria-hidden", isBackgroundOverlay ? "true" : "false");
   });
}

function trapTabFocus(event: ReactKeyboardEvent<HTMLElement>, surface: HTMLElement) {
   // Tab skips tabindex="-1" buttons, such as unpicked radios and tabs, so they cannot be the ends of the trap.
   const focusableElements = [...surface.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
      (element) => element.tabIndex >= 0 && element.getClientRects().length > 0 && element.getAttribute("aria-hidden") !== "true"
   );
   const first = focusableElements[0];
   const last = focusableElements.at(-1);

   if (!first || !last) {
      event.preventDefault();
      surface.focus();
      return;
   }

   if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
   } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
   }
}
