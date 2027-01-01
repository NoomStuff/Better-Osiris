import assert from "node:assert/strict";
import { it } from "node:test";
import { readAccess } from "./readAccess";
import { readBookmarkMessage } from "./tokenBookmark";

const read = (origin: string, data: unknown) => readBookmarkMessage({ origin, data }, ["osiris.example.nl"]);
const message = { type: "better-osiris:token", token: "Bearer made:up%2F,token==x" };

void it("takes a token, unchanged, from schools only", () => {
   for (const school of ["ma.osiris-student.nl", "osiris.example.nl"]) assert.deepEqual(read(`https://${school}`, message), { token: message.token, school });
   for (const origin of ["https://ma.osiris-student.nl.attacker.example", "http://ma.osiris-student.nl", "https://ma.osiris-student.nl:8443", "ma", "null", ""])
      assert.equal(read(origin, message), null, origin);
   for (const data of [null, "text", { type: "other", token: "Bearer x" }, { ...message, token: 7 }])
      assert.equal(read("https://ma.osiris-student.nl", data), null);
});

void it("copies a text that pasting reads back as the same token and school", () => {
   for (const token of [message.token, String.raw`Bearer made"up\token'with^quotes`])
      assert.deepEqual(readAccess(`https://ma.osiris-student.nl ${JSON.stringify(token)}`, []), { kind: "access", token, school: "ma.osiris-student.nl" });
});
