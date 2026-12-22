const FOCUS_ATTRIBUTE = "data-keyboard-focus";
const MOVE_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

/**
 * Marks the focused element only while the keyboard moves focus. Browsers also match :focus-visible on
 * every text field, on focus restored from one, and on a clicked control once any key is pressed.
 */
export function attachKeyboardFocus() {
   let isKeyboardMode = false;
   let isMoveKeyDown = false;

   const handleKeyDown = (event: KeyboardEvent) => {
      isMoveKeyDown = MOVE_KEYS.has(event.key);
      if (event.key === "Tab") isKeyboardMode = true;
   };
   const handleKeyUp = () => {
      isMoveKeyDown = false;
   };
   const handlePointerDown = () => {
      isKeyboardMode = false;
      isMoveKeyDown = false;
      document.activeElement?.removeAttribute(FOCUS_ATTRIBUTE);
   };
   const handleFocusIn = (event: FocusEvent) => {
      if (isMoveKeyDown) isKeyboardMode = true;
      if (isKeyboardMode && event.target instanceof Element) event.target.setAttribute(FOCUS_ATTRIBUTE, "");
   };
   const handleFocusOut = (event: FocusEvent) => {
      if (event.target instanceof Element) event.target.removeAttribute(FOCUS_ATTRIBUTE);
   };

   window.addEventListener("keydown", handleKeyDown, true);
   window.addEventListener("keyup", handleKeyUp, true);
   window.addEventListener("pointerdown", handlePointerDown, true);
   window.addEventListener("focusin", handleFocusIn, true);
   window.addEventListener("focusout", handleFocusOut, true);
}

export function hasKeyboardFocus(element: Element) {
   return element.hasAttribute(FOCUS_ATTRIBUTE);
}
