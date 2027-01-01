const HASH_PREFIX = "#move=";

/** The hash never reaches a server, so the code stays out of every access log. */
export function getHandoverLink(origin: string, code: string) {
   return `${origin}/${HASH_PREFIX}${code}`;
}

/** The code in the hash of an address, or null when it holds none. */
export function readHandoverHash(hash: string): string | null {
   return hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : null;
}
