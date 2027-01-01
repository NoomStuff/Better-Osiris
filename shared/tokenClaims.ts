/** Reads what a JWT says about itself, or null for any other token. Nothing here is verified, so it may only guide the user. */
export function readTokenClaims(token: string): Record<string, unknown> | null {
   const [, payload, signature, ...rest] = token.replace(/^Bearer /i, "").split(".");
   if (!payload || signature === undefined || rest.length > 0) return null;
   try {
      const claims = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/"))) as unknown;
      return claims && typeof claims === "object" ? (claims as Record<string, unknown>) : null;
   } catch {
      return null;
   }
}
