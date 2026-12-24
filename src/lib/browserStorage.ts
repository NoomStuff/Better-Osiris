type BrowserStorageName = "localStorage" | "sessionStorage";

let hasWarnedAboutWriteFailure = false;

export function readBrowserStorage(name: BrowserStorageName, key: string) {
   try {
      return window[name].getItem(key);
   } catch {
      return null;
   }
}

export function writeBrowserStorage(name: BrowserStorageName, key: string, value: string) {
   try {
      window[name].setItem(key, value);
      return true;
   } catch (error) {
      if (!hasWarnedAboutWriteFailure) {
         hasWarnedAboutWriteFailure = true;
         console.warn("Browser storage is unavailable, so cached roster data will not persist.", error);
      }
      return false;
   }
}

export function removeBrowserStorage(name: BrowserStorageName, key: string) {
   try {
      window[name].removeItem(key);
      return true;
   } catch {
      return false;
   }
}
