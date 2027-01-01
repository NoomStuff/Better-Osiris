import assert from "node:assert/strict";
import { it } from "node:test";
import { getSchoolName, parseSchool } from "./school";

const OWN_HOSTS = ["osiris.example.nl", "localhost"];
const HOST = "mborijnland.osiris-student.nl";

void it("understands a name, a host and any OSIRIS link", () => {
   for (const text of [
      "mborijnland",
      " mboRijnland ",
      HOST,
      "MBORIJNLAND.OSIRIS-STUDENT.NL",
      `https://${HOST}`,
      `https://${HOST}:443/`,
      `${HOST}/student/osiris/student/rooster/per_week?limit=5`,
      `https://${HOST}/#/home?next=https://attacker.example`,
   ])
      assert.equal(parseSchool(text, OWN_HOSTS), HOST, text);
   assert.equal(parseSchool("https://osiris.example.nl/student", OWN_HOSTS), "osiris.example.nl");
   assert.equal(parseSchool("localhost", OWN_HOSTS), "localhost");
   for (const host of [HOST, "osiris.example.nl"]) assert.equal(parseSchool(getSchoolName(host), OWN_HOSTS), host);
});

void it("never accepts an address outside the known hosts", () => {
   for (const text of [
      "",
      ".",
      "-school",
      "Mediacollege Amsterdam",
      "attacker.example",
      "osiris-student.nl",
      "https://osiris-student.nl",
      ".osiris-student.nl",
      "evilosiris-student.nl",
      `${HOST}.attacker.example`,
      "mborijnland-osiris-student.nl",
      "a.b.osiris-student.nl",
      "sub.osiris.example.nl",
      `${HOST}.`,
      "osiris.example.nl.",
      `http://${HOST}`,
      `ftp://${HOST}`,
      `javascript://${HOST}/%0aalert(1)`,
      `https://${HOST}@attacker.example`,
      `https://attacker.example\\@${HOST}`,
      `https://user:secret@${HOST}`,
      `user@${HOST}`,
      `https://${HOST}:8443`,
      `https://attacker.example/${HOST}`,
      `https://attacker.example?${HOST}`,
      `https://attacker.example#${HOST}`,
      "127.0.0.1",
      "https://2130706433",
      "https://0x7f.1",
      "https://[::1]",
      "169.254.169.254",
      "https://mb\u043erijnland.osiris-student.nl",
      "xn--mbrijnland-dsh.osiris-student.nl",
      `https://attacker.example%2f.osiris-student.nl`,
      `https://attacker.example\uff0f.osiris-student.nl`,
      `${"a".repeat(64)}.osiris-student.nl`,
   ])
      assert.equal(parseSchool(text, OWN_HOSTS), null, text);
});
