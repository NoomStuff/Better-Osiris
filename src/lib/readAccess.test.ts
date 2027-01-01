import assert from "node:assert/strict";
import { it } from "node:test";
import { formatAccess, readAccess } from "./readAccess";

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwt = (claims: unknown) => `${encode({ alg: "none" })}.${encode(claims)}.c2lnbmF0dXJl`;
const JWT = jwt({ sub: "made-up" });
const SCHOOL = "ma.osiris-student.nl";
const URL_TEXT = `https://${SCHOOL}/student/osiris/student/rooster/per_week?limit=5`;
const read = (text: string) => readAccess(text, ["osiris.example.nl"]);

void it("finds the token and the school in every way a browser copies a request", () => {
   const copies = {
      "cURL (bash)": `curl '${URL_TEXT}&offset=0' \\\n  -H 'accept: */*' \\\n  -H 'authorization: Bearer ${JWT}' \\\n  -b 'session=private' \\\n  -H 'referer: https://login.example/'`,
      "cURL (cmd)": `curl ^"${URL_TEXT}^&offset=0^" ^\n  -H ^"accept: */*^" ^\n  -H ^"authorization: Bearer ${JWT}^" ^\n  -b ^"session=private^"`,
      "cURL (Firefox)": `curl '${URL_TEXT}' --compressed -H 'Referer: https://login.example/' -H 'Authorization: Bearer ${JWT}' -H 'Origin: https://login.example'`,
      "cURL flattened by a one-line field": `curl '${URL_TEXT}'   -H 'authorization: Bearer ${JWT}'`,
      fetch: `fetch("${URL_TEXT}", {\n  "headers": {\n    "authorization": "Bearer ${JWT}"\n  },\n  "method": "GET"\n});`,
      "fetch with a referrer": `await fetch("${URL_TEXT}", { "headers": { "Referer": "https://login.example/", "Authorization": "Bearer ${JWT}" } });`,
      PowerShell: `Invoke-WebRequest -UseBasicParsing -Uri "${URL_TEXT}" \`\n-Headers @{\n"authority"="${SCHOOL}"\n  "authorization"="Bearer ${JWT}"\n}`,
      "raw headers": `GET /student/osiris HTTP/2\nHost: ${SCHOOL}\nReferer: https://login.example/\nAuthorization: Bearer ${JWT}`,
      "every request at once": `curl 'https://fonts.example/a.woff2' ;\ncurl 'https://stats.example/' -H 'authorization: Bearer ${"x".repeat(20)}' ;\ncurl '${URL_TEXT}' -H 'authorization: Bearer ${JWT}'`,
   };
   const access = { kind: "access", token: `Bearer ${JWT}`, school: SCHOOL } as const;
   for (const [name, copy] of Object.entries(copies)) assert.deepEqual(read(copy), access, name);
   assert.deepEqual(read(formatAccess(access)), access);
});

void it("takes a token without a request, and its issuer when that is a known school", () => {
   for (const text of [`Bearer ${JWT}`, `  bearer ${JWT}\n`, JWT, `"${JWT}"`, `authorization: Bearer ${JWT}`])
      assert.deepEqual(read(text), { kind: "access", token: `Bearer ${JWT}`, school: null }, text);
   assert.deepEqual(read("Bearer opaque-Token_1234"), { kind: "access", token: "Bearer opaque-Token_1234", school: null });
   const issuers: [unknown, string | null][] = [
      [`https://${SCHOOL}/auth`, SCHOOL],
      ["osiris.example.nl", "osiris.example.nl"],
      ["https://attacker.example", null],
      [`https://${SCHOOL}@attacker.example`, null],
      ["osiris", null],
      [7, null],
   ];
   for (const [iss, school] of issuers) assert.deepEqual(read(jwt({ iss })), { kind: "access", token: `Bearer ${jwt({ iss })}`, school }, String(iss));
});

void it("refuses a request to a site that isn't a known school", () => {
   assert.deepEqual(read(`curl 'https://api.example.com/me' -H 'authorization: Bearer ${JWT}' -H 'referer: https://${SCHOOL}/'`), {
      kind: "unknown-host",
      host: "api.example.com",
   });
   assert.deepEqual(read(`curl 'https://${SCHOOL}@attacker.example/' -H 'authorization: Bearer ${JWT}'`).kind, "unknown-host");
});

void it("never takes a password or other clipboard text for a token", () => {
   for (const text of [
      "",
      "Hunter2!",
      "correct horse battery staple",
      "https://osiris.test/?a=b.c.d",
      "a.b.c",
      "Bearer ",
      "the bearer of bad news",
      `curl '${URL_TEXT}'`,
      "Bearer https://example.com",
   ])
      assert.deepEqual(read(text), { kind: "none" }, text);
});
