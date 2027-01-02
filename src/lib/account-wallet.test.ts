import assert from "node:assert/strict";
import test from "node:test";
import { accountWalletFromRow, bumpWalletGeneration, dataDirFor, readWalletOwner, rememberWalletOwner, walletHold, walletReplaceDecision, walletScreen } from "./account-wallet.ts";

const ADDRESS = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

test("an account has a wallet when it has an address, a pay key, or the flag", () => {
  assert.equal(accountWalletFromRow(null).known, false);
  assert.equal(accountWalletFromRow({ tip_address: ADDRESS }).known, true);
  assert.equal(accountWalletFromRow({ tip_address: ADDRESS }).address, ADDRESS);
  assert.equal(accountWalletFromRow({ tip_address: "not-an-address" }).known, false);
  assert.equal(accountWalletFromRow({ pay_pubkey: "a".repeat(64) }).known, true);
  assert.equal(accountWalletFromRow({ pay_pubkey: "short" }).known, false);
  assert.equal(accountWalletFromRow({ has_wallet: true }).known, true);
  assert.equal(accountWalletFromRow({ has_wallet: false }).known, false);
});

test("a browser wallet opens only for the account that owns it", () => {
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
    key: () => null,
    get length() {
      return store.size;
    },
  };
  try {
    assert.equal(walletHold("account-b", "account-a"), "other");
    assert.equal(walletHold("account-a", "account-a"), "same");
    assert.equal(walletHold(null, "account-a"), "other");
    assert.equal(dataDirFor("account-a", "account-a"), "plugin-party-mainnet");
    assert.equal(dataDirFor("account-b", "account-a"), "plugin-party-account-b");
    assert.equal(dataDirFor("Account-B", null), "plugin-party-account-b");
    bumpWalletGeneration("account-a");
    assert.equal(dataDirFor("account-a", "account-a"), "plugin-party-account-a-g1");
    localStorage.setItem("plugin-party-wave-tip", JSON.stringify({ userId: "account-a", address: "bc1p" }));
    assert.equal(readWalletOwner(), "account-a");
    rememberWalletOwner("account-b");
    assert.equal(readWalletOwner(), "account-b");
  } finally {
    globalThis.localStorage = previous;
  }
});

test("a wallet is replaced only when it is empty or has no balance yet", () => {
  assert.equal(walletReplaceDecision({ phase: "ready", balanceSat: 0, activitySat: 0, chainSat: 0 }), "replace");
  assert.equal(walletReplaceDecision({ phase: "ready", balanceSat: null, activitySat: 0, chainSat: 0 }), "replace");
  assert.equal(walletReplaceDecision({ phase: "ready", balanceSat: 501, activitySat: 0, chainSat: 0 }), "keep");
  assert.equal(walletReplaceDecision({ phase: "ready", balanceSat: 0, activitySat: 0, chainSat: 501 }), "keep");
  assert.equal(walletReplaceDecision({ phase: "ready", balanceSat: 0, activitySat: 1, chainSat: 0 }), "keep");
  assert.equal(walletReplaceDecision({ phase: "ready", balanceSat: 0, activitySat: 0, chainSat: null }), "wait");
  assert.equal(walletReplaceDecision({ phase: "locked", balanceSat: null, activitySat: 0, chainSat: null }), "wait");
  assert.equal(walletReplaceDecision({ phase: "syncing", balanceSat: 0, activitySat: 0, chainSat: 0 }), "wait");
});

test("a phone that already has the wallet asks for its password only while it is locked", () => {
  const locked = walletScreen("locked", true, true);
  assert.equal(locked.lead, "unlock");
  assert.equal(locked.offerCreate, false);
  assert.equal(locked.offerRestore, true);
  for (const phase of ["ready", "syncing"]) {
    const open = walletScreen(phase, true, true);
    assert.equal(open.offerUnlock, false);
    assert.equal(open.offerCreate, false);
  }
});

test("a new phone restores the account wallet instead of creating one", () => {
  const screen = walletScreen("needsWallet", true, true);
  assert.equal(screen.lead, "restore");
  assert.equal(screen.offerUnlock, false);
  assert.equal(screen.offerCreate, true);
  assert.equal(screen.differentWallet, true);
});

test("a new account on an empty phone can create", () => {
  const screen = walletScreen("needsWallet", false, true);
  assert.equal(screen.lead, "create");
  assert.equal(screen.differentWallet, false);
  assert.equal(screen.offerRestore, true);
});

test("create waits until the account has been checked", () => {
  assert.equal(walletScreen("needsWallet", false, false).lead, "wait");
  assert.equal(walletScreen("loading", true, true).lead, "wait");
});

test("a failed runtime uses this phone's own storage when the worker cannot", () => {
  const here = walletScreen("error", true, true, true);
  assert.equal(here.lead, "unlock");
  assert.equal(here.offerCreate, false);
  const elsewhere = walletScreen("error", true, true, false);
  assert.equal(elsewhere.lead, "restore");
  assert.equal(elsewhere.offerUnlock, false);
  assert.equal(elsewhere.differentWallet, true);
  const neither = walletScreen("stopped", false, true, false);
  assert.equal(neither.lead, "create");
  assert.equal(neither.offerRestore, true);
  const known = walletScreen("error", true, true);
  assert.equal(known.lead, "restore");
  assert.equal(known.offerUnlock, true);
  assert.equal(known.differentWallet, true);
  const unknown = walletScreen("error", false, true);
  assert.equal(unknown.lead, "create");
  assert.equal(unknown.offerCreate, true);
  assert.equal(unknown.offerRestore, true);
  const unchecked = walletScreen("stopped", false, false);
  assert.equal(unchecked.lead, "wait");
  assert.equal(unchecked.offerCreate, false);
});

