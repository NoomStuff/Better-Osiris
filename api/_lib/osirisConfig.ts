import { ApiError } from "./errors.js";
import { parseSchool, readHost } from "../../shared/school.js";
import { isValidTimeZone, resolveCanonicalTimeZone } from "../../shared/timeZone.js";

const MIN_COOKIE_SECRET_LENGTH = 32;
const TOKEN_MAX_LENGTH = 2_048;
const INSECURE_COOKIE_SECRETS = new Set(["replace-with-a-long-random-value", "replace-with-at-least-32-cryptographically-random-characters"]);
/** Used when ROSTER_TIME_ZONE is not configured; the zone the stored roster wall times are expressed in. */
const DEFAULT_ROSTER_TIME_ZONE = "Europe/Amsterdam";

/** A blank variable counts as unset. */
export function getEnvValue(name: string) {
   const value = process.env[name]?.trim();
   return value === "" ? undefined : value;
}

export function getOsirisRosterUrl(): string {
   const configuredUrl = getEnvValue("OSIRIS_ROSTER_URL");
   if (!configuredUrl) throw configurationError("OSIRIS_ROSTER_URL is required.");
   if (!URL.canParse(configuredUrl)) throw configurationError("OSIRIS_ROSTER_URL must be a valid absolute URL.");

   const url = new URL(configuredUrl);
   if (url.protocol !== "https:") throw configurationError("OSIRIS_ROSTER_URL must use HTTPS.");
   return url.toString().replace(/\/$/, "");
}

export function getDefaultSchool() {
   return new URL(getOsirisRosterUrl()).hostname;
}

/** Schools outside the shared OSIRIS domain: the default one, and those in OSIRIS_EXTRA_HOSTS. */
export function getOwnHosts(): string[] {
   const extraHosts = (getEnvValue("OSIRIS_EXTRA_HOSTS") ?? "").split(",").map((host) => host.trim().toLowerCase());
   return [getDefaultSchool(), ...extraHosts.filter(Boolean).map(assertPlainHost)];
}

function assertPlainHost(host: string) {
   if (readHost(host) !== host || !/^[a-z0-9.-]+\.[a-z]+$/.test(host)) {
      throw configurationError("OSIRIS_EXTRA_HOSTS must be host names separated by commas, such as osiris.example.nl.");
   }
   return host;
}

/** Nothing said means the default school. Everything else has to name a school this server may send a token to. */
export function resolveSchool(school: unknown): string {
   if (school === undefined) return getDefaultSchool();
   const host = typeof school === "string" ? parseSchool(school, getOwnHosts()) : null;
   if (!host) throw new ApiError("This school is not supported.", { code: "SCHOOL_NOT_ALLOWED", status: 400 });
   return host;
}

/** Other schools are expected to serve the timetable on the same path as the default one. */
export function getRosterUrl(school: string) {
   const defaultUrl = getOsirisRosterUrl();
   const { hostname, pathname } = new URL(defaultUrl);
   return school === hostname ? defaultUrl : `https://${resolveSchool(school)}${pathname}`;
}

export function getCookieSecret() {
   const secret = getEnvValue("COOKIE_SECRET");
   if (!isSecureCookieSecret(secret)) {
      throw configurationError(`COOKIE_SECRET must be a unique random value of at least ${MIN_COOKIE_SECRET_LENGTH} characters.`);
   }

   return secret;
}

export function isSecureCookieSecret(secret: string | undefined): secret is string {
   return Boolean(secret && secret.length >= MIN_COOKIE_SECRET_LENGTH && !INSECURE_COOKIE_SECRETS.has(secret));
}

export function normalizeBearerToken(rawToken: unknown, fieldName = "Token") {
   const token = typeof rawToken === "string" ? rawToken.trim() : "";
   if (!token) {
      throw new ApiError(`${fieldName} is required.`, { code: "INVALID_REQUEST", status: 400 });
   }

   if (!/^Bearer [^\s]+$/i.test(token)) {
      throw new ApiError(`${fieldName} must start with "Bearer " and have no other spaces.`, { code: "INVALID_REQUEST", status: 400 });
   }

   if (token.length > TOKEN_MAX_LENGTH) {
      throw new ApiError(`${fieldName} is too long.`, { code: "INVALID_REQUEST", status: 400 });
   }

   return token;
}

export function getDefaultOsirisToken() {
   const rawToken = getEnvValue("BEARER_TOKEN");
   if (!rawToken) {
      return null;
   }

   if (isProduction() && getEnvValue("ALLOW_SHARED_BEARER_TOKEN") !== "true") {
      throw configurationError("BEARER_TOKEN requires ALLOW_SHARED_BEARER_TOKEN=true in production.");
   }

   return normalizeBearerToken(rawToken, "BEARER_TOKEN");
}

export function getRosterTimeZone(): string {
   const configuredTimeZone = getEnvValue("ROSTER_TIME_ZONE");
   if (!configuredTimeZone) {
      return DEFAULT_ROSTER_TIME_ZONE;
   }

   if (!isValidTimeZone(configuredTimeZone)) {
      throw configurationError(`ROSTER_TIME_ZONE must be a valid IANA time zone, but "${configuredTimeZone}" was configured.`);
   }

   return resolveCanonicalTimeZone(configuredTimeZone);
}

export function validateServerConfiguration() {
   getCookieSecret();
   getOwnHosts();
   getDefaultOsirisToken();
   getRosterTimeZone();
}

export function isProduction() {
   return process.env["NODE_ENV"] === "production" || process.env["VERCEL_ENV"] === "production";
}

function configurationError(message: string) {
   return new ApiError(message, {
      code: "CONFIGURATION_ERROR",
      status: 500,
   });
}
