import { notifyError, notifySuccess } from "./notyf";

/** The copied text, or null when the browser or the user keeps it from us. */
export async function readClipboard(): Promise<string | null> {
   try {
      return await navigator.clipboard.readText();
   } catch {
      return null;
   }
}

export async function copyLink(link: string, message = "Link copied.") {
   try {
      await navigator.clipboard.writeText(link);
      notifySuccess(message);
   } catch (error) {
      notifyError(null, "Couldn't copy the link.", true, error);
   }
}
