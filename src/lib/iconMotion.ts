import type { AnimationEvent } from "react";

const isIcon = (target: EventTarget) => target instanceof HTMLElement && target.tagName === "I";

/** Keeps an icon's animation applied until it ends, so leaving the button halfway does not cut it off. */
export const iconMotion = {
   onAnimationStart: ({ target, currentTarget }: AnimationEvent<HTMLElement>) => {
      if (isIcon(target)) currentTarget.dataset["iconMotion"] = "";
   },
   onAnimationEnd: ({ target, currentTarget }: AnimationEvent<HTMLElement>) => {
      if (isIcon(target)) delete currentTarget.dataset["iconMotion"];
   },
};
