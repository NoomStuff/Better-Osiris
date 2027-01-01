import assert from "node:assert/strict";
import { it } from "node:test";
import { describeToken, formatAccess, readAccess } from "./readAccess";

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

void it("recognises a link from another device, and nothing that only looks like one", () => {
   assert.deepEqual(read(" https://app.test/#move=a-made_up-code\n"), { kind: "handover", code: "a-made_up-code" });
   for (const text of ["https://app.test/#move=", "https://app.test/?school=ma", "#move=a-made_up-code"]) assert.equal(read(text).kind, "none", text);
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
      "12|madeUpTokenWithoutBearer",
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

/** How each tool writes a token, following the escaping in the source of Chrome's and Firefox's network tab. */
const ansiC = (text: string) => text.replace(/[\\']/g, String.raw`\$&`).replaceAll("!", String.raw`\u0021`);
const cmd = (text: string) =>
   text
      .replaceAll("\\", "\\\\")
      .replaceAll('"', '\\"')
      .replace(/[^a-zA-Z0-9\s_\-:=+~'/.,?;()*`]/g, "^$&")
      .replace(/%(?=[a-zA-Z0-9_])/g, "%^");
const FORMATS: Record<string, (token: string) => string> = {
   "raw header": (token) => `GET /student HTTP/1.1\r\nHost: ${SCHOOL}\r\nAuthorization: Bearer ${token}\r\nAccept: */*`,
   "name and value on their own lines": (token) => `https://${SCHOOL}/\nauthorization\nBearer ${token}\nsec-ch-ua-wow64\n?0`,
   "cURL (bash)": (token) => `curl '${URL_TEXT}' \\\n  -H 'authorization: Bearer ${token.replaceAll("'", String.raw`'\''`)}' \\\n  -H 'accept: */*'`,
   "cURL (bash) with $'...'": (token) => `curl '${URL_TEXT}' \\\n  -H $'authorization: Bearer ${ansiC(token)}' \\\n  -H 'accept: */*'`,
   "cURL (cmd)": (token) => `curl ^"${cmd(URL_TEXT)}^" ^\n  -H ^"authorization: Bearer ${cmd(token)}^" ^\n  -H ^"accept: */*^"`,
   PowerShell: (token) => `Invoke-WebRequest -Uri "${URL_TEXT}" \`\n-Headers @{\n"authorization"="Bearer ${token.replace(/[`$"]/g, "`$&")}"\n}`,
   fetch: (token) => `fetch("${URL_TEXT}", ${JSON.stringify({ headers: { authorization: `Bearer ${token}`, accept: "*/*" } }, null, 2)});`,
   "HAR on one line": (token) =>
      JSON.stringify({ url: URL_TEXT, headers: [{ name: "authorization", value: `Bearer ${token}` }], referrer: "https://login.example/" }),
   "the draft in the token field": (token) => formatAccess({ token: `Bearer ${token}`, school: SCHOOL }),
};
const OPAQUE_TOKENS = [
   "made:up:token:with:colons",
   "made%2Fup%20token%3D%3D",
   "made,up,token,with,commas",
   "made=up=token=in=the=middle==",
   "12|madeUpTokenWithAPipe",
   "made!up@token#with$every&kind(of)*sign;<{[]}>?",
   "made^up^token^with^carets",
];
const QUOTED_TOKENS = [String.raw`made\up\token\with\slashes`, `made"up'token\`with"quotes`, `made"%"up-token-value`];

void it("keeps every character of a token in every format", () => {
   for (const [name, format] of Object.entries(FORMATS))
      for (const token of [...OPAQUE_TOKENS, ...QUOTED_TOKENS])
         assert.deepEqual(read(format(token)), { kind: "access", token: `Bearer ${token}`, school: SCHOOL }, `${name}: ${token}`);
   for (const token of OPAQUE_TOKENS)
      for (const text of [`Bearer ${token}`, `"Bearer ${token}"`, `'authorization: Bearer ${token}'`, `Bearer ${token}' \\\n  -H 'accept: */*'`])
         assert.deepEqual(read(text), { kind: "access", token: `Bearer ${token}`, school: null }, text);
   assert.deepEqual(read(`curl "${URL_TEXT}" -H "authorization: Bearer made-up"%"2Ftoken-value"`), {
      kind: "access",
      token: "Bearer made-up%2Ftoken-value",
      school: SCHOOL,
   });
});

void it("passes a pasted Bearer value on byte for byte", () => {
   for (let code = 0x21; code < 0x7f; code += 1) {
      const character = String.fromCharCode(code);
      for (const text of [`Bearer made-up${character}token-value`, `Bearer made-up-token${character}${character}value`])
         assert.deepEqual(read(` ${text}\n`), { kind: "access", token: text, school: null }, text);
      if (!/["'`]/.test(character)) assert.deepEqual(read(`Bearer made-up-token-value${character}`).kind, "access", character);
   }
});

void it("says so when part of a token is missing", () => {
   const half = JWT.slice(0, 30);
   for (const shortened of [`${half}…${JWT.slice(-9)}`, `${half}...`, "eyJhb…XVCJ9"]) {
      for (const [name, format] of Object.entries(FORMATS)) assert.deepEqual(read(format(shortened)), { kind: "incomplete" }, `${name}: ${shortened}`);
      assert.deepEqual(read(shortened), { kind: "incomplete" }, shortened);
   }
   for (const text of [
      `Bearer ${half}\n${JWT.slice(30)}`,
      `Bearer ${half}\r\n  ${JWT.slice(30)}\r\nHost: ${SCHOOL}`,
      `Bearer\n${JWT}`,
      `${half}\n${JWT.slice(30)}`,
      `curl '${URL_TEXT}' -H 'authorization: Bearer ${half}\n${JWT.slice(30)}'`,
      `curl '${URL_TEXT}' -H 'authorization: Bearer ${half} ${JWT.slice(30)}'`,
      `curl '${URL_TEXT}' -H 'authorization: Bearer ${half}`,
      `fetch("${URL_TEXT}", { "headers": { "authorization": "Bearer ${half}\\n${JWT.slice(30)}" } })`,
      `"authorization"="Bearer ${half}$([char]8230)${JWT.slice(-9)}"`,
   ])
      assert.deepEqual(read(text), { kind: "incomplete" }, text);
});

void it("uses the last request to the school", () => {
   const request = (token: string, host = SCHOOL) => `curl 'https://${host}/' -H 'authorization: Bearer ${token}'`;
   const requests = [request("the-older-made-up-token"), request("the-newer-made-up-token"), request("a-token-for-another-site", "api.example.com")];
   assert.deepEqual(read(requests.join(" ;\n")), { kind: "access", token: "Bearer the-newer-made-up-token", school: SCHOOL });
});

void it("prefers the last timetable request, and says when a token comes from another page", () => {
   const request = (path: string, token: string, host = SCHOOL) => `curl 'https://${host}/student/osiris/${path}' -H 'authorization: Bearer ${token}'`;
   const timetable = request("student/rooster/per_week?limit=5", "a-made-up-timetable-token");
   const home = request("student/home/berichten", "a-made-up-home-page-token");
   const other = request("student/rooster/per_week", "a-token-for-another-site", "api.example.com");
   const fromTimetable = { kind: "access", token: "Bearer a-made-up-timetable-token", school: SCHOOL } as const;
   const fromHome = { kind: "access", token: "Bearer a-made-up-home-page-token", school: SCHOOL, isFromOtherPage: true } as const;
   const older = request("student/rooster/per_week", "the-older-timetable-token");
   assert.deepEqual(read([older, home, timetable, home, other].join(" ;\n")), fromTimetable);
   assert.deepEqual(read([older.replace("/rooster/", "/cijfers/"), home].join(" ;\n")), fromHome);
   // A page that only has the word in its name isn't the timetable.
   assert.deepEqual(read(request("student/roosterwensen", "a-made-up-home-page-token")), fromHome);
});

void it("describes a token without showing it, and still reads an expired one", () => {
   const now = Math.floor(Date.now() / 1000);
   for (const [exp, hasExpired] of [
      [now - 60, true],
      [now + 600, false],
      [undefined, null],
   ] as const) {
      const token = jwt({ iss: "https://login.example/secret-path", exp });
      assert.deepEqual(read(token), { kind: "access", token: `Bearer ${token}`, school: null });
      assert.deepEqual(describeToken(`Bearer ${token}`), { length: token.length, isJwt: true, issuerHost: "login.example", hasExpired });
   }
   assert.deepEqual(describeToken("Bearer 12|madeUpTokenWithAPipe"), { length: 23, isJwt: false });
});
