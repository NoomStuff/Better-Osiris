/**
 * True when a window error event came from one of the app's own module scripts.
 * Browser wallets and extensions (Brave on iOS injects `window.ethereum` shims) throw from injected
 * user scripts or cross-origin frames. Those surface as an empty filename, an opaque "Script error.",
 * a non-http source, or the document URL itself, and are none of the app's business.
 */
export function isAppScriptError(filename: string, origin: string, documentUrl: string) {
   if (!filename.startsWith(`${origin}/`)) {
      return false;
   }

   // index.html has no inline scripts, so anything attributed to the page itself was injected.
   return stripHash(filename) !== stripHash(documentUrl);
}

function stripHash(url: string) {
   const hashIndex = url.indexOf("#");
   return hashIndex === -1 ? url : url.slice(0, hashIndex);
}
