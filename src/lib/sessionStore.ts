import { clearOsirisToken, fetchOsirisTokenSettings, redeemHandover, saveOsirisToken } from "../api/settings";
import { parseSchool } from "../../shared/school";
import type { OsirisAccess, OsirisTokenSettings, WeekBatch } from "../../shared/weeks";
import { readBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { randomId } from "./randomId";
import { clearWeekBrowserCache } from "./weekPersistence";

export const SESSION_EPOCH_KEY = "roster-session-epoch-v1";
const SCHOOL_KEY = "roster-school-v1";
interface SessionState {
   settings: OsirisTokenSettings | null;
   isInitialLoading: boolean;
   initialLoadError: string | null;
   isMutating: boolean;
   revision: number;
   verifiedBatch: WeekBatch | null;
   /** Picked before there is a token to save it with. */
   chosenSchool: string | null;
}
let state: SessionState = {
   settings: null,
   isInitialLoading: true,
   initialLoadError: null,
   isMutating: false,
   revision: 0,
   verifiedBatch: null,
   chosenSchool: readBrowserStorage("localStorage", SCHOOL_KEY),
};
const listeners = new Set<() => void>();
const invalidators = new Set<() => void>();
let generation = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let users = 0;

export const getSessionSnapshot = () => state;
export const getSessionEpoch = () => readBrowserStorage("localStorage", SESSION_EPOCH_KEY);
export function subscribeSession(listener: () => void) {
   listeners.add(listener);
   return () => {
      listeners.delete(listener);
   };
}
export function onSessionInvalidated(listener: () => void) {
   invalidators.add(listener);
   return () => {
      invalidators.delete(listener);
   };
}
function publish(update: Partial<SessionState>) {
   state = { ...state, ...update };
   listeners.forEach((listener) => listener());
}

/** The school a token without one of its own belongs to: that of the saved token, then the picked one, then the default. */
export function getTokenSchool({ settings, chosenSchool }: Pick<SessionState, "settings" | "chosenSchool">) {
   if (!settings || settings.hasCustomToken) return settings?.school ?? null;
   return (chosenSchool && parseSchool(chosenSchool, settings.ownHosts)) ?? settings.defaultSchool;
}

export function chooseSchool(school: string) {
   writeBrowserStorage("localStorage", SCHOOL_KEY, school);
   publish({ chosenSchool: school });
}

function invalidate() {
   generation += 1;
   clearTimeout(timer);
   invalidators.forEach((listener) => listener());
   publish({ settings: null, isInitialLoading: true, initialLoadError: null, revision: state.revision + 1, verifiedBatch: null });
}

async function loadSettings(delay = 250): Promise<void> {
   if (state.isMutating) return;
   clearTimeout(timer);
   const requestGeneration = ++generation;
   const epoch = getSessionEpoch();
   try {
      const settings = await fetchOsirisTokenSettings();
      if (requestGeneration !== generation || epoch !== getSessionEpoch()) return;
      if (!settings.hasBearerToken) clearWeekBrowserCache();
      publish({ settings, isInitialLoading: false, initialLoadError: null });
   } catch (error) {
      if (requestGeneration !== generation || epoch !== getSessionEpoch()) return;
      publish({ initialLoadError: error instanceof Error ? error.message : "Couldn't load your token settings." });
      timer = setTimeout(() => {
         void loadSettings(Math.min(delay * 2, 5000));
      }, delay);
   }
}

export function refreshSession() {
   invalidate();
   return loadSettings();
}
/** Authentication failures may refresh settings without erasing the failed week or retrying it forever. */
export async function checkSessionAfterAuthError() {
   if (state.isMutating) return;
   clearTimeout(timer);
   const requestGeneration = ++generation;
   const epoch = getSessionEpoch();
   try {
      const settings = await fetchOsirisTokenSettings();
      if (requestGeneration !== generation || epoch !== getSessionEpoch()) return;
      if (settings.contextId !== state.settings?.contextId) {
         clearWeekBrowserCache();
         invalidate();
      }
      publish({ settings, isInitialLoading: false, initialLoadError: null });
   } catch {
      // Keep the roster error visible if checking the credential also fails.
   }
}
function onStorage(event: StorageEvent) {
   if (event.key === SESSION_EPOCH_KEY) void refreshSession();
}
function onOnline() {
   if (state.isInitialLoading && !state.isMutating) {
      clearTimeout(timer);
      void loadSettings();
   }
}

export function startSession() {
   users += 1;
   if (users === 1) {
      window.addEventListener("storage", onStorage);
      window.addEventListener("online", onOnline);
      void loadSettings();
   }
   return () => {
      users -= 1;
      if (!users) {
         generation += 1;
         clearTimeout(timer);
         window.removeEventListener("storage", onStorage);
         window.removeEventListener("online", onOnline);
      }
   };
}

async function mutate(run: () => Promise<OsirisTokenSettings & { verifiedBatch?: WeekBatch }>) {
   if (state.isMutating) throw new Error("Your token is already being saved.");
   // Reads dispatched before the cookie changes must not restore the old credential state.
   generation += 1;
   clearTimeout(timer);
   publish({ isMutating: true });
   try {
      const { verifiedBatch = null, ...settings } = await run();
      writeBrowserStorage("localStorage", SESSION_EPOCH_KEY, randomId());
      clearWeekBrowserCache();
      invalidate();
      publish({ settings, verifiedBatch, isInitialLoading: false, initialLoadError: null });
      return settings;
   } finally {
      publish({ isMutating: false });
      if (state.isInitialLoading && users > 0) void loadSettings();
   }
}
export const saveSessionAccess = (access: OsirisAccess) => mutate(() => saveOsirisToken(access));
export const redeemSessionHandover = (code: string) => mutate(() => redeemHandover(code));
export async function clearSessionToken() {
   const school = getTokenSchool(state);
   await mutate(clearOsirisToken);
   // The next token is most likely for the same school.
   if (school) chooseSchool(school);
}

/** Manual escape hatch for the retry loop while the settings endpoint is unreachable. */
export function retrySessionSettings() {
   if (state.isMutating || !state.isInitialLoading) return;
   generation += 1;
   clearTimeout(timer);
   void loadSettings();
}
