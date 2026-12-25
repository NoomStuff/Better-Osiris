import { getPendingRequestCount } from "../api/fetch";
import { restoredPageState } from "./pageState";

const CHECK_MS = 100;
/** Requests start in chains, so one free moment between two of them is not the end. */
const QUIET_CHECKS = 3;
const SETTLE_MS = 1000;
const INPUT_EVENTS = ["pointerdown", "pointermove", "touchstart", "wheel", "keydown"] as const;

interface UpdatingPage {
   /** Something on screen would be lost or interrupted by a reload. */
   isBusy: () => boolean;
   save: () => void;
}

/** Entry animations and the refresh spinner would show that the page was replaced. */
export function hideUpdateReload() {
   if (!restoredPageState) return;
   const { dataset } = document.documentElement;
   dataset["updated"] = "";
   const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      window.clearInterval(timer);
      delete dataset["updated"];
   }, SETTLE_MS);
}

/**
 * Moves an open page to a newer build. The worker saves the build first, then the page reloads from that copy: in the
 * background, or on screen while nobody has touched it since it was opened.
 */
export function startAppUpdates({ isBusy, save }: UpdatingPage) {
   // Some browsers and shims expose only part of the container.
   if (!("serviceWorker" in navigator) || !("addEventListener" in navigator.serviceWorker)) return undefined;
   const { serviceWorker } = navigator;
   let isReady = false;
   let isReloading = false;
   let isCancelling = false;
   // At most one reload on screen per visit.
   let isTouched = restoredPageState !== null;
   let pointerPosition: { x: number; y: number } | null = null;
   let quietChecks = 0;
   let timer: number | undefined;

   const report = () => serviceWorker.controller?.postMessage({ type: "running", assets: getRunningAssets() });
   const checkForUpdate = async () => {
      const registration = await serviceWorker.getRegistration();
      if (!registration) return;
      // The browser also checks on its own, so the download may already be running.
      const follow = () => registration.installing?.addEventListener("statechange", report);
      registration.onupdatefound = follow;
      follow();
      await registration.update();
   };
   const reload = () => {
      window.clearInterval(timer);
      isReady = false;
      isReloading = true;
      window.location.reload();
   };
   const canReload = () => getPendingRequestCount() === 0 && !isBusy() && (document.visibilityState === "hidden" || !isTouched);
   const reloadWhenQuiet = () => {
      quietChecks = canReload() ? quietChecks + 1 : 0;
      if (quietChecks >= QUIET_CHECKS) reload();
   };
   const receive = ({ data }: MessageEvent<unknown>) => {
      if (typeof data !== "object" || data === null || !("type" in data) || data.type !== "update" || !("isReady" in data)) return;
      window.clearInterval(timer);
      isReady = data.isReady === true && !isReloading;
      quietChecks = 0;
      if (isReady) timer = window.setInterval(reloadWhenQuiet, CHECK_MS);
   };
   const handleVisibility = () => {
      if (document.visibilityState === "visible") {
         isTouched = false;
         void checkForUpdate().catch(ignoreFailedCheck);
      } else if (isReady && canReload()) {
         // A phone suspends the app moments after this event.
         reload();
         return;
      }
      report();
   };
   const handlePageHide = () => {
      if (isReloading) save();
   };
   /** A page that opens under a resting mouse gets a move event anyway. WebKit can report `movementX` as 0 for real movement. */
   const isRestingPointer = (event: Event) => {
      if (event.type !== "pointermove" || !(event instanceof PointerEvent)) return false;
      const previous = pointerPosition;
      pointerPosition = { x: event.clientX, y: event.clientY };
      return !previous || (previous.x === event.clientX && previous.y === event.clientY);
   };
   const handleInput = (event: Event) => {
      if (isRestingPointer(event)) return;
      isTouched = true;
      if (!isReloading || isCancelling) return;
      isCancelling = true;
      window.stop();
      // Safari may finish the reload regardless, and then the page still has to be saved.
      window.setTimeout(() => {
         isReloading = false;
         isCancelling = false;
         report();
      }, SETTLE_MS);
   };

   serviceWorker.addEventListener("message", receive);
   serviceWorker.addEventListener("controllerchange", report);
   document.addEventListener("visibilitychange", handleVisibility);
   window.addEventListener("pagehide", handlePageHide);
   INPUT_EVENTS.forEach((name) => window.addEventListener(name, handleInput, { capture: true, passive: true }));
   report();
   void checkForUpdate().catch(ignoreFailedCheck);
   return () => {
      window.clearInterval(timer);
      serviceWorker.removeEventListener("message", receive);
      serviceWorker.removeEventListener("controllerchange", report);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      INPUT_EVENTS.forEach((name) => window.removeEventListener(name, handleInput, { capture: true }));
   };
}

function ignoreFailedCheck() {
   // Offline or a refused worker. The next visit checks again.
}

/** The hashed files in this page's HTML, which identify its build. */
function getRunningAssets() {
   const links = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src], link[rel=stylesheet]")];
   return links.map((link) => new URL("src" in link ? link.src : link.href).pathname).filter((path) => path.startsWith("/assets/"));
}
