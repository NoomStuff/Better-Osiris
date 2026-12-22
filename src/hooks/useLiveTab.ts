import { useEffect, useMemo } from "react";
import { getLiveTab, type LiveTab } from "../lib/liveTab";
import { collectNextUpEntries } from "../lib/nextUp";
import type { Week } from "../types/weeks";

const UPDATE_MS = 10_000;
const ICON_SIZE = 64;

/** Puts the countdown in the tab's title and icon. It keeps its own timer, since the tab matters most while the page is hidden. */
export function useLiveTab(weeks: Week[], timeOverride: Date | null) {
   const entries = useMemo(() => collectNextUpEntries(weeks), [weeks]);
   useEffect(() => {
      const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!icon) return;
      const initial = { title: document.title, href: icon.href };
      const update = () => {
         const tab = getLiveTab(entries, timeOverride ?? new Date());
         const title = tab?.title ?? initial.title;
         if (document.title === title) return;
         document.title = title;
         icon.href = (tab && drawIcon(tab)) ?? initial.href;
      };
      update();
      const timer = setInterval(update, UPDATE_MS);
      return () => {
         clearInterval(timer);
         document.title = initial.title;
         icon.href = initial.href;
      };
   }, [entries, timeOverride]);
}

function drawIcon({ badge, remaining }: LiveTab) {
   const canvas = document.createElement("canvas");
   canvas.width = canvas.height = ICON_SIZE;
   const context = canvas.getContext("2d");
   if (!context) return null;
   const styles = getComputedStyle(document.documentElement);
   const center = ICON_SIZE / 2;
   context.fillStyle = styles.getPropertyValue("--surface");
   context.arc(center, center, center, 0, Math.PI * 2);
   context.fill();
   context.beginPath();
   context.strokeStyle = styles.getPropertyValue("--accent");
   context.lineWidth = 8;
   context.arc(center, center, center - 4, -Math.PI / 2, Math.PI * (2 * remaining - 0.5));
   context.stroke();
   context.fillStyle = styles.getPropertyValue("--text-strong");
   context.font = `700 34px ${styles.fontFamily}`;
   context.textAlign = "center";
   context.textBaseline = "middle";
   context.fillText(badge, center, center + 2);
   return canvas.toDataURL();
}
