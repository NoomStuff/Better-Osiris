import { useEffect } from "react";

function setStableViewportHeight() {
   const height = window.visualViewport?.height ?? window.innerHeight;
   document.documentElement.style.setProperty("--stable-vh", `${height}px`);
   document.documentElement.style.setProperty("--stable-vh-double", `${height * 2}px`);
   document.documentElement.style.setProperty("--stable-vh-quad", `${height * 4}px`);
}

export function useViewportMetrics() {
   useEffect(() => {
      let viewportWidth = window.innerWidth;
      setStableViewportHeight();

      const updateForStableViewportChange = () => {
         const nextWidth = window.innerWidth;
         if (Math.abs(nextWidth - viewportWidth) > 24) {
            viewportWidth = nextWidth;
            setStableViewportHeight();
         }
      };
      const updateAfterOrientationChange = () => {
         window.setTimeout(() => {
            viewportWidth = window.innerWidth;
            setStableViewportHeight();
         }, 250);
      };

      window.addEventListener("resize", updateForStableViewportChange);
      window.addEventListener("orientationchange", updateAfterOrientationChange);
      return () => {
         window.removeEventListener("resize", updateForStableViewportChange);
         window.removeEventListener("orientationchange", updateAfterOrientationChange);
      };
   }, []);
}
