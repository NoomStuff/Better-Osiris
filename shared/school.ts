/** Where the makers of OSIRIS host schools. A school that runs it on its own domain has to be listed by the server. */
const SHARED_DOMAIN = ".osiris-student.nl";
const SCHOOL_NAME = "(?!xn--)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const SCHOOL_LABEL = new RegExp(`^${SCHOOL_NAME}$`);

/** The host an address names, or null for anything but a plain HTTPS address. */
export function readHost(text: string): string | null {
   const address = text.trim();
   const href = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`;
   if (!URL.canParse(href)) return null;
   const { protocol, username, password, port, hostname } = new URL(href);
   return protocol === "https:" && !username && !password && !port && hostname.includes(".") ? hostname : null;
}

/** Matches the hosts that may receive a token, as text, so the bookmark can take the same check to another page. */
export function getSchoolHostPattern(ownHosts: readonly string[]) {
   const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
   return `^(?:${[SCHOOL_NAME + escape(SHARED_DOMAIN), ...ownHosts.map(escape)].join("|")})$`;
}

/**
 * Turns a short name, a host or any link into the host of a school, or null when that host may not receive a token.
 * `ownHosts` are the schools outside the shared domain.
 */
export function parseSchool(text: string, ownHosts: readonly string[]): string | null {
   const name = text.trim().toLowerCase();
   if (ownHosts.includes(name)) return name;
   const host = SCHOOL_LABEL.test(name) ? name + SHARED_DOMAIN : readHost(text);
   return host && new RegExp(getSchoolHostPattern(ownHosts)).test(host) ? host : null;
}

/** The short form people recognise, which `parseSchool` also reads back. */
export function getSchoolName(host: string) {
   return host.endsWith(SHARED_DOMAIN) ? host.slice(0, -SHARED_DOMAIN.length) : host;
}
