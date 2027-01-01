/** The copied text, or null when the browser or the user keeps it from us. */
export async function readClipboard(): Promise<string | null> {
   try {
      return await navigator.clipboard.readText();
   } catch {
      return null;
   }
}
