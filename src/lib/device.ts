/** A mouse or trackpad, so there is a bookmarks bar to drag something to. */
export const canDragToBookmarks = () => window.matchMedia("(pointer: fine)").matches;

/** An iPad calls itself a Mac, but no Mac has a touch screen. */
const isAppleTouchDevice = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export const isHomeScreenApp = () => window.matchMedia("(display-mode: standalone)").matches;

/** Links open in the browser on iOS, while an app on the home screen keeps its own cookies. */
export const isBrowserBesideHomeScreen = () => isAppleTouchDevice() && !isHomeScreenApp();
export const isAppleHomeScreenApp = () => isAppleTouchDevice() && isHomeScreenApp();
