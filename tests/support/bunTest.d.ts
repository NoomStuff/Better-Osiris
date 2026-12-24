/** The two parts of Bun's test API the unit setup needs. The full Bun types clash with Node's. */
declare module "bun:test" {
   export function beforeEach(run: () => void): void;
   export function setSystemTime(now: Date): void;
}
