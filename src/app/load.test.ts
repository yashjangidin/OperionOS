import assert from "node:assert/strict";
import { again } from "./load.ts";

const store = new Map<string, string>();
let reloads = 0;
let online = true;
Object.assign(globalThis, {
  window: { location: { reload: () => reloads++ } },
  sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) },
  fetch: async () => {
    if (!online) throw new Error("offline");
  },
});
const gone = () => Promise.reject(new Error("404"));
const settled = (work: Promise<unknown>) => Promise.race([work.then(() => "loaded", (error: Error) => error.message), new Promise((done) => setTimeout(done, 1200, "waiting"))]);

assert.equal(await settled(again(async () => "part")), "loaded"); // a short network drop
assert.equal(reloads, 0);
online = false;
assert.equal(await settled(again(gone)), "offline"); // no reload into nothing
assert.equal(reloads, 0);
online = true;
assert.equal(await settled(again(gone)), "waiting"); // a new release: one reload
assert.equal(reloads, 1);
assert.equal(await settled(again(gone)), "404"); // and never in circles
assert.equal(reloads, 1);
console.log("ALL PASSED");
