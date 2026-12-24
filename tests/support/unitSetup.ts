import { beforeEach, setSystemTime } from "bun:test";
import { setRosterTimeZone } from "../../src/lib/rosterTimeZone";
import { UNIT_TEST_NOW } from "./roster";

class MemoryStorage {
   private readonly items = new Map<string, string>();
   getItem(key: string) {
      return this.items.get(key) ?? null;
   }
   setItem(key: string, value: string) {
      this.items.set(key, value);
   }
   removeItem(key: string) {
      this.items.delete(key);
   }
}

/** No test may depend on the day it runs, on the machine's time zone or on a test that ran before it. */
function reset() {
   setSystemTime(UNIT_TEST_NOW);
   const browser = { localStorage: new MemoryStorage(), sessionStorage: new MemoryStorage(), setTimeout, clearTimeout };
   Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: browser });
   setRosterTimeZone("Europe/Amsterdam");
}

reset();
beforeEach(reset);
