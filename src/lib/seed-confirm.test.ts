import assert from "node:assert/strict";
import test from "node:test";
import { discardStoredSeeds, isSeedConfirmed, markSeedConfirmed } from "./seed-confirm.ts";

test("the seed check is recorded without keeping the words", () => {
  const store = new Map<string, string>();
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, String(value));
    },
    removeItem: (key) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  try {
    store.set("plugin-party-seed-saved:account-a", JSON.stringify(["abandon", "ability"]));
    assert.equal(isSeedConfirmed("account-a"), false);
    markSeedConfirmed("account-a");
    assert.equal(isSeedConfirmed("account-a"), true);
    assert.equal(store.has("plugin-party-seed-saved:account-a"), false);
    assert.equal(isSeedConfirmed("account-b"), false);
    store.set("plugin-party-seed-saved:account-b", JSON.stringify(["abandon"]));
    discardStoredSeeds();
    assert.equal(store.has("plugin-party-seed-saved:account-b"), false);
    assert.equal(store.get("plugin-party-seed-confirmed:account-a"), "1");
  } finally {
    globalThis.localStorage = previous;
  }
});
