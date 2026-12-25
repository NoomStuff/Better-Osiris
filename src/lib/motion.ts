export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Returns an element a swipe let go of from its offset to its place. */
export function springBack(element: HTMLElement, from: string) {
   if (prefersReducedMotion()) return;
   element.animate([{ translate: from }, { translate: "0 0" }], { duration: 300, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" });
}
