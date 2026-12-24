import assert from "node:assert/strict";
import { it } from "node:test";
import vercelConfig from "../../vercel.json" with { type: "json" };
import { HTTPS_ONLY_HEADERS, PRIVATE_RESPONSE_HEADERS, SECURITY_HEADERS } from "./security.js";

void it("sends the same protective headers on Vercel as on the standalone server", () => {
   const headersFor = (source: string) =>
      Object.fromEntries(vercelConfig.headers.find((rule) => rule.source === source)?.headers.map(({ key, value }) => [key, value]) ?? []);
   assert.deepEqual(headersFor("/(.*)"), { ...SECURITY_HEADERS, ...HTTPS_ONLY_HEADERS });
   assert.deepEqual(headersFor("/api/(.*)"), PRIVATE_RESPONSE_HEADERS);
});
