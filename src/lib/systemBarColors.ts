const FOLLOW_MS = 500;

/**
 * An installed iOS app fills the clock and home indicator areas itself, with colors sampled from the fixed elements
 * at those edges. It only samples when a fixed element appears or disappears, so while the theme or the bottom bar
 * changes color, an empty one is toggled every frame.
 */
export function attachSystemBarColors() {
   if (!window.matchMedia("(display-mode: standalone) and (pointer: coarse)").matches) return;

   const trigger = document.createElement("div");
   trigger.style.position = "fixed";
   document.body.append(trigger);

   let followUntil = 0;
   let frame: number | null = null;
   const follow = () => {
      trigger.hidden = !trigger.hidden;
      frame = performance.now() < followUntil ? requestAnimationFrame(follow) : null;
   };

   new MutationObserver(() => {
      followUntil = performance.now() + FOLLOW_MS;
      frame ??= requestAnimationFrame(follow);
   }).observe(document.documentElement, { subtree: true, attributeFilter: ["data-theme", "data-docked"] });
}
