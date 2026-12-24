import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { checkSessionAfterAuthError, getSessionSnapshot, refreshSession, saveSessionToken, SESSION_EPOCH_KEY } from "./sessionStore";
import { createWeek } from "../../tests/support/roster";

const originalFetch = globalThis.fetch;
const pending: ((response: Response) => void)[] = [];

function respond(contextId: string) {
   const resolve = pending.shift();
   assert.ok(resolve, "Expected a settings request");
   resolve(
      Response.json({
         hasBearerToken: true,
         hasCustomToken: true,
         contextId,
         verifiedBatch: {
            contextId,
            offset: 0,
            limit: 5,
            timeZone: "Europe/Amsterdam",
            fetchedAt: Date.now(),
            weeks: [createWeek()],
         },
      })
   );
}

void describe("session request ordering", () => {
   beforeEach(() => {
      globalThis.fetch = () => new Promise<Response>((resolve) => pending.push(resolve));
   });
   afterEach(() => {
      globalThis.fetch = originalFetch;
      pending.length = 0;
   });

   void it("ignores a settings read superseded by a newer check", async () => {
      const initial = refreshSession();
      respond("new-account");
      await initial;
      const older = checkSessionAfterAuthError();
      const newer = checkSessionAfterAuthError();
      const oldResponse = pending.shift();
      assert.ok(oldResponse);
      respond("new-account");
      await newer;
      oldResponse(Response.json({ hasBearerToken: true, hasCustomToken: true, contextId: "old-account" }));
      await older;
      assert.equal(getSessionSnapshot().settings?.contextId, "new-account");
   });

   void it("does not publish old settings while a token save is pending", async () => {
      const initial = refreshSession();
      const saving = saveSessionToken("new-token");
      respond("old-account");
      await initial;
      assert.equal(getSessionSnapshot().settings, null);
      assert.equal(getSessionSnapshot().isMutating, true);
      respond("new-account");
      await saving;
      assert.equal(getSessionSnapshot().settings?.contextId, "new-account");
      assert.equal(getSessionSnapshot().isMutating, false);
      assert.equal(getSessionSnapshot().verifiedBatch?.contextId, "new-account");
   });

   void it("ignores an auth check when another tab changed credentials", async () => {
      const initial = refreshSession();
      respond("current-account");
      await initial;
      const checking = checkSessionAfterAuthError();
      window.localStorage.setItem(SESSION_EPOCH_KEY, "another-tab");
      respond("obsolete-account");
      await checking;
      assert.equal(getSessionSnapshot().settings?.contextId, "current-account");
   });

   void it("rejects overlapping cookie mutations before sending a second request", async () => {
      const saving = saveSessionToken("first-token");
      await assert.rejects(saveSessionToken("second-token"), /already in progress/);
      assert.equal(pending.length, 1);
      respond("first-account");
      await saving;
   });
});
