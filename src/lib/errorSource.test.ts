import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAppScriptError } from "./errorSource";

const origin = "https://osiris.example.com";
const documentUrl = `${origin}/?week=47#grid`;

void describe("app script error filtering", () => {
   void it("reports errors thrown by the app bundle", () => {
      assert.equal(isAppScriptError(`${origin}/assets/index-abc123.js`, origin, documentUrl), true);
      assert.equal(isAppScriptError(`${origin}/src/main.tsx`, origin, documentUrl), true);
   });

   void it("ignores opaque cross-origin and injected script errors", () => {
      assert.equal(isAppScriptError("", origin, documentUrl), false);
      assert.equal(isAppScriptError("user-script:12", origin, documentUrl), false);
      assert.equal(isAppScriptError("https://cdn.example.net/wallet.js", origin, documentUrl), false);
      assert.equal(isAppScriptError(`${origin}.evil.net/x.js`, origin, documentUrl), false);
   });

   void it("ignores errors attributed to the document itself", () => {
      assert.equal(isAppScriptError(`${origin}/?week=47`, origin, documentUrl), false);
      assert.equal(isAppScriptError(documentUrl, origin, documentUrl), false);
   });
});
