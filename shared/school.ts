/** Where the makers of OSIRIS host schools. A school that runs it on its own domain has to be listed by the server. */
const SHARED_DOMAIN = ".osiris-student.nl";
const SCHOOL_LABEL = /^(?!xn--)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** The host an address names, or null for anything but a plain HTTPS address. */
export function readHost(text: string): string | null {
   const address = text.trim();
   const href = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`;
   if (!URL.canParse(href)) return null;
   const { protocol, username, password, port, hostname } = new URL(href);
   return protocol === "https:" && !username && !password && !port && hostname.includes(".") ? hostname : null;
}

/**
 * Turns a short name, a host or any link into the host of a school, or null when that host may not receive a token.
 * `ownHosts` are the schools outside the shared domain.
 */
export function parseSchool(text: string, ownHosts: readonly string[]): string | null {
   const name = text.trim().toLowerCase();
   if (ownHosts.includes(name)) return name;
   const host = SCHOOL_LABEL.test(name) ? name + SHARED_DOMAIN : readHost(text);
   if (!host) return null;
   const isShared = host.endsWith(SHARED_DOMAIN) && SCHOOL_LABEL.test(host.slice(0, -SHARED_DOMAIN.length));
   return isShared || ownHosts.includes(host) ? host : null;
}

/** The short form people recognise, which `parseSchool` also reads back. */
export function getSchoolName(host: string) {
   return host.endsWith(SHARED_DOMAIN) ? host.slice(0, -SHARED_DOMAIN.length) : host;
}
