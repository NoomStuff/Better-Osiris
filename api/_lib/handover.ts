import crypto from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { OsirisAccess } from "../../shared/weeks.js";
import { decrypt, encrypt, IV_LENGTH, TAG_LENGTH } from "./encryption.js";
import { ApiError } from "./errors.js";

export const HANDOVER_LIFETIME_MS = 5 * 60_000;
const SCHEME = "Bearer ";

interface HandoverHeader {
   school: string;
   expiresAt: number;
   /** The byte length of each part of a JWT. Without it, what follows is the token as text. */
   jwtParts?: number[];
}

/**
 * Seals an access for another device. Only this server can open the code. Instances share no storage, so nothing remembers
 * that a code was used: until it expires, it works for everyone who has it.
 */
export function createHandoverCode({ token, school }: OsirisAccess, secret: string, now = Date.now()) {
   const parts = token
      .slice(SCHEME.length)
      .split(".")
      .map((part) => Buffer.from(part, "base64url"));
   // Encrypting the bytes that a JWT spells out, and not their spelling, keeps the QR code a quarter smaller.
   const isJwt = parts.length > 1 && joinJwt(parts) === token;
   const header: HandoverHeader = { school, expiresAt: now + HANDOVER_LIFETIME_MS, ...(isJwt ? { jwtParts: parts.map((part) => part.length) } : {}) };
   const content = Buffer.concat([Buffer.from(`${JSON.stringify(header)}\n`), ...(isJwt ? parts : [Buffer.from(token)])]);
   return Buffer.concat(encrypt(deflateRawSync(content), getHandoverKey(secret))).toString("base64url");
}

export function openHandoverCode(code: unknown, secret: string, now = Date.now()): OsirisAccess {
   const sealed = Buffer.from(typeof code === "string" ? code : "", "base64url");
   const dataStart = IV_LENGTH + TAG_LENGTH;
   const packed = decrypt(sealed.subarray(0, IV_LENGTH), sealed.subarray(IV_LENGTH, dataStart), sealed.subarray(dataStart), getHandoverKey(secret));
   if (!packed) throw invalidHandover();
   const content = inflateRawSync(packed);
   const headerEnd = content.indexOf("\n");
   const { school, expiresAt, jwtParts } = JSON.parse(content.subarray(0, headerEnd).toString()) as HandoverHeader;
   if (expiresAt <= now) throw invalidHandover();
   const body = content.subarray(headerEnd + 1);
   return { school, token: jwtParts ? joinJwt(splitBytes(body, jwtParts)) : body.toString() };
}

function joinJwt(parts: Buffer[]) {
   return SCHEME + parts.map((part) => part.toString("base64url")).join(".");
}

function splitBytes(bytes: Buffer, lengths: number[]) {
   let start = 0;
   return lengths.map((length) => bytes.subarray(start, (start += length)));
}

/** Its own key, so a code can never pass for a cookie or the other way around. */
function getHandoverKey(secret: string) {
   return Buffer.from(crypto.hkdfSync("sha256", secret, "", "better-osiris-handover-v1", 32));
}

function invalidHandover() {
   return new ApiError("This link has expired or is incomplete.", { code: "HANDOVER_INVALID", status: 410 });
}
