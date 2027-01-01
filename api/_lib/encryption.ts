import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
export const IV_LENGTH = 12;
export const TAG_LENGTH = 16;

/** Returns the IV, the tag and the encrypted content. */
export function encrypt(content: string | Buffer, key: Buffer) {
   const iv = crypto.randomBytes(IV_LENGTH);
   const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
   const encrypted = Buffer.concat([cipher.update(content), cipher.final()]);
   return [iv, cipher.getAuthTag(), encrypted] as const;
}

/** Answers null for anything this key didn't encrypt. */
export function decrypt(iv: Buffer, tag: Buffer, encrypted: Buffer, key: Buffer) {
   if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) return null;
   try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(encrypted), decipher.final()]);
   } catch {
      return null;
   }
}
