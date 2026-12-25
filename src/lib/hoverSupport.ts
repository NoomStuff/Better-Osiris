/**
 * Touch browsers keep `:hover` on the last thing tapped, which reads as selected. Styles that would
 * linger match `:hover:where([data-can-hover] *)` instead.
 */
export function attachHoverSupport() {
   const query = window.matchMedia("(hover: hover)");
   const update = () => document.documentElement.toggleAttribute("data-can-hover", query.matches);
   query.addEventListener("change", update);
   update();
}
